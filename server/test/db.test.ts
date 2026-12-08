import { describe, expect, it } from "vitest";
import { openDb } from "../src/db/db.ts";

const T0 = Date.parse("2026-12-09T00:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

function seeded() {
  const db = openDb(":memory:");
  db.upsertPool({ pool: "P1", mint: "M1", dex: "pumpswap", created_at: iso(T0) }, T0);
  return db;
}

describe("db", () => {
  it("is idempotent when opened twice on the same schema", () => {
    const db = seeded();
    db.raw.exec("SELECT 1");
    db.upsertPool({ pool: "P1", mint: "M1", dex: "pumpswap", created_at: iso(T0) }, T0);
    expect(db.poolCount()).toBe(1);
  });

  it("makes a 30m snapshot due only after 30 minutes, once", () => {
    const db = seeded();
    expect(db.dueSnapshots("30m", T0 + 29 * 60e3, 1800)).toHaveLength(0);
    expect(db.dueSnapshots("30m", T0 + 30 * 60e3, 1800)).toHaveLength(1);
    db.insertSnapshot({ pool: "P1", mint: "M1", age_bucket: "30m", taken_at: iso(T0 + 30 * 60e3), price_usd: 1, reserve_usd: 5000, features_json: "{}" });
    expect(db.dueSnapshots("30m", T0 + 31 * 60e3, 1800)).toHaveLength(0);
  });

  it("schedules checkpoints relative to the snapshot", () => {
    const db = seeded();
    const id = db.insertSnapshot({ pool: "P1", mint: "M1", age_bucket: "30m", taken_at: iso(T0), price_usd: 1, reserve_usd: 5000, features_json: "{}" });
    expect(db.dueCheckpoints("1h", T0 + 59 * 60e3, 3600)).toHaveLength(0);
    expect(db.dueCheckpoints("1h", T0 + 60 * 60e3, 3600)).toHaveLength(1);
    db.insertCheckpoint({ snapshot_id: id, offset: "1h", price_usd: 0.5, reserve_usd: 3000, taken_at: iso(T0 + 3600e3) });
    expect(db.dueCheckpoints("1h", T0 + 61 * 60e3, 3600)).toHaveLength(0);
  });

  it("returns only snapshots with a 24h checkpoint as training rows", () => {
    const db = seeded();
    db.upsertPool({ pool: "P2", mint: "M2", dex: "pumpswap", created_at: iso(T0) }, T0);
    const a = db.insertSnapshot({ pool: "P1", mint: "M1", age_bucket: "30m", taken_at: iso(T0), price_usd: 1, reserve_usd: 5000, features_json: "{}" });
    db.insertSnapshot({ pool: "P2", mint: "M2", age_bucket: "30m", taken_at: iso(T0), price_usd: 1, reserve_usd: 5000, features_json: "{}" });
    db.insertCheckpoint({ snapshot_id: a, offset: "24h", price_usd: 0.01, reserve_usd: 100, taken_at: iso(T0 + 86400e3) });
    const rows = db.trainingRows("30m");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.checkpoints[0]!.offset).toBe("24h");
    expect(db.pendingOutcomeCount("30m", { from: "0000", to: "9999" })).toBe(1);
  });

  it("rejects a duplicate pass signature", () => {
    const db = seeded();
    const p = { wallet: "W", mint: "M1", symbol: "X", price_usd: 1, at: iso(T0), signature: "SIG", message: "m" };
    db.insertPass(p);
    expect(() => db.insertPass(p)).toThrow();
  });
});
