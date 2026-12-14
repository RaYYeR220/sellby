import { describe, expect, it } from "vitest";
import { buildVerdict, sellUsdAt5pct, type ModelContext, type VerdictInput } from "../src/verdict/verdict.ts";
import { fmtUsd, T } from "../src/verdict/sentences.ts";
import { artifactHash, type ModelArtifact } from "../src/model/artifact.ts";
import { FEATURE_NAMES } from "../src/model/features.ts";
import type { LogisticModel } from "../src/model/logistic.ts";
import poolDoc from "./fixtures/pool_graduate.json" with { type: "json" };
import infoDoc from "./fixtures/token_info_graduate.json" with { type: "json" };
import type { PoolAttrs, TokenInfoAttrs } from "../src/cg/types.ts";

const r = (id: string) => ({ id, endpoint: "/e", url: "https://x", fetchedAt: "2026-12-09T00:00:00Z", bodySha256: "0".repeat(64) });
const poolAttrs = poolDoc.data.attributes as unknown as PoolAttrs;
const info = infoDoc.data.attributes as unknown as TokenInfoAttrs;

function input(over: Partial<VerdictInput> = {}): VerdictInput {
  return {
    mint: "M", pool: "P", symbol: "MPX", name: "Monkeypox", dex: "pumpswap", ageSec: 1800,
    poolAttrs, tokenInfo: info, receipts: { pool: r("rp"), info: r("ri") }, nowIso: "2026-12-09T00:00:00Z",
    ...over,
  };
}

/** A model whose logit is driven by the bias alone, so p is known exactly. */
function constantModel(p: number): ModelArtifact {
  const n = FEATURE_NAMES.length;
  const m: LogisticModel = {
    features: [...FEATURE_NAMES], mean: new Array(n).fill(0), std: new Array(n).fill(1),
    weights: new Array(2 * n).fill(0), bias: Math.log(p / (1 - p)),
  };
  const base = {
    version: "v1" as const, trainedAt: "t", trainWindow: { from: "a", to: "b" }, thresholds: { likelyDead: 0.8, coinFlip: 0.5 },
    ageBuckets: { "30m": { ...m, n: 100, baseRateDead: 0.7, holdoutAuc: 0.8 } },
  };
  return { ...base, sha256: artifactHash(base) };
}

const ctx = (p: number): ModelContext => ({
  artifact: constantModel(p),
  neighbors: () => [
    { z: new Array(FEATURE_NAMES.length).fill(0), deadAt: "1h", takenAt: "a" },
    { z: new Array(FEATURE_NAMES.length).fill(0), deadAt: "3h", takenAt: "b" },
    { z: new Array(FEATURE_NAMES.length).fill(0), deadAt: null, takenAt: "c" },
  ],
});

describe("sentences", () => {
  it("formats liquidity", () => {
    expect(T.liquidityLow(4321.5)).toBe("Only $4.3k of liquidity backs this token.");
    expect(fmtUsd(0.5)).toBe("$0.50");
    expect(fmtUsd(2_500_000)).toBe("$2.5M");
  });
});

describe("buildVerdict", () => {
  it("labels by the frozen thresholds", () => {
    expect(buildVerdict(input(), ctx(0.86)).label).toBe("likely_dead");
    expect(buildVerdict(input(), ctx(0.6)).label).toBe("coin_flip");
    expect(buildVerdict(input(), ctx(0.2)).label).toBe("holding_up");
  });

  it("calls a pool with under $1,000 left Likely dead, whatever the model says (it is dead by Sellby's own rule)", () => {
    const drained = { ...poolAttrs, reserve_in_usd: "12.5" } as PoolAttrs;
    const v = buildVerdict(input({ poolAttrs: drained }), ctx(0.2));
    expect(v.label).toBe("likely_dead");
    expect(v.headline).toBe("Only $13 is left in its pool. Under $1,000 is how Sellby counts a token as dead.");
    // a healthy pool still follows the model
    expect(buildVerdict(input(), ctx(0.2)).label).toBe("holding_up");
  });

  it("builds the sell-by headline from neighbours", () => {
    const v = buildVerdict(input(), ctx(0.86));
    expect(v.sellBy).toEqual({ medianLife: "3h", alive24: 1, n: 3 });
    expect(v.headline).toBe("Half of the 3 tokens most like this were gone within 3 hours.");
    expect(v.survivalDots).toEqual([3600, 10800, null]);
  });

  it("calls a token outside the model 'established' without a probability", () => {
    const v = buildVerdict(input({ ageSec: 9 * 86400 }), ctx(0.9));
    expect(v.label).toBe("established");
    expect(v.p).toBeNull();
  });

  it("treats a CoinGecko-listed token as established but not a huge young pool", () => {
    expect(buildVerdict(input({ tokenInfo: { ...info, coingecko_coin_id: "bonk" } }), ctx(0.9)).label).toBe("established");
    const fake = { ...poolAttrs, reserve_in_usd: "42440569" };
    expect(buildVerdict(input({ poolAttrs: fake, ageSec: 4 * 3600 }), ctx(0.9)).label).toBe("likely_dead");
  });

  it("is 'unrated' with no model, and never prints null or NaN", () => {
    const v = buildVerdict(input(), { artifact: null, neighbors: () => [] });
    expect(v.label).toBe("unrated");
    const text = JSON.stringify(v.reasons) + v.headline + v.exit.sentence;
    expect(text).not.toMatch(/null|NaN|undefined/);
  });

  it("omits the top-10 reason when holder data is missing", () => {
    const v = buildVerdict(input(), ctx(0.86));
    expect(info.holders?.distribution_percentage).toBeNull();
    expect(v.reasons.find((x) => x.id === "top10")).toBeUndefined();
  });

  it("says the checklist passes when a likely-dead token has revoked authorities", () => {
    const v = buildVerdict(input(), ctx(0.86));
    expect(v.reasons[0]!.id).toBe("checklist");
    expect(v.checklist.authorityFlagged).toBe(false);
  });

  it("points every reason at a receipt it carries, with attribution", () => {
    const v = buildVerdict(input(), ctx(0.86));
    const ids = new Set(v.receipts.map((x) => x.id));
    for (const reason of v.reasons) expect(ids.has(reason.receiptId)).toBe(true);
    expect(v.attribution).toBe("Data by CoinGecko API");
    expect(v.reasons.length).toBeLessThanOrEqual(6);
  });

  it("does not take a huge pool on a young token with a handful of traders at face value", () => {
    const fake = { ...poolAttrs, reserve_in_usd: "65800000", transactions: { ...poolAttrs.transactions, h1: { buys: 3, sells: 2, buyers: 2, sellers: 2, unique_traders: 4 } } } as PoolAttrs;
    const v = buildVerdict(input({ poolAttrs: fake, ageSec: 51 * 60 }), ctx(0.5));
    const liq = v.reasons.find((x) => x.id === "liquidity");
    expect(liq?.sentence).toBe("CoinGecko shows $65.8M in its pool, but only 4 wallets traded it in the last hour. A new pool's value can be set by whoever made it.");
    expect(liq?.tone).toBe("bad");
    // an old pool with the same numbers keeps the plain sentence
    const old = buildVerdict(input({ poolAttrs: fake, ageSec: 30 * 86400 }), ctx(0.5));
    expect(old.reasons.find((x) => x.id === "liquidity")?.sentence ?? T.liquidity(65_800_000)).toBe(T.liquidity(65_800_000));
  });

  it("estimates exit capacity for a constant-product pool", () => {
    expect(sellUsdAt5pct(100_000)).toBeCloseTo(1299.4, 0);
  });
});
