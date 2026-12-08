import { describe, expect, it } from "vitest";
import { auc, brier, confusion } from "../src/eval/metrics.ts";
import { authorityFlag, bucketCard, fullFlag, gtFlag, type EvalRow } from "../src/eval/scorecard.ts";
import { FEATURE_NAMES, type FeatureVector } from "../src/model/features.ts";
import type { LogisticModel } from "../src/model/logistic.ts";

function fv(over: Record<string, number>, missing: string[] = []): FeatureVector {
  const values = Object.fromEntries(FEATURE_NAMES.map((f) => [f, over[f] ?? 0])) as FeatureVector["values"];
  const miss = Object.fromEntries(FEATURE_NAMES.map((f) => [f, missing.includes(f)])) as FeatureVector["missing"];
  return { values, missing: miss };
}

describe("metrics", () => {
  it("auc: perfect 1, reversed 0, constant 0.5", () => {
    expect(auc([0.1, 0.2, 0.8, 0.9], [0, 0, 1, 1])).toBe(1);
    expect(auc([0.9, 0.8, 0.2, 0.1], [0, 0, 1, 1])).toBe(0);
    expect(auc([0.5, 0.5, 0.5, 0.5], [0, 1, 0, 1])).toBe(0.5);
  });
  it("confusion and brier", () => {
    const c = confusion([true, true, false, false], [1, 0, 1, 0]);
    expect(c).toMatchObject({ tp: 1, fp: 1, tn: 1, fn: 1, precision: 0.5, recall: 0.5, flaggedShare: 0.5 });
    expect(brier([1, 0], [1, 0])).toBe(0);
  });
});

describe("baseline flags", () => {
  it("authority flag is null without data, false when revoked", () => {
    expect(authorityFlag(fv({}, ["mint_live", "freeze_live"]))).toBeNull();
    expect(authorityFlag(fv({ mint_live: 0, freeze_live: 0 }))).toBe(false);
    expect(authorityFlag(fv({ mint_live: 1 }))).toBe(true);
  });
  it("full checklist adds top-10 and creator share", () => {
    expect(fullFlag(fv({ top10_pct: 0.31 }))).toBe(true);
    expect(fullFlag(fv({ dev_holding_pct: 0.11 }))).toBe(true);
    expect(fullFlag(fv({ top10_pct: 0.2, dev_holding_pct: 0.05 }))).toBe(false);
  });
  it("gt flag uses 0.75 on the 0..1 scale", () => {
    expect(gtFlag(fv({ gt_score: 0.74 }))).toBe(true);
    expect(gtFlag(fv({}, ["gt_score"]))).toBeNull();
  });
});

describe("bucketCard", () => {
  it("matches hand-computed numbers on four rows", () => {
    // model: p = sigmoid(10 * chg_h1 standardized... ) -> use raw weight on chg_h1 with mean 0 std 1
    const n = FEATURE_NAMES.length;
    const w = new Array(2 * n).fill(0);
    w[FEATURE_NAMES.indexOf("chg_h1")] = -10;
    const model: LogisticModel = { features: [...FEATURE_NAMES], mean: new Array(n).fill(0), std: new Array(n).fill(1), weights: w, bias: 0 };
    const row = (chg: number, y: 0 | 1, mint: 0 | 1): EvalRow => ({ x: fv({ chg_h1: chg, mint_live: mint, gt_score: 0.5 }), y, reserveUsd: 10000, takenAt: "t", mint: "m", pool: "p" });
    const rows = [row(-1, 1, 0), row(-0.5, 1, 0), row(0.5, 0, 0), row(1, 0, 1)];
    const c = bucketCard(rows, model, 0.8, 0.5);
    expect(c.n).toBe(4);
    expect(c.baseRateDead).toBe(0.5);
    expect(c.ours.auc).toBe(1);
    expect(c.ours.likelyDead).toMatchObject({ tp: 2, fp: 0, recall: 1, precision: 1 });
    expect(c.ours.holdingUpAlive).toBe(1);
    expect(c.authorityChecklist).toMatchObject({ n: 4, tp: 0, fp: 1, recall: 0 });
    expect(c.alwaysTrap.recall).toBe(1);
    expect(c.alwaysTrap.precision).toBe(0.5);
  });
});
