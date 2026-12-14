import type { Receipt } from "../cg/client.ts";
import type { Label, Reason, Tone, Verdict } from "../contract.ts";
import { num, type PoolAttrs, type TokenInfoAttrs } from "../cg/types.ts";
import type { AgeBucket } from "../db/db.ts";
import { bucketForAge, type ModelArtifact } from "../model/artifact.ts";
import { authorityChecklistFlag, fullChecklistFlag } from "../model/baselines.ts";
import { authorityLive, extractFeatures, top10Pct, type FeatureName, type FeatureVector } from "../model/features.ts";
import { contributions, predict, standardize } from "../model/logistic.ts";
import { neighborsSurvival, survivalDots, type NeighborRow, type Survival } from "../model/neighbors.ts";
import { DEATH_RESERVE_USD } from "../model/outcome.ts";
import { T } from "./sentences.ts";

export type { Label, Reason, Tone, Verdict } from "../contract.ts";

export interface VerdictInput {
  mint: string;
  pool: string;
  symbol: string;
  name: string;
  imageUrl?: string | null;
  dex: string;
  ageSec: number;
  poolAttrs: PoolAttrs;
  tokenInfo?: TokenInfoAttrs | null;
  lpRemovedUsd1h?: number | null;
  receipts: { pool: Receipt; info?: Receipt; lp?: Receipt };
  nowIso: string;
}

export interface ModelContext {
  artifact: ModelArtifact | null;
  neighbors: (bucket: AgeBucket) => NeighborRow[];
}

export const ATTRIBUTION = "Data by CoinGecko API";
const ESTABLISHED_AGE_SEC = 7 * 86400;
const UNBACKED_RESERVE_USD = 250_000;
const UNBACKED_MAX_TRADERS = 25;

/** USD of base token sellable before a constant-product pool's price falls 5 % (half the reserve is the quote side). */
export function sellUsdAt5pct(reserveUsd: number): number {
  return (reserveUsd / 2) * (1 / Math.sqrt(0.95) - 1);
}

interface Candidate extends Reason {
  feature: FeatureName;
  priority: number;
}

