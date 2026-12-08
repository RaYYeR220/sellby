import { describe, expect, it } from "vitest";
import { parseInput } from "../src/resolve/parse.ts";
import { resolve } from "../src/resolve/resolve.ts";
import { CgNotFound, type Cg } from "../src/cg/client.ts";

const MINT = "EntVFCpvvVkYhRbnHcbeKLfoyivKJi9nG7ALLQCNNT8";
const POOL = "DPZVPMyfLsHhiseiZ1s8bhiPu6xz4nK4HYZ3oybwA9QG";

describe("parseInput", () => {
  it("reads a pump.fun coin link", () => {
    expect(parseInput(`https://pump.fun/coin/${MINT}`)).toEqual([{ kind: "mint", value: MINT, source: "pump.fun" }]);
  });
  it("reads a dexscreener link with tracking params", () => {
    expect(parseInput(`look https://dexscreener.com/solana/${POOL}?ref=abc&x=1`)[0]).toEqual({
      kind: "address",
      value: POOL,
      source: "dexscreener",
    });
  });
  it("reads geckoterminal pool and token links", () => {
    expect(parseInput(`https://www.geckoterminal.com/solana/pools/${POOL}`)[0]!.kind).toBe("pool");
    expect(parseInput(`https://www.geckoterminal.com/solana/tokens/${MINT}`)[0]!.kind).toBe("mint");
  });
  it("takes the non-quote side of a jup.ag swap link", () => {
    expect(parseInput(`https://jup.ag/swap/SOL-${MINT}`)[0]!.value).toBe(MINT);
    expect(parseInput(`https://jup.ag/swap/So11111111111111111111111111111111111111112-${MINT}`)[0]!.value).toBe(MINT);
  });
  it("reads solscan token links", () => {
    expect(parseInput(`https://solscan.io/token/${MINT}`)[0]).toEqual({ kind: "mint", value: MINT, source: "solscan" });
  });
  it("puts the address before the cashtag in a tweet", () => {
    const r = parseInput(`$WIF is sending 🚀 CA: ${MINT} don't fade`);
    expect(r.map((p) => p.kind)).toEqual(["address", "ticker"]);
    expect(r[1]!.value).toBe("WIF");
  });
  it("ignores EVM addresses, short words and quote mints", () => {
    expect(parseInput("0x6982508145454ce325ddbe47a25d4ec3d2311933")).toEqual([]);
    expect(parseInput("Pumpfun is wild")).toEqual([]);
    expect(parseInput("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")).toEqual([]);
  });
  it("dedupes the same address seen twice", () => {
    expect(parseInput(`${MINT} ${MINT}`)).toHaveLength(1);
  });
});

function stubCg(over: Partial<Cg>): Cg {
  const nf = async () => {
    throw new CgNotFound("nf", 404);
  };
  return {
    publicMode: false,
    pool: nf,
    poolsMulti: nf,
    tokenInfo: nf,
    tokenPools: nf,
    poolTrades: nf,
    liquidityEvents: nf,
    topHolders: nf,
    searchPools: nf,
    newPools: nf,
    walletBalances: nf,
    tokenPrices: nf,
    simplePrice: nf,
    creditsUsedToday: () => 0,
    ...over,
  } as Cg;
}

const receipt = { id: "r", endpoint: "e", url: "u", fetchedAt: "t", bodySha256: "h" };
const pool = (addr: string, base: string, reserve: string, created = "2026-12-08T00:00:00Z") => ({
  id: `solana_${addr}`,
  type: "pool" as const,
  attributes: { address: addr, reserve_in_usd: reserve, pool_created_at: created } as never,
  relationships: { base_token: { data: { id: `solana_${base}`, type: "token" } }, quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112", type: "token" } } },
});
const token = (mint: string, symbol: string) => ({ id: `solana_${mint}`, type: "token", attributes: { symbol, name: symbol } });

describe("resolve", () => {
  it("ranks same-ticker tokens by liquidity and marks clones", async () => {
    const cg = stubCg({
      searchPools: async () => ({
        data: {
          data: [pool("p1", "mA", "1000"), pool("p2", "mB", "250000"), pool("p3", "mC", "40")],
          included: [token("mA", "WIF"), token("mB", "WIF"), token("mC", "wif")],
        },
        receipt,
      }),
    });
    const r = await resolve(cg, "what about $wif", Date.parse("2026-12-09T00:00:00Z"));
    expect(r.status).toBe("choose");
    if (r.status !== "choose") return;
    expect(r.candidates.map((c) => c.mint)).toEqual(["mB", "mA", "mC"]);
    expect(r.candidates.map((c) => c.isLikelyClone)).toEqual([false, true, true]);
    expect(r.candidates[0]!.ageHours).toBe(24);
  });

  it("returns not_solana for an EVM address", async () => {
    const r = await resolve(stubCg({}), "0x6982508145454ce325ddbe47a25d4ec3d2311933");
    expect(r.status).toBe("not_solana");
  });

  it("returns not_indexed for a valid address CoinGecko doesn't know", async () => {
    const r = await resolve(stubCg({}), MINT);
    expect(r.status).toBe("not_indexed");
  });

  it("falls back from token to pool for a bare address", async () => {
    const cg = stubCg({
      pool: async () => ({ data: { data: pool(POOL, MINT, "80000"), included: [token(MINT, "Monkeypox")] }, receipt }),
    });
    const r = await resolve(cg, POOL);
    expect(r).toMatchObject({ status: "ok", mint: MINT, pool: POOL, symbol: "Monkeypox" });
  });
});
