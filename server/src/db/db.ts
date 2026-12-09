import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export const AGE_BUCKETS = ["30m", "2h", "6h", "24h"] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number];
export const AGE_SECONDS: Record<AgeBucket, number> = { "30m": 1800, "2h": 7200, "6h": 21600, "24h": 86400 };

export const OFFSETS = ["1h", "3h", "6h", "12h", "24h"] as const;
export type Offset = (typeof OFFSETS)[number];
export const OFFSET_SECONDS: Record<Offset, number> = { "1h": 3600, "3h": 10800, "6h": 21600, "12h": 43200, "24h": 86400 };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS pools (
  pool TEXT PRIMARY KEY, mint TEXT NOT NULL, dex TEXT NOT NULL, created_at TEXT NOT NULL,
  discovered_at TEXT NOT NULL, symbol TEXT, name TEXT, source TEXT
);
CREATE INDEX IF NOT EXISTS pools_created ON pools(created_at);
CREATE INDEX IF NOT EXISTS pools_mint ON pools(mint);
CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT, pool TEXT NOT NULL, mint TEXT NOT NULL,
  age_bucket TEXT NOT NULL CHECK (age_bucket IN ('30m','2h','6h','24h')),
  taken_at TEXT NOT NULL, price_usd REAL, reserve_usd REAL, features_json TEXT NOT NULL, raw_json TEXT,
  UNIQUE(pool, age_bucket)
);
CREATE INDEX IF NOT EXISTS snapshots_taken ON snapshots(taken_at);
CREATE TABLE IF NOT EXISTS checkpoints (
  snapshot_id INTEGER NOT NULL, offset TEXT NOT NULL CHECK (offset IN ('1h','3h','6h','12h','24h')),
  price_usd REAL, reserve_usd REAL, taken_at TEXT NOT NULL, PRIMARY KEY (snapshot_id, offset)
);
CREATE TABLE IF NOT EXISTS verdicts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, mint TEXT NOT NULL, pool TEXT, created_at TEXT NOT NULL,
  model_hash TEXT, p REAL, label TEXT NOT NULL, payload_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS verdicts_created ON verdicts(created_at);