function candidates(inp: VerdictInput, label: Label): Candidate[] {
  const p = inp.poolAttrs;
  const t = inp.tokenInfo ?? undefined;
  const out: Candidate[] = [];
  const poolR = inp.receipts.pool.id;
  const reserve = num(p.reserve_in_usd);
  const h1 = p.transactions?.h1;
  const uniqH1 = h1 ? (h1.unique_traders ?? h1.buyers + h1.sellers) : null;
  if (reserve !== null) {
    // A young pool's USD value comes from its own price, which its creator can set: a big number with almost no traders is not depth.
    const unbacked = inp.ageSec < ESTABLISHED_AGE_SEC && reserve >= UNBACKED_RESERVE_USD && uniqH1 !== null && uniqH1 < UNBACKED_MAX_TRADERS;
    out.push({
      id: "liquidity", feature: "log_reserve", priority: unbacked ? 0 : 1, metric: "reserve_in_usd", value: reserve, receiptId: poolR,
      sentence: unbacked ? T.liquidityUnbacked(reserve, uniqH1) : reserve < 10_000 ? T.liquidityLow(reserve) : T.liquidity(reserve),
      tone: unbacked || reserve < 10_000 ? "bad" : reserve < 50_000 ? "warn" : "neutral",
    });
  }
  if (h1) {
    const uniq = uniqH1 ?? 0;
    out.push({
      id: "traders", feature: "log_unique_traders_h1", priority: 3, metric: "transactions.h1.unique_traders", value: uniq, receiptId: poolR,
      sentence: T.traders(uniq), tone: uniq < 20 ? "bad" : uniq < 60 ? "warn" : uniq >= 200 ? "good" : "neutral",
    });
    if (h1.buys + h1.sells >= 5) {
      if (h1.sells > h1.buys) {
        const r = h1.sells / Math.max(h1.buys, 1);
        out.push({
          id: "sells", feature: "buy_sell_ratio_h1", priority: 2, metric: "transactions.h1.sells/buys", value: r, receiptId: poolR,
          sentence: T.sellersWin(r), tone: r >= 1.5 ? "bad" : r >= 1.1 ? "warn" : "neutral",
        });
      } else if (h1.buys > h1.sells) {
        const r = h1.buys / Math.max(h1.sells, 1);
        out.push({
          id: "sells", feature: "buy_sell_ratio_h1", priority: 2, metric: "transactions.h1.buys/sells", value: r, receiptId: poolR,
          sentence: T.buyersWin(r), tone: r >= 1.5 ? "good" : "neutral",
        });
      }
    }
  }
  const chg = num(p.price_change_percentage?.h1);
  if (chg !== null && Math.abs(chg) >= 5) {
    out.push({
      id: "momentum", feature: "chg_h1", priority: 4, metric: "price_change_percentage.h1", value: chg, receiptId: poolR,
      sentence: chg < 0 ? T.down(-chg) : T.up(chg), tone: chg <= -40 ? "bad" : chg <= -15 ? "warn" : "neutral",
    });
  }
  const fdv = num(p.fdv_usd) ?? num(p.market_cap_usd);
  if (fdv !== null && reserve) {
    const x = fdv / Math.max(reserve, 1);
    if (x >= 3) {
      out.push({
        id: "fdv_vs_liq", feature: "log_fdv_to_reserve", priority: 6, metric: "fdv_usd/reserve_in_usd", value: x, receiptId: poolR,
        sentence: T.fdvVsLiq(x), tone: x > 20 ? "bad" : x > 8 ? "warn" : "neutral",
      });
    }
  }
  if (t && inp.receipts.info) {
    const infoR = inp.receipts.info.id;
    const top10 = top10Pct(t);
    if (top10 !== null) {
      out.push({
        id: "top10", feature: "top10_pct", priority: 5, metric: "holders.distribution_percentage.top_10", value: top10, receiptId: infoR,
        sentence: T.top10(top10), tone: top10 > 50 ? "bad" : top10 > 30 ? "warn" : "good",
      });
    }
    const dev = num(t.developer_holding_percentage);
    if (dev !== null && dev >= 1) {
      out.push({
        id: "dev", feature: "dev_holding_pct", priority: 5, metric: "developer_holding_percentage", value: dev, receiptId: infoR,
        sentence: T.dev(dev), tone: dev > 10 ? "bad" : dev > 3 ? "warn" : "neutral",
      });
    }
    if (label === "likely_dead" && authorityChecklistFlag(t) === false) {
      out.push({
        id: "checklist", feature: "mint_live", priority: 0, metric: "mint_authority,freeze_authority", value: 0, receiptId: infoR,
        sentence: T.checklistPasses(), tone: "warn",
      });
    }
  }
  if (inp.lpRemovedUsd1h && inp.lpRemovedUsd1h > 0 && inp.receipts.lp) {
    out.push({
      id: "lp_removed", feature: "lp_removed_to_reserve", priority: 0, metric: "liquidity_events.remove.volume_in_usd(1h)", value: inp.lpRemovedUsd1h,
      receiptId: inp.receipts.lp.id, sentence: T.lpRemoved(inp.lpRemovedUsd1h), tone: "bad",
    });
  }
  return out;
}

function labelFor(p: number, thr: ModelArtifact["thresholds"]): Label {
  if (p >= thr.likelyDead) return "likely_dead";
  if (p >= thr.coinFlip) return "coin_flip";
  return "holding_up";
}

