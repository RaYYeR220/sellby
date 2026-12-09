import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname } from "node:path";
import { serve } from "@hono/node-server";
import { createCg } from "./cg/client.ts";
import { createCgStream, type CgStream } from "./cg/ws.ts";
import { loadConfig } from "./config.ts";
import { loadSigner } from "./chain/memo.ts";
import { createRpc } from "./chain/rpc.ts";
import { sgtMintsFor } from "./chain/sgt.ts";
import { createSiws } from "./chain/siws.ts";
import { AGE_BUCKETS, openDb, type AgeBucket } from "./db/db.ts";
import { scorecard, type Scorecard } from "./eval/scorecard.ts";
import { createApp } from "./http/app.ts";
import { createSessions } from "./http/session.ts";
import type { ModelArtifact } from "./model/artifact.ts";
import type { NeighborRow } from "./model/neighbors.ts";
import { neighborPool } from "./model/train.ts";
import { createPush } from "./push/fcm.ts";
import { createRecorder, type Predictor } from "./recorder/recorder.ts";
import { predict } from "./model/logistic.ts";
import { commitClosedHours } from "./eval/commit.ts";
import { postMemo } from "./chain/memo.ts";
import { createVerdictService } from "./verdict/service.ts";
import { createWatcher } from "./watch/watcher.ts";

const cfg = loadConfig();
const log = (s: string) => console.log(`${new Date().toISOString()} ${s}`);
const db = openDb(cfg.dbPath);

// ---- CoinGecko with credits persisted per UTC day ----
const day = new Date().toISOString().slice(0, 10);
let lastCreditWrite = 0;
const cg = createCg(cfg, {
  initialCredits: { day, used: db.creditsFor(day) },
  onCredit: (d, used) => {
    if (Date.now() - lastCreditWrite > 5000) {
      lastCreditWrite = Date.now();
      db.setCredits(d, used);
    }
  },
});

// ---- model + neighbour pools (reloaded when the file changes) ----
const modelPath = process.env.MODEL_PATH || "models/v1.json";
let artifact: ModelArtifact | null = null;
let modelMtime = 0;
const neighbors = new Map<AgeBucket, { at: number; rows: NeighborRow[] }>();
function reloadModel() {
  if (!existsSync(modelPath)) return;
  const m = statSync(modelPath).mtimeMs;
  if (m === modelMtime) return;
  artifact = JSON.parse(readFileSync(modelPath, "utf8")) as ModelArtifact;
  modelMtime = m;
  neighbors.clear();
  log(`model ${artifact.sha256.slice(0, 12)} loaded (${Object.keys(artifact.ageBuckets).join(",")})`);
}
reloadModel();
setInterval(reloadModel, 60_000);
function neighborsFor(b: AgeBucket): NeighborRow[] {
  if (!artifact) return [];
  const hit = neighbors.get(b);
  if (hit && Date.now() - hit.at < 30 * 60e3) return hit.rows;
  const rows = neighborPool(db, artifact, b);
  neighbors.set(b, { at: Date.now(), rows });
  return rows;
}

const verdicts = createVerdictService({ cg, db, model: () => ({ artifact, neighbors: neighborsFor }) });
const push = createPush(cfg.fcmCredentialsPath, log);
const predictor: Predictor = (bucket, x) => {
  const m = artifact?.ageBuckets[bucket];
  if (!artifact || !m) return null;
  const p = predict(m, x);
  const label = p >= artifact.thresholds.likelyDead ? "likely_dead" : p >= artifact.thresholds.coinFlip ? "coin_flip" : "holding_up";
  return { p, label, modelHash: artifact.sha256 };
};
const recorder = createRecorder({ cg, db, predictor, log });

