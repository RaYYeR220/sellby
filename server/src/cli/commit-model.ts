import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadConfig } from "../config.ts";
import { loadSigner, modelMemo, postMemo } from "../chain/memo.ts";
import { openDb } from "../db/db.ts";
import { artifactHash, type ModelArtifact } from "../model/artifact.ts";

const { values } = parseArgs({
  options: {
    model: { type: "string", default: "models/v1.json" },
    from: { type: "string", default: "2026-12-11T00:00:00Z" },
    to: { type: "string", default: "2026-12-14T12:00:00Z" },
    db: { type: "string" },
    "dry-run": { type: "boolean", default: false },
  },
});
const cfg = loadConfig();
const art = JSON.parse(readFileSync(values.model!, "utf8")) as ModelArtifact;
if (artifactHash(art) !== art.sha256) throw new Error("model file hash does not match its sha256 field");
const memo = modelMemo(art.sha256, art.thresholds, { from: values.from!, to: values.to! });
console.log(memo);
if (!values["dry-run"]) {
  const sig = await postMemo(cfg.rpcUrl, await loadSigner(cfg.serverKeypairPath), memo);
  openDb(values.db ?? cfg.dbPath).insertCommitment("model", memo, sig, Date.now());
  console.log(`https://solscan.io/tx/${sig}`);
}