export function buildVerdict(inp: VerdictInput, ctx: ModelContext): Verdict {
  const x: FeatureVector = extractFeatures({
    poolAttrs: inp.poolAttrs,
    tokenInfo: inp.tokenInfo,
    lpRemovedUsd1h: inp.lpRemovedUsd1h,
    ageSec: inp.ageSec,
    dex: inp.dex,
  });
  const reserve = num(inp.poolAttrs.reserve_in_usd);
  const price = num(inp.poolAttrs.base_token_price_usd);
  const art = ctx.artifact;

  let label: Label = "unrated";
  let p: number | null = null;
  let survival: Survival | null = null;
  let bucket: AgeBucket | null = null;
  let contrib: Partial<Record<FeatureName, number>> = {};

  // Pool reserves are easy to fake on brand-new tokens, so "established" means old, or listed on CoinGecko itself.
  if (inp.ageSec > ESTABLISHED_AGE_SEC || Boolean(inp.tokenInfo?.coingecko_coin_id)) {
    label = "established";
  } else if (art) {
    bucket = bucketForAge(inp.ageSec, Object.keys(art.ageBuckets) as AgeBucket[]);
    const m = bucket ? art.ageBuckets[bucket] : undefined;
    if (bucket && m) {
      p = predict(m, x);
      label = labelFor(p, art.thresholds);
      contrib = contributions(m, x);
      const pool = ctx.neighbors(bucket);
      if (pool.length > 0) survival = neighborsSurvival(pool, standardize(m, x), 100);
    }
  }
  // A pool already under the death line is dead by Sellby's own rule; the model, trained on pools with $5k+, never saw one.
  const drained = label !== "established" && reserve !== null && reserve < DEATH_RESERVE_USD;
  if (drained) label = "likely_dead";

  const ranked = candidates(inp, label)
    .map((c) => ({ c, w: c.priority === 0 ? Infinity : Math.abs(contrib[c.feature] ?? 0) * 10 + (10 - c.priority) * 0.01 }))
    .sort((a, b) => b.w - a.w)
    .slice(0, 6)
    .map(({ c }) => {
      const { feature: _f, priority: _p, ...reason } = c;
      return reason;
    });

  const t = inp.tokenInfo ?? undefined;
  const mint = t ? authorityLive(t.mint_authority) : null;
  const freeze = t ? authorityLive(t.freeze_authority) : null;
  const top10 = top10Pct(t);
  const dev = num(t?.developer_holding_percentage);

  let headline: string;
  if (label === "established") headline = T.headlineEstablished();
  else if (drained) headline = T.headlineDrained(reserve!);
  else if (!survival || survival.n === 0) headline = T.headlineUnrated();
  else if (survival.medianLife !== ">24h") headline = T.headlineDying(survival.n, survival.medianLife);
  else headline = T.headlineAlive(survival.alive24, survival.n);

  const sellable = sellUsdAt5pct(reserve ?? 0);
  const receipts = [inp.receipts.pool, inp.receipts.info, inp.receipts.lp].filter((r): r is Receipt => Boolean(r));

  return {
    mint: inp.mint,
    pool: inp.pool,
    symbol: inp.symbol,
    name: inp.name,
    imageUrl: inp.imageUrl ?? null,
    dex: inp.dex,
    label,
    p,
    headline,
    sellBy: survival ? { medianLife: survival.medianLife, alive24: survival.alive24, n: survival.n } : null,
    survivalDots: survival ? survivalDots(survival) : [],
    neighbors: survival ? survival.members : [],
    reasons: ranked,
    checklist: {
      authorityFlagged: authorityChecklistFlag(t),
      fullFlagged: fullChecklistFlag(t),
      items: [
        { name: "mint_authority", pass: mint === null ? null : !mint },
        { name: "freeze_authority", pass: freeze === null ? null : !freeze },
        { name: "top10_under_30", pass: top10 === null ? null : top10 <= 30 },
        { name: "creator_under_10", pass: dev === null ? null : dev <= 10 },
      ],
    },
    exit: { sellUsdAt5pct: sellable, sentence: T.exit(sellable) },
    priceUsd: price,
    reserveUsd: reserve,
    ageSec: inp.ageSec,
    ageBucket: bucket,
    modelHash: art?.sha256 ?? null,
    receipts,
    attribution: ATTRIBUTION,
    createdAt: inp.nowIso,
  };
}
