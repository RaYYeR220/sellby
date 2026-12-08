import { describe, expect, it } from "vitest";
import { openDb } from "../src/db/db.ts";
import { commitClosedHours, hourLeaf, hourLeaves } from "../src/eval/commit.ts";
import { merkleRoot } from "../src/chain/merkle.ts";

const H = Date.parse("2026-12-11T05:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

function seed() {
  const db = openDb(":memory:");
  const add = (pool: string, at: number, reserve: number, p: number) => {
    db.upsertPool({ pool, mint: `m${pool}`, dex: "pumpswap", created_at: iso(at - 1800e3) }, at);
    const id = db.insertSnapshot({ pool, mint: `m${pool}`, age_bucket: "30m", taken_at: iso(at), price_usd: 1, reserve_usd: reserve, features_json: "{}" });
    db.insertPrediction({ snapshot_id: id, model_hash: "h", p, label: p >= 0.8 ? "likely_dead" : "holding_up", features_sha256: "f", at: iso(at) });
  };
  add("A", H + 60e3, 9000, 0.9);
  add("B", H + 120e3, 3000, 0.2); // below the $5k universe
  add("C", H + 3500e3, 12000, 0.4);
  add("D", H + 3600e3, 12000, 0.5); // next hour
  return db;
}

describe("hourly commitments", () => {
  it("collects only eval-universe snapshots of that hour", () => {
    const { rows } = hourLeaves(seed(), H);
    expect(rows.map((r) => r.pool)).toEqual(["A", "C"]);
  });

  it("posts one memo per closed hour, once, with the right root", async () => {
    const db = seed();
    const posted: string[] = [];
    const post = async (m: string) => (posted.push(m), `sig${posted.length}`);
    const window = { from: iso(H), to: iso(H + 2 * 3600e3) };
    expect(await commitClosedHours({ db, window, now: H + 3600e3 + 60e3, post })).toBe(0); // not closed yet (2 min grace)
    expect(await commitClosedHours({ db, window, now: H + 3600e3 + 180e3, post })).toBe(1);
    const leaves = hourLeaves(db, H).leaves;
    expect(posted[0]).toBe(`sellby:v1:hour:2026-12-11T05:n:2:root:${merkleRoot(leaves)}`);
    expect(await commitClosedHours({ db, window, now: H + 3600e3 + 600e3, post })).toBe(0);
    expect(hourLeaf({ pool: "A", mint: "mA", takenAt: "t", featuresSha256: "f", p: 0.9, label: "likely_dead" })).toMatch(/^[0-9a-f]{64}$/);
  });

  it("does not record a commitment when posting fails", async () => {
    const db = seed();
    const window = { from: iso(H), to: iso(H + 3600e3) };
    await expect(commitClosedHours({ db, window, now: H + 2 * 3600e3, post: async () => { throw new Error("no SOL"); } })).rejects.toThrow("no SOL");
    expect(db.commitments()).toHaveLength(0);
  });
});