CREATE TABLE IF NOT EXISTS users (wallet TEXT PRIMARY KEY, created_at TEXT NOT NULL, pro_until TEXT, pro_via TEXT, sgt_mint TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS devices (token TEXT PRIMARY KEY, wallet TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS passes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, wallet TEXT NOT NULL, mint TEXT NOT NULL, symbol TEXT,
  price_usd REAL NOT NULL, at TEXT NOT NULL, signature TEXT NOT NULL UNIQUE, message TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS watches (wallet TEXT NOT NULL, mint TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (wallet, mint));
CREATE TABLE IF NOT EXISTS alarms (id INTEGER PRIMARY KEY AUTOINCREMENT, mint TEXT NOT NULL, kind TEXT NOT NULL, at TEXT NOT NULL, payload_json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY, wallet TEXT NOT NULL, amount_raw TEXT NOT NULL, created_at TEXT NOT NULL,
  paid_sig TEXT UNIQUE, paid_at TEXT
);
CREATE TABLE IF NOT EXISTS commitments (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, payload TEXT NOT NULL, tx_sig TEXT, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS credit_log (day TEXT PRIMARY KEY, used INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS predictions (
  snapshot_id INTEGER PRIMARY KEY, model_hash TEXT NOT NULL, p REAL NOT NULL, label TEXT NOT NULL,
  features_sha256 TEXT NOT NULL, at TEXT NOT NULL
);
`;

export interface PoolRow {
  pool: string;
  mint: string;
  dex: string;
  created_at: string;
  symbol?: string | null;
  name?: string | null;
  source?: string | null;
}

export interface SnapshotRow {
  id: number;
  pool: string;
  mint: string;
  age_bucket: AgeBucket;
  taken_at: string;
  price_usd: number | null;
  reserve_usd: number | null;
  features_json: string;
}

export interface CheckpointRow {
  snapshot_id: number;
  offset: Offset;
  price_usd: number | null;
  reserve_usd: number | null;
  taken_at: string;
}

export interface TrainRowRaw extends SnapshotRow {
  checkpoints: CheckpointRow[];
}

export interface PassRow {
  id: number;
  wallet: string;
  mint: string;
  symbol: string | null;
  price_usd: number;
  at: string;
  signature: string;
  message: string;
}

const iso = (ms: number) => new Date(ms).toISOString();

export function openDb(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);

  const q = <T>(sql: string, ...params: Array<string | number | null>) => db.prepare(sql).all(...params) as T[];
  const one = <T>(sql: string, ...params: Array<string | number | null>) => db.prepare(sql).get(...params) as T | undefined;
  const run = (sql: string, ...params: Array<string | number | null>) => db.prepare(sql).run(...params);

  return {
    raw: db,
    close: () => db.close(),

    upsertPool(p: PoolRow, discoveredAtMs: number) {
      run(
        `INSERT INTO pools (pool, mint, dex, created_at, discovered_at, symbol, name, source)
         VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(pool) DO NOTHING`,
        p.pool, p.mint, p.dex, p.created_at, iso(discoveredAtMs), p.symbol ?? null, p.name ?? null, p.source ?? null,
      );
    },
    getPool: (pool: string) => one<PoolRow>(`SELECT * FROM pools WHERE pool = ?`, pool),
    updatePoolMeta(pool: string, dex: string, symbol?: string | null, name?: string | null) {
      run(`UPDATE pools SET dex = ?, symbol = COALESCE(?, symbol), name = COALESCE(?, name) WHERE pool = ?`, dex, symbol ?? null, name ?? null, pool);
    },
    deletePool(pool: string) {
      run(`DELETE FROM pools WHERE pool = ?`, pool);
    },
    poolCount: () => one<{ n: number }>(`SELECT COUNT(*) AS n FROM pools`)!.n,

    /** Pools whose `bucket` snapshot is due at `nowMs` and not yet taken (created no earlier than `maxLateSec` ago past due). */
    dueSnapshots(bucket: AgeBucket, nowMs: number, ageSec: number, maxLateSec = 6 * 3600, limit = 300) {
      const dueBefore = iso(nowMs - ageSec * 1000);
      const notTooLate = iso(nowMs - (ageSec + maxLateSec) * 1000);
      return q<PoolRow>(
        `SELECT p.* FROM pools p
         WHERE p.created_at <= ? AND p.created_at >= ?
           AND NOT EXISTS (SELECT 1 FROM snapshots s WHERE s.pool = p.pool AND s.age_bucket = ?)
         ORDER BY p.created_at LIMIT ?`,
        dueBefore, notTooLate, bucket, limit,
      );
    },

    insertSnapshot(s: Omit<SnapshotRow, "id"> & { raw_json?: string | null }): number {
      const r = run(
        `INSERT INTO snapshots (pool, mint, age_bucket, taken_at, price_usd, reserve_usd, features_json, raw_json)
         VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(pool, age_bucket) DO NOTHING`,
        s.pool, s.mint, s.age_bucket, s.taken_at, s.price_usd, s.reserve_usd, s.features_json, s.raw_json ?? null,
      );
      return r.changes ? Number(r.lastInsertRowid) : 0;
    },

    /** Snapshots that need checkpoint `offset` now (within a 6 h grace window). */
    dueCheckpoints(offset: Offset, nowMs: number, offsetSec: number, limit = 600) {
      const dueBefore = iso(nowMs - offsetSec * 1000);
      const notTooLate = iso(nowMs - (offsetSec + 6 * 3600) * 1000);
      return q<SnapshotRow>(
        `SELECT s.* FROM snapshots s
         WHERE s.taken_at <= ? AND s.taken_at >= ?
           AND NOT EXISTS (SELECT 1 FROM checkpoints c WHERE c.snapshot_id = s.id AND c.offset = ?)
         ORDER BY s.taken_at LIMIT ?`,
        dueBefore, notTooLate, offset, limit,
      );
    },

    insertCheckpoint(c: CheckpointRow) {
      run(
        `INSERT INTO checkpoints (snapshot_id, offset, price_usd, reserve_usd, taken_at) VALUES (?,?,?,?,?)
         ON CONFLICT(snapshot_id, offset) DO NOTHING`,
        c.snapshot_id, c.offset, c.price_usd, c.reserve_usd, c.taken_at,
      );
    },

    /** Snapshots of `bucket` with a 24h checkpoint, optionally limited to taken_at in [from, to]. */
    trainingRows(bucket: AgeBucket, window: { from?: string; to?: string } = {}): TrainRowRaw[] {
      const rows = q<SnapshotRow>(
        `SELECT s.* FROM snapshots s
         WHERE s.age_bucket = ? AND s.taken_at >= ? AND s.taken_at <= ?
           AND EXISTS (SELECT 1 FROM checkpoints c WHERE c.snapshot_id = s.id AND c.offset = '24h')
         ORDER BY s.taken_at`,
        bucket, window.from ?? "0000", window.to ?? "9999",
      );
      if (rows.length === 0) return [];
      const cps = q<CheckpointRow>(
        `SELECT c.* FROM checkpoints c JOIN snapshots s ON s.id = c.snapshot_id
         WHERE s.age_bucket = ? AND s.taken_at >= ? AND s.taken_at <= ?`,
        bucket, window.from ?? "0000", window.to ?? "9999",
      );
      const by = new Map<number, CheckpointRow[]>();
      for (const c of cps) {
        const list = by.get(c.snapshot_id) ?? [];
        list.push(c);
        by.set(c.snapshot_id, list);
      }
      return rows.map((r) => ({ ...r, checkpoints: by.get(r.id) ?? [] }));
    },

    pendingOutcomeCount(bucket: AgeBucket, window: { from: string; to: string }) {
      return one<{ n: number }>(
        `SELECT COUNT(*) AS n FROM snapshots s WHERE s.age_bucket = ? AND s.taken_at >= ? AND s.taken_at <= ?
         AND NOT EXISTS (SELECT 1 FROM checkpoints c WHERE c.snapshot_id = s.id AND c.offset = '24h')`,
        bucket, window.from, window.to,
      )!.n;
    },

    insertVerdict(v: { mint: string; pool: string | null; created_at: string; model_hash: string | null; p: number | null; label: string; payload_json: string }) {
      return Number(
        run(
          `INSERT INTO verdicts (mint, pool, created_at, model_hash, p, label, payload_json) VALUES (?,?,?,?,?,?,?)`,
          v.mint, v.pool, v.created_at, v.model_hash, v.p, v.label, v.payload_json,
        ).lastInsertRowid,
      );
    },
    verdictsBetween: (from: string, to: string) =>
      q<{ id: number; mint: string; pool: string | null; created_at: string; model_hash: string | null; p: number | null; label: string }>(
        `SELECT id, mint, pool, created_at, model_hash, p, label FROM verdicts WHERE created_at >= ? AND created_at <= ? ORDER BY id`,
        from, to,
      ),

    recentVerdicts: (limit = 40) =>
      q<{ payload_json: string }>(
        `SELECT payload_json FROM verdicts WHERE label IN ('likely_dead','coin_flip','holding_up') ORDER BY id DESC LIMIT ?`,
        limit,
      ).map((r) => JSON.parse(r.payload_json) as unknown),

    /** Tokens created since `sinceIso` whose pool still held at least `minReserveUsd` at the 30-minute snapshot, newest first. */
    freshLaunches: (sinceIso: string, minReserveUsd: number, limit = 20) =>
      q<{ mint: string; pool: string; symbol: string | null; name: string | null; dex: string; created_at: string; reserve_usd: number; price_usd: number | null; p: number | null; label: string | null }>(
        `SELECT p.mint, p.pool, p.symbol, p.name, p.dex, p.created_at, s.reserve_usd, s.price_usd, pr.p, pr.label
         FROM snapshots s JOIN pools p ON p.pool = s.pool LEFT JOIN predictions pr ON pr.snapshot_id = s.id
         WHERE s.age_bucket = '30m' AND p.created_at >= ? AND s.reserve_usd >= ?
         ORDER BY p.created_at DESC LIMIT ?`,
        sinceIso, minReserveUsd, limit,
      ),

    upsertUser(wallet: string, nowMs: number) {
      run(`INSERT INTO users (wallet, created_at) VALUES (?, ?) ON CONFLICT(wallet) DO NOTHING`, wallet, iso(nowMs));
    },
    getUser: (wallet: string) =>
      one<{ wallet: string; pro_until: string | null; pro_via: string | null; sgt_mint: string | null }>(`SELECT * FROM users WHERE wallet = ?`, wallet),
    setPro(wallet: string, untilIso: string, via: "sgt" | "skr", sgtMint?: string) {
      run(`UPDATE users SET pro_until = ?, pro_via = ?, sgt_mint = COALESCE(?, sgt_mint) WHERE wallet = ?`, untilIso, via, sgtMint ?? null, wallet);
    },
    sgtMintOwner: (mint: string) => one<{ wallet: string }>(`SELECT wallet FROM users WHERE sgt_mint = ?`, mint)?.wallet,

    upsertDevice(token: string, wallet: string, nowMs: number) {
      run(`INSERT INTO devices (token, wallet, created_at) VALUES (?,?,?) ON CONFLICT(token) DO UPDATE SET wallet = excluded.wallet`, token, wallet, iso(nowMs));
    },
    devicesFor: (wallet: string) => q<{ token: string }>(`SELECT token FROM devices WHERE wallet = ?`, wallet).map((r) => r.token),

    insertPass(p: Omit<PassRow, "id">) {
      return Number(
        run(
          `INSERT INTO passes (wallet, mint, symbol, price_usd, at, signature, message) VALUES (?,?,?,?,?,?,?)`,
          p.wallet, p.mint, p.symbol, p.price_usd, p.at, p.signature, p.message,
        ).lastInsertRowid,
      );
    },
    passesFor: (wallet: string) => q<PassRow>(`SELECT * FROM passes WHERE wallet = ? ORDER BY at DESC`, wallet),

    setWatch(wallet: string, mint: string, nowMs: number) {
      run(`INSERT INTO watches (wallet, mint, created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING`, wallet, mint, iso(nowMs));
    },
    unsetWatch(wallet: string, mint: string) {
      run(`DELETE FROM watches WHERE wallet = ? AND mint = ?`, wallet, mint);
    },
    watchesFor: (wallet: string) => q<{ mint: string }>(`SELECT mint FROM watches WHERE wallet = ?`, wallet).map((r) => r.mint),
    allWatchedMints: () => q<{ mint: string }>(`SELECT DISTINCT mint FROM watches`).map((r) => r.mint),
    walletsWatching: (mint: string) => q<{ wallet: string }>(`SELECT wallet FROM watches WHERE mint = ?`, mint).map((r) => r.wallet),

    insertAlarm(mint: string, kind: string, atIso: string, payload: unknown) {
      run(`INSERT INTO alarms (mint, kind, at, payload_json) VALUES (?,?,?,?)`, mint, kind, atIso, JSON.stringify(payload));
    },
    lastAlarmFor: (mint: string, sinceIso: string) =>
      one<{ kind: string; at: string; payload_json: string }>(
        `SELECT kind, at, payload_json FROM alarms WHERE mint = ? AND at >= ? ORDER BY id DESC LIMIT 1`,
        mint, sinceIso,
      ),
    recentAlarms: (limit = 50) =>
      q<{ mint: string; kind: string; at: string; payload_json: string }>(`SELECT mint, kind, at, payload_json FROM alarms ORDER BY id DESC LIMIT ?`, limit),

    createInvoice(id: string, wallet: string, amountRaw: string, nowMs: number) {
      run(`INSERT INTO invoices (id, wallet, amount_raw, created_at) VALUES (?,?,?,?)`, id, wallet, amountRaw, iso(nowMs));
    },
    getInvoice: (id: string) =>
      one<{ id: string; wallet: string; amount_raw: string; paid_sig: string | null }>(`SELECT * FROM invoices WHERE id = ?`, id),
    markInvoicePaid(id: string, sig: string, nowMs: number) {
      run(`UPDATE invoices SET paid_sig = ?, paid_at = ? WHERE id = ? AND paid_sig IS NULL`, sig, iso(nowMs), id);
    },

    insertCommitment(kind: string, payload: string, txSig: string | null, nowMs: number) {
      run(`INSERT INTO commitments (kind, payload, tx_sig, at) VALUES (?,?,?,?)`, kind, payload, txSig, iso(nowMs));
    },
    commitments: () => q<{ kind: string; payload: string; tx_sig: string | null; at: string }>(`SELECT kind, payload, tx_sig, at FROM commitments ORDER BY id`),

    insertPrediction(r: { snapshot_id: number; model_hash: string; p: number; label: string; features_sha256: string; at: string }) {
      run(
        `INSERT INTO predictions (snapshot_id, model_hash, p, label, features_sha256, at) VALUES (?,?,?,?,?,?) ON CONFLICT(snapshot_id) DO NOTHING`,
        r.snapshot_id, r.model_hash, r.p, r.label, r.features_sha256, r.at,
      );
    },
    /** Eval leaves for snapshots taken in [from, to): bucket, min reserve, with their stored prediction. */
    predictedSnapshots: (bucket: AgeBucket, from: string, to: string, minReserveUsd: number) =>
      q<{ id: number; pool: string; mint: string; taken_at: string; reserve_usd: number | null; p: number; label: string; features_sha256: string; model_hash: string }>(
        `SELECT s.id, s.pool, s.mint, s.taken_at, s.reserve_usd, pr.p, pr.label, pr.features_sha256, pr.model_hash
         FROM snapshots s JOIN predictions pr ON pr.snapshot_id = s.id
         WHERE s.age_bucket = ? AND s.taken_at >= ? AND s.taken_at < ? AND COALESCE(s.reserve_usd, 0) >= ?
         ORDER BY s.taken_at, s.id`,
        bucket, from, to, minReserveUsd,
      ),
    hasCommitment: (kind: string, key: string) =>
      Boolean(one<{ n: number }>(`SELECT COUNT(*) AS n FROM commitments WHERE kind = ? AND payload LIKE ?`, kind, `%:${key}:%`)?.n),

    creditsFor: (day: string) => one<{ used: number }>(`SELECT used FROM credit_log WHERE day = ?`, day)?.used ?? 0,
    setCredits(day: string, used: number) {
      run(`INSERT INTO credit_log (day, used) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET used = excluded.used`, day, used);
    },
  };
}

export type Db = ReturnType<typeof openDb>;
