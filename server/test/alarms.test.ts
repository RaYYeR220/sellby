import { describe, expect, it } from "vitest";
import { newMintState, step } from "../src/watch/alarms.ts";
import { createWatcher } from "../src/watch/watcher.ts";
import { openDb } from "../src/db/db.ts";
import type { Cg } from "../src/cg/client.ts";
import type { Push, PushMessage } from "../src/push/fcm.ts";

const T = 1_765_000_000_000;

describe("alarm rules", () => {
  it("price_crash fires at a 30% drop within 5 minutes, not at 29%", () => {
    const a = newMintState("M", "MPX");
    step(a, { kind: "price", t: T, priceUsd: 1 });
    expect(step(a, { kind: "price", t: T + 60e3, priceUsd: 0.71 })).toHaveLength(0);
    const fired = step(a, { kind: "price", t: T + 120e3, priceUsd: 0.7 });
    expect(fired.map((x) => x.kind)).toEqual(["price_crash"]);
    expect(fired[0]!.body).toBe("MPX fell 30% in 5 minutes.");
  });

  it("forgets prices older than 5 minutes", () => {
    const a = newMintState("M", "MPX");
    step(a, { kind: "price", t: T, priceUsd: 1 });
    expect(step(a, { kind: "price", t: T + 6 * 60e3, priceUsd: 0.5 })).toHaveLength(0);
  });

  it("cooldown suppresses a second price_crash within 30 minutes", () => {
    const a = newMintState("M", "MPX");
    step(a, { kind: "price", t: T, priceUsd: 1 });
    expect(step(a, { kind: "price", t: T + 1e3, priceUsd: 0.5 })).toHaveLength(1);
    step(a, { kind: "price", t: T + 2e3, priceUsd: 1 });
    expect(step(a, { kind: "price", t: T + 3e3, priceUsd: 0.4 })).toHaveLength(0);
    step(a, { kind: "price", t: T + 31 * 60e3, priceUsd: 1 });
    expect(step(a, { kind: "price", t: T + 32 * 60e3, priceUsd: 0.4 })).toHaveLength(1);
  });

  it("liquidity_drain fires when reserve falls to 60% of the 1h peak, not 61%", () => {
    const a = newMintState("M", "MPX");
    step(a, { kind: "price", t: T, priceUsd: 1, reserveUsd: 100_000 });
    expect(step(a, { kind: "price", t: T + 1e3, priceUsd: 1, reserveUsd: 61_000 })).toHaveLength(0);
    expect(step(a, { kind: "price", t: T + 2e3, priceUsd: 1, reserveUsd: 60_000 }).map((x) => x.kind)).toEqual(["liquidity_drain"]);
  });

  it("lp_pulled fires at 20% of the pool, not 19%", () => {
    const a = newMintState("M", "MPX");
    expect(step(a, { kind: "lp", t: T, removedUsd: 19_000, reserveUsd: 100_000 })).toHaveLength(0);
    expect(step(a, { kind: "lp", t: T + 1, removedUsd: 20_000, reserveUsd: 100_000 })).toHaveLength(1);
  });

  it("sell_wall needs 3x buying and 10% of the reserve", () => {
    const a = newMintState("M", "MPX");
    step(a, { kind: "price", t: T, priceUsd: 1, reserveUsd: 100_000 });
    expect(step(a, { kind: "stats", t: T + 1, m5: { bvo: 4_000, svo: 11_000 } })).toHaveLength(0); // 2.75x
    expect(step(a, { kind: "stats", t: T + 2, m5: { bvo: 3_000, svo: 9_000 } })).toHaveLength(0); // 9% of reserve
    expect(step(a, { kind: "stats", t: T + 3, m5: { bvo: 3_000, svo: 10_000 } }).map((x) => x.kind)).toEqual(["sell_wall"]);
  });

  it("dev_sold fires on the creator's sell, never on a buy", () => {
    const a = newMintState("M", "MPX", "DEV");
    expect(step(a, { kind: "trade", t: T, from: "DEV", side: "buy", volumeUsd: 5000 })).toHaveLength(0);
    expect(step(a, { kind: "trade", t: T + 1, from: "OTHER", side: "sell", volumeUsd: 5000 })).toHaveLength(0);
    expect(step(a, { kind: "trade", t: T + 2, from: "DEV", side: "sell", volumeUsd: 5000 })[0]!.body).toBe("MPX's creator just sold $5.0k.");
  });
});

describe("watcher", () => {
  it("pushes an alarm to every device of every wallet watching the mint", async () => {
    const db = openDb(":memory:");
    db.setWatch("W1", "M", T);
    db.setWatch("W2", "M", T);
    db.upsertDevice("tok1", "W1", T);
    db.upsertDevice("tok2", "W2", T);
    const sent: Array<{ tokens: string[]; msg: PushMessage }> = [];
    const push: Push = { enabled: true, send: async (tokens, msg) => (sent.push({ tokens, msg }), { sent: tokens.length, invalid: [] }) };
    const w = createWatcher({ cg: { publicMode: true } as Cg, db, push, now: () => T });
    w.add({ mint: "M", pool: "P", symbol: "MPX", dex: "pumpswap" });
    await w.onTokenPrice({ token: "M", priceUsd: 1, at: T });
    await w.onTokenPrice({ token: "M", priceUsd: 0.5, at: T + 1000 });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.tokens.sort()).toEqual(["tok1", "tok2"]);
    expect(sent[0]!.msg.data.deeplink).toBe("sellby://exit/M");
    expect(db.recentAlarms()).toHaveLength(1);
  });
});
