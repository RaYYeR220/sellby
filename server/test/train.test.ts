import { describe, expect, it } from "vitest";
import { openDb } from "../src/db/db.ts";
import { FEATURE_NAMES, type FeatureVector } from "../src/model/features.ts";
import { trainArtifact } from "../src/model/train.ts";

function fv(reserve: number, chg: number): FeatureVector {
  const values = Object.fromEntries(FEATURE_NAMES.map((f) => [f, 0])) as FeatureVector["values"];
  const missing = Object.fromEntries(FEATURE_NAMES.map((f) => [f, false])) as FeatureVector["missing"];
  values.log_reserve = Math.log1p(reserve);
  values.chg_h1 = chg;
  return { values, missing };
}

/** 200 dust pools (all dead) and 100 pools with $5k+ (dead when the hour's price change is negative). */
function seeded() {
  const db = openDb(":memory:");
  const t0 = Date.parse("2026-12-08T12:00:00Z");
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 300; i++) {
    const dust = i % 3 !== 0;
    const reserve = dust ? 300 + rnd() * 2000 : 6000 + rnd() * 50000;
    const chg = rnd() - 0.5;
    const dead = dust || chg < 0;
    const taken = t0 + i * 60e3;
    const pool = `P${i}`;
    db.upsertPool({ pool, mint: `M${i}`, dex: "pumpswap", created_at: new Date(taken - 1800e3).toISOString() }, taken);
    const id = db.insertSnapshot({ pool, mint: `M${i}`, age_bucket: "30m", taken_at: new Date(taken).toISOString(), price_usd: 1, reserve_usd: reserve, features_json: JSON.stringify(fv(reserve, chg)) });
    db.insertCheckpoint({ snapshot_id: id, offset: "24h", price_usd: dead ? 0.01 : 1, reserve_usd: dead ? 100 : reserve, taken_at: new Date(taken + 86400e3).toISOString() });
  }
  return db;
}

describe("trainArtifact", () => {
  it("trains on every pool by default", () => {
    const { artifact, reports } = trainArtifact(seeded(), { from: "2026-12-01T00:00:00Z", to: "2026-12-20T00:00:00Z" }, "2026-12-10T00:00:00Z");
    expect(reports.find((r) => r.bucket === "30m")!.n).toBe(300);
    expect(artifact.trainMinReserveUsd).toBeUndefined();
  });

  it("trains only on pools at or above minReserveUsd and records the cut in the artifact", () => {
    const { artifact, reports } = trainArtifact(seeded(), { from: "2026-12-01T00:00:00Z", to: "2026-12-20T00:00:00Z" }, "2026-12-10T00:00:00Z", { minReserveUsd: 5000 });
    const r = reports.find((x) => x.bucket === "30m")!;
    expect(r.n).toBe(100);
    expect(r.baseRateDead).toBeGreaterThan(0.3);
    expect(r.baseRateDead).toBeLessThan(0.7);
    expect(artifact.trainMinReserveUsd).toBe(5000);
    expect(artifact.ageBuckets["30m"]!.n).toBe(100);
  });
});
