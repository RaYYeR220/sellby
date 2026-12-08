import { AGE_BUCKETS, type AgeBucket, type Db } from "../db/db.ts";
import type { ModelArtifact } from "../model/artifact.ts";
import type { FeatureVector } from "../model/features.ts";
import { predict } from "../model/logistic.ts";
import { outcomeOf } from "../model/outcome.ts";
import { auc, brier, confusion, type Confusion } from "./metrics.ts";

/** Pre-registered universe: tokens with at least this much liquidity at snapshot time. */
export const MIN_RESERVE_USD = 5000;

export interface EvalRow {
  x: FeatureVector;
  y: 0 | 1;
  reserveUsd: number | null;
  takenAt: string;
  mint: string;
  pool: string;
}

export function evalRows(db: Db, bucket: AgeBucket, window: { from: string; to: string }): EvalRow[] {
  const out: EvalRow[] = [];
  for (const r of db.trainingRows(bucket, window)) {
    if ((r.reserve_usd ?? 0) < MIN_RESERVE_USD) continue;
    const o = outcomeOf(r.price_usd, r.checkpoints);
    if (o.dead24 === null) continue;
    out.push({ x: JSON.parse(r.features_json) as FeatureVector, y: o.dead24, reserveUsd: r.reserve_usd, takenAt: r.taken_at, mint: r.mint, pool: r.pool });
  }
  return out;
}

/** Baseline flags computed from the same point-in-time features the model sees. null = not enough data. */
export function authorityFlag(x: FeatureVector): boolean | null {
  if (x.missing.mint_live && x.missing.freeze_live) return null;
  return x.values.mint_live === 1 || x.values.freeze_live === 1;
}
export function fullFlag(x: FeatureVector): boolean | null {
  const a = authorityFlag(x);
  if (a === null) return null;
  return a || (!x.missing.top10_pct && x.values.top10_pct > 0.3) || (!x.missing.dev_holding_pct && x.values.dev_holding_pct > 0.1);
}
export function gtFlag(x: FeatureVector): boolean | null {
  return x.missing.gt_score ? null : x.values.gt_score < 0.75;
}

export interface BaselineCard extends Confusion {
  n: number;
}

export interface BucketCard {
  n: number;
  baseRateDead: number;
  ours: { auc: number; brier: number; likelyDead: Confusion; holdingUpN: number; holdingUpAlive: number | null };
  authorityChecklist: BaselineCard;
  fullChecklist: BaselineCard;
  gtScore: BaselineCard & { auc: number };
  alwaysTrap: Confusion;
}

export interface Scorecard {
  window: { from: string; to: string };
  modelHash: string;
  universe: { minReserveUsd: number; deathRule: string };
  perBucket: Partial<Record<AgeBucket, BucketCard>>;
  pendingOutcome: Partial<Record<AgeBucket, number>>;
  generatedAt: string;
}

function baseline(rows: EvalRow[], flag: (x: FeatureVector) => boolean | null): BaselineCard {
  const kept = rows.map((r) => ({ f: flag(r.x), y: r.y })).filter((r): r is { f: boolean; y: 0 | 1 } => r.f !== null);
  return { n: kept.length, ...confusion(kept.map((r) => r.f), kept.map((r) => r.y)) };
}

export function bucketCard(rows: EvalRow[], model: Parameters<typeof predict>[0], likelyDead: number, coinFlip: number): BucketCard {
  const y = rows.map((r) => r.y);
  const p = rows.map((r) => predict(model, r.x));
  const holding = rows.filter((_, i) => p[i]! < coinFlip);
  const gtRows = rows.filter((r) => !r.x.missing.gt_score);
  return {
    n: rows.length,
    baseRateDead: rows.length ? y.filter((v) => v === 1).length / rows.length : 0,
    ours: {
      auc: auc(p, y),
      brier: brier(p, y),
      likelyDead: confusion(p.map((v) => v >= likelyDead), y),
      holdingUpN: holding.length,
      holdingUpAlive: holding.length ? holding.filter((r) => r.y === 0).length / holding.length : null,
    },
    authorityChecklist: baseline(rows, authorityFlag),
    fullChecklist: baseline(rows, fullFlag),
    gtScore: {
      ...baseline(rows, gtFlag),
      auc: auc(gtRows.map((r) => 1 - r.x.values.gt_score), gtRows.map((r) => r.y)),
    },
    alwaysTrap: confusion(rows.map(() => true), y),
  };
}

export function scorecard(db: Db, model: ModelArtifact, window: { from: string; to: string }, nowIso: string): Scorecard {
  const perBucket: Scorecard["perBucket"] = {};
  const pendingOutcome: Scorecard["pendingOutcome"] = {};
  for (const b of AGE_BUCKETS) {
    const m = model.ageBuckets[b];
    pendingOutcome[b] = db.pendingOutcomeCount(b, window);
    if (!m) continue;
    const rows = evalRows(db, b, window);
    if (rows.length === 0) continue;
    perBucket[b] = bucketCard(rows, m, model.thresholds.likelyDead, model.thresholds.coinFlip);
  }
  return {
    window,
    modelHash: model.sha256,
    universe: { minReserveUsd: MIN_RESERVE_USD, deathRule: "24h after the snapshot: price <= 10% of the snapshot price, or under $1,000 left in the pool" },
    perBucket,
    pendingOutcome,
    generatedAt: nowIso,
  };
}
