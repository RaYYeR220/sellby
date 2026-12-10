import { AGE_BUCKETS, type AgeBucket, type Db } from "../db/db.ts";
import { auc } from "../eval/metrics.ts";
import { artifactHash, type BucketModel, type ModelArtifact } from "./artifact.ts";
import type { FeatureVector } from "./features.ts";
import { predict, standardize, trainLogistic, type TrainOptions } from "./logistic.ts";
import type { NeighborRow } from "./neighbors.ts";
import { outcomeOf } from "./outcome.ts";

export const THRESHOLDS = { likelyDead: 0.8, coinFlip: 0.5 } as const;

export interface LabeledRow {
  x: FeatureVector;
  y: 0 | 1;
  deadAt: NeighborRow["deadAt"];
  takenAt: string;
  mint: string;
  reserveUsd: number | null;
}

export function labeledRows(db: Db, bucket: AgeBucket, window: { from?: string; to?: string }): LabeledRow[] {
  const out: LabeledRow[] = [];
  for (const r of db.trainingRows(bucket, window)) {
    const o = outcomeOf(r.price_usd, r.checkpoints);
    if (o.dead24 === null) continue;
    out.push({ x: JSON.parse(r.features_json) as FeatureVector, y: o.dead24, deadAt: o.deadAt, takenAt: r.taken_at, mint: r.mint, reserveUsd: r.reserve_usd });
  }
  return out;
}

export interface TrainReport {
  bucket: AgeBucket;
  n: number;
  baseRateDead: number;
  holdoutAuc: number | null;
  skipped?: string;
}

export function trainArtifact(
  db: Db,
  window: { from: string; to: string },
  nowIso: string,
  opts: TrainOptions & { minReserveUsd?: number } = {},
): { artifact: ModelArtifact; reports: TrainReport[] } {
  const ageBuckets: ModelArtifact["ageBuckets"] = {};
  const reports: TrainReport[] = [];
  for (const bucket of AGE_BUCKETS) {
    const all = labeledRows(db, bucket, window);
    const rows = opts.minReserveUsd === undefined ? all : all.filter((r) => (r.reserveUsd ?? 0) >= opts.minReserveUsd!);
    const pos = rows.filter((r) => r.y === 1).length;
    const baseRateDead = rows.length ? pos / rows.length : 0;
    if (rows.length < 40 || pos < 5 || rows.length - pos < 5) {
      reports.push({ bucket, n: rows.length, baseRateDead, holdoutAuc: null, skipped: "too few rows or one class" });
      continue;
    }
    const cut = Math.floor(rows.length * 0.8);
    const head = rows.slice(0, cut);
    const tail = rows.slice(cut);
    const probe = trainLogistic(head, opts);
    const holdoutAuc = tail.some((r) => r.y === 1) && tail.some((r) => r.y === 0)
      ? auc(tail.map((r) => predict(probe, r.x)), tail.map((r) => r.y))
      : null;
    const model = trainLogistic(rows, opts);
    const bm: BucketModel = { ...model, n: rows.length, baseRateDead, holdoutAuc };
    ageBuckets[bucket] = bm;
    reports.push({ bucket, n: rows.length, baseRateDead, holdoutAuc });
  }
  const base = {
    version: "v1" as const, trainedAt: nowIso, trainWindow: window, thresholds: { ...THRESHOLDS }, ageBuckets,
    ...(opts.minReserveUsd === undefined ? {} : { trainMinReserveUsd: opts.minReserveUsd }),
  };
  return { artifact: { ...base, sha256: artifactHash(base) }, reports };
}

/** Neighbour pool for "tokens like this", standardized with the bucket model's scaler. */
export function neighborPool(db: Db, artifact: ModelArtifact, bucket: AgeBucket): NeighborRow[] {
  const m = artifact.ageBuckets[bucket];
  if (!m) return [];
  return labeledRows(db, bucket, { to: artifact.trainWindow.to }).map((r) => ({
    z: standardize(m, r.x),
    deadAt: r.deadAt,
    takenAt: r.takenAt,
    mint: r.mint,
    reserveUsd: r.reserveUsd,
  }));
}
