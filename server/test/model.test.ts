import { describe, expect, it } from "vitest";
import { FEATURE_NAMES, type FeatureVector } from "../src/model/features.ts";
import { contributions, predict, trainLogistic } from "../src/model/logistic.ts";
import { neighborsSurvival, survivalDots } from "../src/model/neighbors.ts";
import { artifactHash, bucketForAge } from "../src/model/artifact.ts";
import { outcomeOf } from "../src/model/outcome.ts";
import { auc } from "../src/eval/metrics.ts";

function fv(over: Partial<Record<(typeof FEATURE_NAMES)[number], number>>): FeatureVector {
  const values = Object.fromEntries(FEATURE_NAMES.map((f) => [f, over[f] ?? 0])) as FeatureVector["values"];
  const missing = Object.fromEntries(FEATURE_NAMES.map((f) => [f, false])) as FeatureVector["missing"];
  return { values, missing };
}

describe("logistic", () => {
  it("separates a separable synthetic set (dead when reserve is small)", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const rows = Array.from({ length: 400 }, () => {
      const reserve = 500 + rnd() * 20000;
      return { x: fv({ log_reserve: Math.log1p(reserve), chg_h1: rnd() - 0.5 }), y: (reserve < 2000 ? 1 : 0) as 0 | 1 };
    });
    const m = trainLogistic(rows, { iters: 800, lr: 0.5 });
    const p = rows.map((r) => predict(m, r.x));
    expect(auc(p, rows.map((r) => r.y))).toBeGreaterThan(0.95);
    for (const v of p) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(1);
    const c = contributions(m, rows[0]!.x);
    expect(Object.keys(c)).toHaveLength(FEATURE_NAMES.length);
  });
});

describe("neighbors", () => {
  it("uses every row when k exceeds the pool and finds the median life", () => {
    const rows = [
      { z: [0], deadAt: "1h" as const, takenAt: "a" },
      { z: [0.1], deadAt: "3h" as const, takenAt: "b" },
      { z: [0.2], deadAt: null, takenAt: "c" },
      { z: [5], deadAt: null, takenAt: "d" },
    ];
    const s = neighborsSurvival(rows, [0], 100);
    expect(s.n).toBe(4);
    expect(s.medianLife).toBe("3h");
    expect(s.alive24).toBe(2);
    const s2 = neighborsSurvival(rows, [0], 3);
    expect(s2.deadAt).toEqual(["1h", "3h", null]);
    expect(survivalDots(s2)).toEqual([3600, 10800, null]);
  });
  it("reports >24h when fewer than half die", () => {
    const rows = [
      { z: [0], deadAt: "1h" as const, takenAt: "a" },
      { z: [0], deadAt: null, takenAt: "b" },
      { z: [0], deadAt: null, takenAt: "c" },
    ];
    expect(neighborsSurvival(rows, [0]).medianLife).toBe(">24h");
  });
});

describe("outcome", () => {
  const cp = (offset: "1h" | "3h" | "6h" | "12h" | "24h", price: number, reserve: number) => ({
    snapshot_id: 1, offset, price_usd: price, reserve_usd: reserve, taken_at: "t",
  });
  it("labels dead at 24h and records the first dead checkpoint", () => {
    const o = outcomeOf(1, [cp("1h", 0.8, 9000), cp("3h", 0.05, 4000), cp("24h", 0.02, 3000)]);
    expect(o).toEqual({ dead24: 1, deadAt: "3h" });
  });
  it("treats a drained pool as dead even if price holds", () => {
    expect(outcomeOf(1, [cp("24h", 1, 500)])).toEqual({ dead24: 1, deadAt: "24h" });
  });
  it("is alive when the 24h checkpoint is healthy, and unknown without it", () => {
    expect(outcomeOf(1, [cp("3h", 0.05, 900), cp("24h", 0.5, 8000)])).toEqual({ dead24: 0, deadAt: null });
    expect(outcomeOf(1, [cp("3h", 0.05, 900)]).dead24).toBeNull();
  });
});

describe("artifact", () => {
  it("hashes independent of key order", () => {
    const a = { version: "v1" as const, trainedAt: "t", trainWindow: { from: "a", to: "b" }, thresholds: { likelyDead: 0.8, coinFlip: 0.5 }, ageBuckets: {} };
    const b = { ageBuckets: {}, thresholds: { coinFlip: 0.5, likelyDead: 0.8 }, trainWindow: { to: "b", from: "a" }, trainedAt: "t", version: "v1" as const };
    expect(artifactHash(a)).toBe(artifactHash(b));
  });
  it("maps ages to the closest bucket", () => {
    expect(bucketForAge(40 * 60, ["30m", "2h", "6h", "24h"])).toBe("30m");
    expect(bucketForAge(3 * 3600, ["30m", "2h", "6h", "24h"])).toBe("2h");
    expect(bucketForAge(5 * 86400, ["30m", "2h", "6h", "24h"])).toBe("24h");
    expect(bucketForAge(5 * 86400, [])).toBeNull();
  });
});
