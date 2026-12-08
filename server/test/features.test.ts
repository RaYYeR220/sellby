import { describe, expect, it } from "vitest";
import { extractFeatures, FEATURE_NAMES } from "../src/model/features.ts";
import { authorityChecklistFlag, fullChecklistFlag, gtScoreFlag } from "../src/model/baselines.ts";
import poolDoc from "./fixtures/pool_graduate.json" with { type: "json" };
import infoDoc from "./fixtures/token_info_graduate.json" with { type: "json" };
import type { PoolAttrs, TokenInfoAttrs } from "../src/cg/types.ts";

const pool = poolDoc.data.attributes as unknown as PoolAttrs;
const info = infoDoc.data.attributes as unknown as TokenInfoAttrs;

describe("extractFeatures", () => {
  it("reads a real PumpSwap graduate with revoked authorities", () => {
    const f = extractFeatures({ poolAttrs: pool, tokenInfo: info, ageSec: 1800, dex: "pumpswap" });
    expect(f.values.mint_live).toBe(0);
    expect(f.values.freeze_live).toBe(0);
    expect(f.missing.mint_live).toBe(false);
    expect(f.values.dex_pumpswap).toBe(1);
    expect(authorityChecklistFlag(info)).toBe(false);
  });

  it("flags null holder distribution as missing, not zero-valued truth", () => {
    const f = extractFeatures({ poolAttrs: pool, tokenInfo: info, ageSec: 1800, dex: "pumpswap" });
    expect(info.holders?.distribution_percentage).toBeNull();
    expect(f.missing.top10_pct).toBe(true);
    expect(f.values.top10_pct).toBe(0);
  });

  it("never produces NaN or Infinity, even for an empty pool and no token info", () => {
    const empty = {
      address: "x",
      name: "x",
      pool_created_at: "2026-12-08T00:00:00Z",
      base_token_price_usd: null,
      fdv_usd: null,
      market_cap_usd: null,
      reserve_in_usd: "0",
      price_change_percentage: {},
      transactions: { h1: { buys: 0, sells: 0, buyers: 0, sellers: 0 }, m5: { buys: 0, sells: 0, buyers: 0, sellers: 0 } },
      volume_usd: { h1: "0" },
    } as PoolAttrs;
    const f = extractFeatures({ poolAttrs: empty, tokenInfo: null, ageSec: 0, dex: "raydium" });
    for (const k of FEATURE_NAMES) expect(Number.isFinite(f.values[k])).toBe(true);
    expect(f.missing.mint_live).toBe(true);
    expect(f.values.dex_other).toBe(1);
  });

  it("scales and clamps price change", () => {
    const p = { ...pool, price_change_percentage: { h1: "-99.9", m5: "5000" } } as PoolAttrs;
    const f = extractFeatures({ poolAttrs: p, ageSec: 1800, dex: "pumpswap" });
    expect(f.values.chg_h1).toBeCloseTo(-0.999, 5);
    expect(f.values.chg_m5).toBe(10);
  });
});

describe("baselines", () => {
  it("full checklist flags a top-10 share above 30 %", () => {
    const t = { ...info, holders: { count: 84, distribution_percentage: { top_10: "82.9" } } } as TokenInfoAttrs;
    expect(authorityChecklistFlag(t)).toBe(false);
    expect(fullChecklistFlag(t)).toBe(true);
  });
  it("treats a live authority as a fail", () => {
    expect(authorityChecklistFlag({ ...info, mint_authority: "7xKX…addr" })).toBe(true);
  });
  it("GT flag uses the 75 line and returns null without a score", () => {
    expect(gtScoreFlag({ ...info, gt_score: 74.9 })).toBe(true);
    expect(gtScoreFlag({ ...info, gt_score: 75 })).toBe(false);
    expect(gtScoreFlag({ ...info, gt_score: null })).toBeNull();
    expect(authorityChecklistFlag(undefined)).toBeNull();
  });
});
