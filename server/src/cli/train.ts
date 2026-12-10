import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { openDb } from "../db/db.ts";
import { trainArtifact } from "../model/train.ts";

const { values } = parseArgs({
  options: {
    db: { type: "string", default: "data/sellby.sqlite" },
    from: { type: "string", default: "2026-12-01T00:00:00Z" },
    to: { type: "string", default: new Date().toISOString() },
    out: { type: "string", default: "models/v1.json" },
    // Train only on snapshots with at least this much in the pool (the scorecard universe is $5,000).
    "min-reserve": { type: "string" },
  },
});

const db = openDb(values.db!);
const minReserveUsd = values["min-reserve"] === undefined ? undefined : Number(values["min-reserve"]);
if (minReserveUsd !== undefined && !(minReserveUsd >= 0)) throw new Error("--min-reserve must be a number of USD");
const { artifact, reports } = trainArtifact(db, { from: values.from!, to: values.to! }, new Date().toISOString(), { minReserveUsd });
for (const r of reports) {
  const aucTxt = r.holdoutAuc === null ? "—" : r.holdoutAuc.toFixed(3);
  console.log(`${r.bucket.padEnd(4)} n=${String(r.n).padStart(5)} dead=${(r.baseRateDead * 100).toFixed(1)}% holdoutAUC=${aucTxt}${r.skipped ? ` (${r.skipped})` : ""}`);
}
mkdirSync(dirname(values.out!), { recursive: true });
writeFileSync(values.out!, JSON.stringify(artifact, null, 1));
console.log(`model ${artifact.sha256} -> ${values.out}`);
