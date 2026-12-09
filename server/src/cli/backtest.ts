// Backtest on data recorded before the evaluation window, set up the same way as the scorecard:
// time-ordered split (first 80% to train, last 20% to test), tested only on the pre-registered
// universe (at least $5,000 in the pool at the snapshot), model against the checklists.
// Compares training on every recorded pool with training on the universe only.
import { parseArgs } from "node:util";
import { AGE_BUCKETS, openDb, type AgeBucket } from "../db/db.ts";
import { bucketCard, MIN_RESERVE_USD, type BucketCard, type EvalRow } from "../eval/scorecard.ts";
import { trainLogistic } from "../model/logistic.ts";
import { labeledRows, THRESHOLDS } from "../model/train.ts";

const { values } = parseArgs({
  options: {
    db: { type: "string", default: "data/sellby.sqlite" },
    to: { type: "string", default: new Date().toISOString() },
    json: { type: "boolean", default: false },
  },
});

const db = openDb(values.db!);
const pct = (v: number | null | undefined) => (v === null || v === undefined ? "  —  " : `${(v * 100).toFixed(1).padStart(5)}%`);

interface Result {
  bucket: AgeBucket;
  trainAll: number;
  trainUniverse: number;
  test: number;
  allRows?: BucketCard;
  universeOnly?: BucketCard;
}

const results: Result[] = [];
for (const bucket of AGE_BUCKETS) {
  const rows = labeledRows(db, bucket, { to: values.to });
  const cut = Math.floor(rows.length * 0.8);
  const head = rows.slice(0, cut);
  const tail = rows.slice(cut);
  const inUniverse = (r: { reserveUsd: number | null }) => (r.reserveUsd ?? 0) >= MIN_RESERVE_USD;
  const headU = head.filter(inUniverse);
  const test: EvalRow[] = tail.filter(inUniverse).map((r) => ({ x: r.x, y: r.y, reserveUsd: r.reserveUsd, takenAt: r.takenAt, mint: r.mint, pool: "" }));
  const res: Result = { bucket, trainAll: head.length, trainUniverse: headU.length, test: test.length };
  const twoClasses = (rs: Array<{ y: 0 | 1 }>) => rs.some((r) => r.y === 1) && rs.some((r) => r.y === 0);
  if (test.length >= 10 && twoClasses(test)) {
    if (head.length >= 40 && twoClasses(head)) res.allRows = bucketCard(test, trainLogistic(head), THRESHOLDS.likelyDead, THRESHOLDS.coinFlip);
    if (headU.length >= 40 && twoClasses(headU)) res.universeOnly = bucketCard(test, trainLogistic(headU), THRESHOLDS.likelyDead, THRESHOLDS.coinFlip);
  }
  results.push(res);
}

if (values.json) {
  console.log(JSON.stringify({ to: values.to, minReserveUsd: MIN_RESERVE_USD, results }, null, 1));
} else {
  for (const r of results) {
    console.log(`\n${r.bucket}: train ${r.trainAll} rows (${r.trainUniverse} in universe), test ${r.test} universe rows`);
    const any = r.allRows ?? r.universeOnly;
    if (!any) {
      console.log("  not enough rows yet");
      continue;
    }
    console.log(`  base rate dead ${pct(any.baseRateDead)}`);
    console.log(`  method                          AUC     recall  precision  flagged`);
    for (const [name, c] of [["Sellby, trained on all pools", r.allRows], ["Sellby, trained on universe", r.universeOnly]] as const) {
      if (!c) continue;
      console.log(`  ${name.padEnd(30)} ${c.ours.auc.toFixed(3)}  ${pct(c.ours.likelyDead.recall)}  ${pct(c.ours.likelyDead.precision)}  ${pct(c.ours.likelyDead.flaggedShare)}   brier ${c.ours.brier.toFixed(3)}, holding-up alive ${pct(c.ours.holdingUpAlive)} of ${c.ours.holdingUpN}`);
    }
    console.log(`  ${"authority checklist".padEnd(30)}   —    ${pct(any.authorityChecklist.recall)}  ${pct(any.authorityChecklist.precision)}  ${pct(any.authorityChecklist.flaggedShare)}   n=${any.authorityChecklist.n}`);
    console.log(`  ${"full checklist".padEnd(30)}   —    ${pct(any.fullChecklist.recall)}  ${pct(any.fullChecklist.precision)}  ${pct(any.fullChecklist.flaggedShare)}   n=${any.fullChecklist.n}`);
    console.log(`  ${"GT Score < 75".padEnd(30)} ${any.gtScore.auc.toFixed(3)}  ${pct(any.gtScore.recall)}  ${pct(any.gtScore.precision)}  ${pct(any.gtScore.flaggedShare)}   n=${any.gtScore.n}`);
    console.log(`  ${"always trap".padEnd(30)}   —    ${pct(any.alwaysTrap.recall)}  ${pct(any.alwaysTrap.precision)}  ${pct(any.alwaysTrap.flaggedShare)}`);
  }
}
