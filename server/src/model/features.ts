import { num, type PoolAttrs, type TokenInfoAttrs } from "../cg/types.ts";

export const FEATURE_NAMES = [
  "log_reserve",
  "log_fdv",
  "log_fdv_to_reserve",
  "vol_h1_to_reserve",
  "buy_sell_ratio_h1",
  "buyer_seller_ratio_h1",
  "log_unique_traders_h1",
  "m5_share_of_h1_traders",
  "chg_m5",
  "chg_h1",
  "chg_h6",
  "sell_vol_share_h1",
  "top10_pct",
  "log_holders",
  "dev_holding_pct",
  "gt_score",
  "mint_live",
  "freeze_live",
  "locked_liq_pct",
  "lp_removed_to_reserve",
  "log_age_hours",
  "dex_pumpswap",
  "dex_damm_v2",
  "dex_other",
] as const;

export type FeatureName = (typeof FEATURE_NAMES)[number];

export interface FeatureVector {
  values: Record<FeatureName, number>;
  missing: Record<FeatureName, boolean>;
}

export interface SnapshotInput {
  poolAttrs: PoolAttrs;
  tokenInfo?: TokenInfoAttrs | null;
  lpRemovedUsd1h?: number | null;
  ageSec: number;
  dex: string;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** "no" / null / "" mean revoked; anything else (an address, "yes") means the authority is live. */
export function authorityLive(v: string | null | undefined): boolean | null {
  if (v === undefined) return null;
  if (v === null || v === "" || v.toLowerCase() === "no") return false;
  return true;
}

export function top10Pct(t: TokenInfoAttrs | null | undefined): number | null {
  const d = t?.holders?.distribution_percentage;
  return d ? num(d.top_10) : null;
}

export function extractFeatures(s: SnapshotInput): FeatureVector {
  const values = {} as Record<FeatureName, number>;
  const missing = {} as Record<FeatureName, boolean>;
  const set = (k: FeatureName, v: number | null | undefined) => {
    const ok = v !== null && v !== undefined && Number.isFinite(v);
    values[k] = ok ? (v as number) : 0;
    missing[k] = !ok;
  };

  const p = s.poolAttrs;
  const t = s.tokenInfo ?? undefined;
  const reserve = Math.max(num(p.reserve_in_usd) ?? 0, 0);
  const fdv = num(p.fdv_usd) ?? num(p.market_cap_usd);
  const h1 = p.transactions?.h1;
  const m5 = p.transactions?.m5;
  const volH1 = num(p.volume_usd?.h1);

  set("log_reserve", Math.log1p(reserve));
  set("log_fdv", fdv === null ? null : Math.log1p(Math.max(fdv, 0)));
  set("log_fdv_to_reserve", fdv === null ? null : Math.log1p(Math.max(fdv, 0) / Math.max(reserve, 1)));
  set("vol_h1_to_reserve", volH1 === null ? null : clamp(volH1 / Math.max(reserve, 1), 0, 50));
  set("buy_sell_ratio_h1", h1 ? Math.log((h1.buys + 1) / (h1.sells + 1)) : null);
  set("buyer_seller_ratio_h1", h1 ? Math.log((h1.buyers + 1) / (h1.sellers + 1)) : null);
  const uniqH1 = h1 ? (h1.unique_traders ?? h1.buyers + h1.sellers) : null;
  const uniqM5 = m5 ? (m5.unique_traders ?? m5.buyers + m5.sellers) : null;
  set("log_unique_traders_h1", uniqH1 === null ? null : Math.log1p(uniqH1));
  set("m5_share_of_h1_traders", uniqH1 && uniqM5 !== null ? clamp(uniqM5 / uniqH1, 0, 1) : uniqH1 === 0 ? 0 : null);

  const chg = (w: "m5" | "h1" | "h6") => {
    const v = num(p.price_change_percentage?.[w]);
    return v === null ? null : clamp(v, -100, 1000) / 100;
  };
  set("chg_m5", chg("m5"));
  set("chg_h1", chg("h1"));
  set("chg_h6", chg("h6"));

  const buyV = num(p.buy_volume_usd?.h1);
  const sellV = num(p.sell_volume_usd?.h1);
  set("sell_vol_share_h1", buyV !== null && sellV !== null && buyV + sellV > 0 ? sellV / (buyV + sellV) : null);

  const top10 = top10Pct(t);
  set("top10_pct", top10 === null ? null : clamp(top10, 0, 100) / 100);
  const holders = t?.holders?.count;
  set("log_holders", holders === null || holders === undefined ? null : Math.log1p(holders));
  const dev = num(t?.developer_holding_percentage);
  set("dev_holding_pct", dev === null ? null : clamp(dev, 0, 100) / 100);
  const gt = num(t?.gt_score);
  set("gt_score", gt === null ? null : gt / 100);

  const mint = t ? authorityLive(t.mint_authority) : null;
  const freeze = t ? authorityLive(t.freeze_authority) : null;
  set("mint_live", mint === null ? null : mint ? 1 : 0);
  set("freeze_live", freeze === null ? null : freeze ? 1 : 0);

  const locked = num(p.locked_liquidity_percentage);
  set("locked_liq_pct", locked === null ? null : clamp(locked, 0, 100) / 100);
  set("lp_removed_to_reserve", s.lpRemovedUsd1h == null ? null : clamp(s.lpRemovedUsd1h / Math.max(reserve, 1), 0, 10));
  set("log_age_hours", Math.log1p(Math.max(s.ageSec, 0) / 3600));

  set("dex_pumpswap", s.dex === "pumpswap" ? 1 : 0);
  set("dex_damm_v2", s.dex === "meteora-damm-v2" ? 1 : 0);
  set("dex_other", s.dex !== "pumpswap" && s.dex !== "meteora-damm-v2" ? 1 : 0);

  return { values, missing };
}
