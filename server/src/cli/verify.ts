import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { createSolanaRpc, address, type Signature } from "@solana/kit";
import { loadConfig } from "../config.ts";
import { merkleRoot } from "../chain/merkle.ts";
import { hourLeaf, type HourLeafFields } from "../eval/commit.ts";
import { artifactHash, type ModelArtifact } from "../model/artifact.ts";

// Re-derives the model hash and every hourly Merkle root from the published files,
// then compares them with the memos the Sellby wallet posted on Solana mainnet.
const { values } = parseArgs({
  options: {
    model: { type: "string", default: "models/v1.json" },
    results: { type: "string", default: "../eval/results" }, // run from server/
    wallet: { type: "string", default: "CbLotf8nU88p6KVtxWH1uLk2fWcLPpLV6JGQJofyzCJG" },
  },
});
const cfg = loadConfig();
const rpc = createSolanaRpc(cfg.rpcUrl);

const art = JSON.parse(readFileSync(values.model!, "utf8")) as ModelArtifact;
const modelOk = artifactHash(art) === art.sha256;
console.log(`model file hash ${art.sha256.slice(0, 16)}… ${modelOk ? "matches" : "DOES NOT MATCH"} its contents`);

const byHour = new Map<string, HourLeafFields[]>();
for (const f of readdirSync(values.results!).filter((n) => /^snapshots-.*\.jsonl$/.test(n))) {
  for (const line of readFileSync(join(values.results!, f), "utf8").split("\n").filter(Boolean)) {
    const r = JSON.parse(line) as HourLeafFields & { hour: string };
    const list = byHour.get(r.hour) ?? [];
    list.push(r);
    byHour.set(r.hour, list);
  }
}

/** Public RPCs rate-limit bursts: space the calls out and back off on HTTP 429. */
async function patient<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const out = await call();
      await new Promise((r) => setTimeout(r, 250));
      return out;
    } catch (e) {
      const tooMany = String((e as { context?: { statusCode?: number } }).context?.statusCode ?? (e as Error).message).includes("429");
      if (!tooMany || attempt >= 6) throw e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
}

const memos = new Map<string, { memo: string; sig: string }>();
let before: Signature | undefined;
for (let page = 0; page < 20; page++) {
  const sigs = await patient(() => rpc.getSignaturesForAddress(address(values.wallet!), { limit: 1000, before }).send());
  if (sigs.length === 0) break;
  for (const s of sigs) {
    if (s.err) continue;
    // Read the memo from the transaction itself: RPCs fill the `memo` field above only for the memo program addresses they know.
    const tx = await patient(() => rpc.getTransaction(s.signature, { encoding: "json", maxSupportedTransactionVersion: 0 }).send());
    for (const line of tx?.meta?.logMessages ?? []) {
      const hit = /sellby:v1:(model|hour):[^\s"]+/.exec(line);
      if (hit) memos.set(hit[0], { memo: hit[0], sig: s.signature });
    }
  }
  before = sigs[sigs.length - 1]!.signature;
}

let bad = 0;
const modelMemo = [...memos.keys()].find((k) => k.startsWith(`sellby:v1:model:${art.sha256}:`));
console.log(modelMemo ? `model memo on chain: https://solscan.io/tx/${memos.get(modelMemo)!.sig}` : "model memo NOT FOUND on chain");
if (!modelMemo || !modelOk) bad++;
for (const [hour, rows] of [...byHour.entries()].sort()) {
  const root = merkleRoot(rows.map(hourLeaf));
  const want = `sellby:v1:hour:${hour}:n:${rows.length}:root:${root}`;
  const ok = memos.has(want);
  if (!ok) bad++;
  console.log(`${hour}  n=${String(rows.length).padStart(3)}  ${ok ? "ok " : "MISMATCH"}  ${ok ? `https://solscan.io/tx/${memos.get(want)!.sig}` : want}`);
}
console.log(bad ? `${bad} problem(s)` : "everything matches the chain");
process.exitCode = bad ? 1 : 0;
