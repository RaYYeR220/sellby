import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { openDb } from "../db/db.ts";
import { scorecard } from "../eval/scorecard.ts";
import type { ModelArtifact } from "../model/artifact.ts";

const { values } = parseArgs({
  options: {
    db: { type: "string", default: "data/sellby.sqlite" },
    model: { type: "string", default: "models/v1.json" },
    from: { type: "string" },
    to: { type: "string" },
    out: { type: "string" },
  },
});

const model = JSON.parse(readFileSync(values.model!, "utf8")) as ModelArtifact;
const window = { from: values.from ?? model.trainWindow.to, to: values.to ?? new Date().toISOString() };
const card = scorecard(openDb(values.db!), model, window, new Date().toISOString());
const out = values.out ?? `eval/results/scorecard-${window.from.slice(0, 10)}_${window.to.slice(0, 10)}.json`;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(card, null, 2));
for (const [b, c] of Object.entries(card.perBucket)) {
  console.log(
    `${b.padEnd(4)} n=${c.n} dead=${(c.baseRateDead * 100).toFixed(1)}% | ours AUC ${c.ours.auc.toFixed(3)} recall@likely_dead ${((c.ours.likelyDead.recall ?? 0) * 100).toFixed(1)}% prec ${((c.ours.likelyDead.precision ?? 0) * 100).toFixed(1)}% | authority checklist recall ${((c.authorityChecklist.recall ?? 0) * 100).toFixed(1)}% | GT AUC ${c.gtScore.auc.toFixed(3)}`,
  );
}
console.log(`-> ${out}`);
