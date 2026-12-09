import { describe, expect, it } from "vitest";
import { openDb } from "../src/db/db.ts";
import { createRecorder } from "../src/recorder/recorder.ts";
import { routeMessage, type NewTokenEvent } from "../src/cg/ws.ts";
import { CgBudgetExceeded, CgNotFound, type Cg } from "../src/cg/client.ts";
import infoDoc from "./fixtures/token_info_graduate.json" with { type: "json" };

const T0 = Date.parse("2026-12-09T00:00:00Z");
const receipt = { id: "r", endpoint: "e", url: "u", fetchedAt: "t", bodySha256: "h" };

function poolRes(addr: string, dex: string, price: string, reserve: string) {
  return {
    id: `solana_${addr}`,
    type: "pool" as const,
    attributes: {
      address: addr, name: "X / SOL", pool_created_at: new Date(T0).toISOString(), base_token_price_usd: price,
      fdv_usd: "50000", market_cap_usd: null, reserve_in_usd: reserve, price_change_percentage: { h1: "-10" },
      transactions: { h1: { buys: 10, sells: 20, buyers: 8, sellers: 15 } }, volume_usd: { h1: "3000" },
    },
    relationships: { dex: { data: { id: dex, type: "dex" } }, base_token: { data: { id: "solana_M1", type: "token" } } },
  };
}

function stub(opts: { dex?: string; price?: () => string; failMulti?: Error } = {}) {
  const calls: string[] = [];
  const cg = {
    publicMode: false,
    poolsMulti: async (pools: string[]) => {
      calls.push(`multi:${pools.length}`);
      if (opts.failMulti) throw opts.failMulti;
      return { data: { data: pools.map((p) => poolRes(p, opts.dex ?? "pumpswap", opts.price?.() ?? "1", "20000")) }, receipt };
    },
    tokenInfo: async () => {
      calls.push("info");
      return { data: infoDoc as never, receipt };
    },
    liquidityEvents: async () => {
      calls.push("lp");
      throw new CgNotFound("nf");
    },
  } as unknown as Cg;
  return { cg, calls };
}

const graduated = (pool: string): NewTokenEvent => ({ type: "launchpad_graduated", network: "solana", token: "M1", pool, at: T0 });

describe("recorder", () => {
  it("takes one 30m snapshot and the 1h..24h checkpoints at the right times", async () => {
    let t = T0;
    const db = openDb(":memory:");
    const { cg, calls } = stub();
    const rec = createRecorder({ cg, db, now: () => t });
    rec.onNewToken(graduated("P1"));

    t = T0 + 29 * 60e3;
    expect((await rec.tick()).snapshots).toBe(0);
    t = T0 + 30 * 60e3;
    expect((await rec.tick()).snapshots).toBe(1);
    expect(calls).toContain("info");
    expect((await rec.tick()).snapshots).toBe(0);

    for (const h of [1, 3, 6, 12, 24]) {
      t = T0 + 30 * 60e3 + h * 3600e3;
      expect((await rec.tick()).checkpoints).toBeGreaterThanOrEqual(1);
    }
    expect(db.trainingRows("30m")).toHaveLength(1);
    expect(db.trainingRows("30m")[0]!.checkpoints).toHaveLength(5);
  });

  it("reads checkpoints that fall due together in one /pools/multi batch", async () => {
    let t = T0;
    const db = openDb(":memory:");
    const { cg, calls } = stub();
    const rec = createRecorder({ cg, db, now: () => t });
    rec.onNewToken(graduated("P1"));
    t = T0 + 30 * 60e3;
    await rec.tick(); // 30m snapshot
    // Three hours on, the 30m snapshot's 1h and 3h checkpoints are both due, and the 2h snapshot is due too.
    t = T0 + 30 * 60e3 + 3 * 3600e3 + 60e3;
    calls.length = 0;
    expect((await rec.tick()).checkpoints).toBe(2);
    // one call for the 2h snapshot, one for both checkpoints (previously one per offset)
    expect(calls.filter((c) => c.startsWith("multi:"))).toEqual(["multi:1", "multi:1"]);
  });

  it("drops checkpoints more than 6 hours late rather than recording stale data", async () => {
    let t = T0;
    const db = openDb(":memory:");
    const rec = createRecorder({ cg: stub().cg, db, now: () => t });
    rec.onNewToken(graduated("P1"));
    t = T0 + 30 * 60e3;
    await rec.tick();
    t = T0 + 30 * 60e3 + 86400e3;
    expect((await rec.tick()).checkpoints).toBe(1); // only 24h is inside its grace window
  });

  it("ignores bonding-curve pools found at snapshot time", async () => {
    let t = T0;
    const db = openDb(":memory:");
    const { cg } = stub({ dex: "pump-fun" });
    const rec = createRecorder({ cg, db, now: () => t });
    rec.onNewToken(graduated("P1"));
    t = T0 + 30 * 60e3;
    const r = await rec.tick();
    expect(r.snapshots).toBe(0);
    expect(db.poolCount()).toBe(0);
  });

  it("ignores non-Solana and launchpad_new events", () => {
    const db = openDb(":memory:");
    const rec = createRecorder({ cg: stub().cg, db, now: () => T0 });
    rec.onNewToken({ ...graduated("P1"), network: "base" });
    rec.onNewToken({ ...graduated("P2"), type: "launchpad_new" });
    expect(db.poolCount()).toBe(0);
  });

  it("pauses for 10 minutes on budget exhaustion instead of throwing", async () => {
    let t = T0;
    const db = openDb(":memory:");
    const { cg } = stub({ failMulti: new CgBudgetExceeded("cap") });
    const rec = createRecorder({ cg, db, now: () => t });
    rec.onNewToken(graduated("P1"));
    t = T0 + 30 * 60e3;
    expect((await rec.tick()).paused).toBe(true);
    t += 5 * 60e3;
    expect((await rec.tick()).paused).toBe(true);
  });
});

describe("stream routing", () => {
  it("routes a G4 new-token payload", () => {
    const got: NewTokenEvent[] = [];
    routeMessage({ c: "G4", ty: "launchpad_graduated", n: "solana", ta: "M1", tsy: "X", pa: "P1", t: 1765238400 }, { onNewToken: (e) => got.push(e) });
    expect(got[0]).toMatchObject({ type: "launchpad_graduated", token: "M1", pool: "P1", at: 1765238400000 });
  });
});
