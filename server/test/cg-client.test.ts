import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";
import {
  createCg,
  CgBudgetExceeded,
  CgNotFound,
  CgRateLimited,
  CgUnavailable,
} from "../src/cg/client.ts";
import poolFixture from "./fixtures/pool_graduate.json" with { type: "json" };

type Call = { url: string; headers: Record<string, string> };

function fakeFetch(responses: Array<{ status: number; body: unknown }>, calls: Call[]) {
  let i = 0;
  return (async (url: string | URL, init?: RequestInit) => {
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    calls.push({ url: String(url), headers });
    const r = responses[Math.min(i++, responses.length - 1)]!;
    return new Response(JSON.stringify(r.body), { status: r.status });
  }) as typeof fetch;
}

const noSleep = async () => {};

describe("cg client", () => {
  it("sends the pro key as a header and keeps it out of the receipt", async () => {
    const calls: Call[] = [];
    const cg = createCg(loadConfig({ CG_API_KEY: "secret-key" }), {
      fetch: fakeFetch([{ status: 200, body: poolFixture }], calls),
      sleep: noSleep,
    });
    const r = await cg.pool("DPZVPMyfLsHhiseiZ1s8bhiPu6xz4nK4HYZ3oybwA9QG");
    expect(calls[0]!.headers["x-cg-pro-api-key"]).toBe("secret-key");
    expect(calls[0]!.url).toContain("/onchain/networks/solana/pools/");
    expect(r.receipt.url).not.toContain("secret-key");
    expect(r.receipt.endpoint).toBe("/onchain/networks/solana/pools/{pool}");
    expect(r.receipt.bodySha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r.data.data.attributes.address).toBe("DPZVPMyfLsHhiseiZ1s8bhiPu6xz4nK4HYZ3oybwA9QG");
  });

  it("uses the public onchain path without a key", async () => {
    const calls: Call[] = [];
    const cg = createCg(loadConfig({}), {
      fetch: fakeFetch([{ status: 200, body: poolFixture }], calls),
      sleep: noSleep,
    });
    await cg.pool("abc");
    expect(calls[0]!.url).toBe(
      "https://api.geckoterminal.com/api/v2/networks/solana/pools/abc?include=base_token,quote_token,dex",
    );
  });

  it("retries 429 with backoff 1s, 2s, 4s then throws CgRateLimited", async () => {
    const calls: Call[] = [];
    const sleeps: number[] = [];
    const cg = createCg(loadConfig({ CG_API_KEY: "k" }), {
      fetch: fakeFetch([{ status: 429, body: {} }], calls),
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    await expect(cg.pool("abc")).rejects.toBeInstanceOf(CgRateLimited);
    expect(sleeps.filter((s) => s >= 1000)).toEqual([1000, 2000, 4000]);
    expect(calls.length).toBe(4);
  });

  it("enforces the daily credit cap", async () => {
    const calls: Call[] = [];
    const cg = createCg(loadConfig({ CG_API_KEY: "k", CG_DAILY_CREDIT_CAP: "2" }), {
      fetch: fakeFetch([{ status: 200, body: poolFixture }], calls),
      sleep: noSleep,
    });
    await cg.pool("a");
    await cg.pool("b");
    expect(cg.creditsUsedToday()).toBe(2);
    await expect(cg.pool("c")).rejects.toBeInstanceOf(CgBudgetExceeded);
    expect(calls.length).toBe(2);
  });

  it("rejects more than 30 addresses in poolsMulti", async () => {
    const cg = createCg(loadConfig({ CG_API_KEY: "k" }), { fetch: fakeFetch([], []), sleep: noSleep });
    const addrs = Array.from({ length: 31 }, (_, i) => `p${i}`);
    await expect(cg.poolsMulti(addrs)).rejects.toThrow(/30/);
  });

  it("maps 404 to CgNotFound", async () => {
    const cg = createCg(loadConfig({ CG_API_KEY: "k" }), {
      fetch: fakeFetch([{ status: 404, body: {} }], []),
      sleep: noSleep,
    });
    await expect(cg.tokenInfo("x")).rejects.toBeInstanceOf(CgNotFound);
  });

  it("refuses Analyst-only endpoints in public mode", async () => {
    const cg = createCg(loadConfig({}), { fetch: fakeFetch([], []), sleep: noSleep });
    await expect(cg.liquidityEvents("p")).rejects.toBeInstanceOf(CgUnavailable);
    await expect(cg.topHolders("m")).rejects.toBeInstanceOf(CgUnavailable);
    await expect(cg.walletBalances("w")).rejects.toBeInstanceOf(CgUnavailable);
  });

  it("spaces public-mode calls at least 6.5 s apart", async () => {
    let t = 0;
    const sleeps: number[] = [];
    const cg = createCg(loadConfig({}), {
      fetch: fakeFetch([{ status: 200, body: poolFixture }], []),
      now: () => t,
      sleep: async (ms) => {
        sleeps.push(ms);
        t += ms;
      },
    });
    await cg.pool("a");
    t += 1000;
    await cg.pool("b");
    expect(sleeps).toContain(5500);
  });
});
