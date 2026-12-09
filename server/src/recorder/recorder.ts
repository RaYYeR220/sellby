import { CgBudgetExceeded, CgNotFound, CgRateLimited, type Cg } from "../cg/client.ts";
import { num, type PoolResource, type TokenInfoAttrs } from "../cg/types.ts";
import type { NewTokenEvent } from "../cg/ws.ts";
import { AGE_BUCKETS, AGE_SECONDS, OFFSETS, OFFSET_SECONDS, type AgeBucket, type Db } from "../db/db.ts";
import { createHash } from "node:crypto";
import { extractFeatures, type FeatureVector } from "../model/features.ts";

export const BONDING_DEXES = new Set([
  "pump-fun",
  "letsbonk-fun",
  "meteora-dbc",
  "raydium-launchlab",
  "boop-fun",
  "believe",
  "moonshot",
  "bags",
  "heaven",
]);

/** Polling discovery skips pools born with less than this in them (dust); WS discovery snapshots everything. */
export const MIN_DISCOVERY_RESERVE_USD = 1000;

/** Pools where CoinGecko reports liquidity events (Solana only). */
export const LP_EVENT_DEXES = new Set(["pumpswap", "meteora-damm-v2"]);

/** Buckets that also pull token info (security + holders); the rest use pool data only to save credits. */
const INFO_BUCKETS = new Set<AgeBucket>(["30m", "24h"]);

export interface TickReport {
  snapshots: number;
  checkpoints: number;
  skipped: number;
  paused: boolean;
}

export type Predictor = (bucket: AgeBucket, x: FeatureVector) => { p: number; label: string; modelHash: string } | null;

export interface RecorderDeps {
  cg: Cg;
  db: Db;
  /** Frozen model: every snapshot gets its prediction stored at snapshot time (pre-registration). */
  predictor?: Predictor;
  now?: () => number;
  log?: (msg: string) => void;
}

const iso = (ms: number) => new Date(ms).toISOString();
const idTail = (id: string | undefined) => (id ? id.slice(id.indexOf("_") + 1) : "");