// ---- stream (Analyst key) or polling fallback ----
let stream: CgStream | null = null;
const watcherRef: { current: ReturnType<typeof createWatcher> | null } = { current: null };
if (!cfg.publicMode) {
  stream = createCgStream(
    cfg,
    {
      onNewToken: (e) => recorder.onNewToken(e),
      onTokenPrice: (e) => void watcherRef.current?.onTokenPrice(e),
      onPoolStats: (e) => void watcherRef.current?.onPoolStats(e),
      onTrade: (e) => void watcherRef.current?.onTrade(e),
      onStatus: (s, detail) => log(`stream ${s}${detail ? `: ${detail}` : ""}`),
    },
    { newTokens: process.env.RECORDER !== "off" },
  );
} else if (process.env.RECORDER !== "off") {
  setInterval(() => void recorder.pollNewPools().catch((e) => log(`poll: ${e.message}`)), 30_000);
}
const watcher = createWatcher({ cg, db, push, stream, log });
watcherRef.current = watcher;

if (process.env.RECORDER !== "off") {
  setInterval(() => {
    void recorder
      .tick()
      .then((r) => (r.snapshots || r.checkpoints) && log(`recorder +${r.snapshots} snapshots +${r.checkpoints} checkpoints${r.skipped ? ` (${r.skipped} skipped)` : ""}`))
      .catch((e) => log(`recorder: ${e.message}`));
  }, Number(process.env.RECORDER_TICK_MS) || 60_000); // a minute fills /pools/multi batches; snapshots land within a minute of their age
}
setInterval(() => void watcher.pollLiquidity().catch((e) => log(`lp: ${e.message}`)), 60_000);

// restore watches after a restart
void (async () => {
  for (const mint of db.allWatchedMints()) {
    try {
      const t = await verdicts.target(mint);
      if (t) watcher.add(t);
    } catch (e) {
      log(`restore watch ${mint}: ${(e as Error).message}`);
    }
  }
})();

// ---- scorecard (eval window from env) ----
let card: { at: number; value: Scorecard | null } = { at: 0, value: null };
function currentScorecard(): Scorecard | null {
  const from = process.env.EVAL_FROM;
  const to = process.env.EVAL_TO;
  if (!artifact || !from || !to) return null;
  if (Date.now() - card.at < 10 * 60e3) return card.value;
  const end = new Date(Math.min(Date.now(), Date.parse(to))).toISOString();
  card = { at: Date.now(), value: scorecard(db, artifact, { from, to: end }, new Date().toISOString()) };
  return card.value;
}

// ---- session secret ----
const secretPath = process.env.SESSION_SECRET_PATH || "data/session.secret";
if (!process.env.SESSION_SECRET && !existsSync(secretPath)) {
  mkdirSync(dirname(secretPath), { recursive: true });
  writeFileSync(secretPath, randomBytes(32).toString("hex"), { mode: 0o600 });
}
const secret = process.env.SESSION_SECRET || readFileSync(secretPath, "utf8").trim();

const signer = existsSync(cfg.serverKeypairPath) ? await loadSigner(cfg.serverKeypairPath) : null;
const serverWallet = signer ? String(signer.address) : (process.env.SERVER_WALLET ?? "");

// ---- hourly pre-registration commitments during the eval window ----
if (signer && process.env.EVAL_FROM && process.env.EVAL_TO) {
  const window = { from: process.env.EVAL_FROM, to: process.env.EVAL_TO };
  let committing = false;
  setInterval(() => {
    if (committing) return;
    committing = true;
    void commitClosedHours({ db, window, now: Date.now(), post: (memo) => postMemo(cfg.rpcUrl, signer, memo), log })
      .catch((e) => log(`commit: ${(e as Error).message}`))
      .finally(() => (committing = false));
  }, 5 * 60e3);
}
const rpc = createRpc(cfg.rpcUrl);

const app = createApp({
  db,
  cg,
  verdicts,
  siws: createSiws(),
  sessions: createSessions(secret),
  watcher,
  rpc,
  serverWallet,
  siwsDomain: process.env.SIWS_DOMAIN || "getsellby.vercel.app",
  scorecard: currentScorecard,
  sgtMints: (w) => sgtMintsFor(cfg.rpcUrl, w),
});

serve({ fetch: app.fetch, port: cfg.port, hostname: process.env.HOST || "0.0.0.0" });
log(`sellby api on :${cfg.port} (${cfg.publicMode ? "public onchain API, no key" : "CoinGecko Pro"}) buckets=${AGE_BUCKETS.join(",")} wallet=${serverWallet || "none"}`);