function chunk<T>(xs: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

export function createRecorder({ cg, db, predictor, now = Date.now, log = () => {} }: RecorderDeps) {
  let pausedUntil = 0;
  let running = false;

  function discover(p: { pool: string; mint: string; dex: string; createdAt: string; symbol?: string; name?: string; source: string }) {
    if (BONDING_DEXES.has(p.dex)) return;
    db.upsertPool({ pool: p.pool, mint: p.mint, dex: p.dex, created_at: p.createdAt, symbol: p.symbol, name: p.name, source: p.source }, now());
  }

  async function multi(pools: string[]): Promise<Map<string, PoolResource>> {
    const out = new Map<string, PoolResource>();
    for (const group of chunk(pools, 30)) {
      const r = await cg.poolsMulti(group);
      for (const p of r.data.data) out.set(p.attributes.address, p);
    }
    return out;
  }

  async function lpRemoved1h(pool: string, dex: string, atMs: number): Promise<number | null> {
    if (cg.publicMode || !LP_EVENT_DEXES.has(dex)) return null;
    try {
      const r = await cg.liquidityEvents(pool, { kind: "remove" });
      const since = atMs - 3600e3;
      return r.data.data
        .filter((e) => Date.parse(e.attributes.block_timestamp) >= since)
        .reduce((s, e) => s + (num(e.attributes.volume_in_usd) ?? 0), 0);
    } catch (e) {
      if (e instanceof CgNotFound) return null;
      throw e;
    }
  }

  async function snapshotBucket(bucket: AgeBucket): Promise<{ taken: number; skipped: number }> {
    const due = db.dueSnapshots(bucket, now(), AGE_SECONDS[bucket]);
    if (due.length === 0) return { taken: 0, skipped: 0 };
    const found = await multi(due.map((d) => d.pool));
    let taken = 0;
    let skipped = 0;
    for (const row of due) {
      const res = found.get(row.pool);
      if (!res) {
        skipped++;
        continue;
      }
      const dex = idTail(res.relationships?.dex?.data?.id) || row.dex;
      if (BONDING_DEXES.has(dex)) {
        db.deletePool(row.pool);
        skipped++;
        continue;
      }
      if (dex !== row.dex) db.updatePoolMeta(row.pool, dex);
      let info: TokenInfoAttrs | null = null;
      if (INFO_BUCKETS.has(bucket)) {
        try {
          info = (await cg.tokenInfo(row.mint)).data.data.attributes;
        } catch (e) {
          if (!(e instanceof CgNotFound)) throw e;
        }
      }
      const t = now();
      const lp = bucket === "30m" ? await lpRemoved1h(row.pool, dex, t) : null;
      const ageSec = (t - Date.parse(row.created_at)) / 1000;
      const features = extractFeatures({ poolAttrs: res.attributes, tokenInfo: info, lpRemovedUsd1h: lp, ageSec, dex });
      const featuresJson = JSON.stringify(features);
      const snapshotId = db.insertSnapshot({
        pool: row.pool,
        mint: row.mint,
        age_bucket: bucket,
        taken_at: iso(t),
        price_usd: num(res.attributes.base_token_price_usd),
        reserve_usd: num(res.attributes.reserve_in_usd),
        features_json: featuresJson,
        raw_json: JSON.stringify({ pool: res.attributes, info, lpRemovedUsd1h: lp, dex }),
      });
      const pred = snapshotId ? predictor?.(bucket, features) : null;
      if (snapshotId && pred) {
        db.insertPrediction({
          snapshot_id: snapshotId,
          model_hash: pred.modelHash,
          p: pred.p,
          label: pred.label,
          features_sha256: createHash("sha256").update(featuresJson).digest("hex"),
          at: iso(t),
        });
      }
      taken++;
    }
    return { taken, skipped };
  }

  /** All offsets that are due are read in one batch of /pools/multi calls (30 pools per call). */
  async function checkpointsDue(): Promise<number> {
    const due = OFFSETS.flatMap((offset) => db.dueCheckpoints(offset, now(), OFFSET_SECONDS[offset]).map((s) => ({ s, offset })));
    if (due.length === 0) return 0;
    const found = await multi([...new Set(due.map((d) => d.s.pool))]);
    let written = 0;
    for (const { s, offset } of due) {
      const res = found.get(s.pool);
      if (!res) continue;
      db.insertCheckpoint({
        snapshot_id: s.id,
        offset,
        price_usd: num(res.attributes.base_token_price_usd),
        reserve_usd: num(res.attributes.reserve_in_usd),
        taken_at: iso(now()),
      });
      written++;
    }
    return written;
  }

  return {
    onNewToken(ev: NewTokenEvent) {
      if (ev.network !== "solana" || !ev.pool || !ev.token) return;
      if (ev.type !== "launchpad_graduated" && ev.type !== "dex_new") return;
      discover({ pool: ev.pool, mint: ev.token, dex: "unknown", createdAt: iso(ev.at), symbol: ev.symbol, name: ev.name, source: `ws:${ev.type}` });
    },

    async pollNewPools(): Promise<number> {
      const r = await cg.newPools(1);
      let added = 0;
      for (const p of r.data.data) {
        const dex = idTail(p.relationships?.dex?.data?.id);
        const mint = idTail(p.relationships?.base_token?.data?.id);
        if (!mint || BONDING_DEXES.has(dex)) continue;
        if ((num(p.attributes.reserve_in_usd) ?? 0) < MIN_DISCOVERY_RESERVE_USD) continue;
        discover({ pool: p.attributes.address, mint, dex, createdAt: p.attributes.pool_created_at, source: "poll:new_pools" });
        added++;
      }
      return added;
    },

    async tick(): Promise<TickReport> {
      if (running || now() < pausedUntil) return { snapshots: 0, checkpoints: 0, skipped: 0, paused: now() < pausedUntil };
      running = true;
      let snapshots = 0;
      let skipped = 0;
      let checkpoints = 0;
      try {
        for (const b of AGE_BUCKETS) {
          const r = await snapshotBucket(b);
          snapshots += r.taken;
          skipped += r.skipped;
        }
        checkpoints = await checkpointsDue();
        return { snapshots, checkpoints, skipped, paused: false };
      } catch (e) {
        if (e instanceof CgBudgetExceeded || e instanceof CgRateLimited) {
          pausedUntil = now() + 10 * 60e3;
          log(`recorder paused 10 min: ${(e as Error).message}`);
          return { snapshots, checkpoints, skipped, paused: true };
        }
        throw e;
      } finally {
        running = false;
      }
    },
  };
}

export type Recorder = ReturnType<typeof createRecorder>;
