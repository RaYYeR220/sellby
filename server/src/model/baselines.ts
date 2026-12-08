import { num, type TokenInfoAttrs } from "../cg/types.ts";
import { authorityLive, top10Pct } from "./features.ts";

/**
 * The checks every Solana rug scanner leads with: mint authority and freeze authority.
 * Returns true when the token FAILS (would be flagged), null when we have no token info.
 */
export function authorityChecklistFlag(t: TokenInfoAttrs | null | undefined): boolean | null {
  if (!t) return null;
  const mint = authorityLive(t.mint_authority);
  const freeze = authorityLive(t.freeze_authority);
  if (mint === null && freeze === null) return null;
  return Boolean(mint) || Boolean(freeze);
}

/**
 * The fuller checklist: authorities, plus top-10 holders above 30 % and a creator still holding above 10 %.
 * Note: CoinGecko's top-10 share includes the pool's own token account.
 */
export function fullChecklistFlag(t: TokenInfoAttrs | null | undefined): boolean | null {
  const auth = authorityChecklistFlag(t);
  if (auth === null) return null;
  const top10 = top10Pct(t);
  const dev = num(t?.developer_holding_percentage);
  return auth || (top10 !== null && top10 > 30) || (dev !== null && dev > 10);
}

/** CoinGecko's own GT Score: flagged when below the "good" line of 75. */
export function gtScoreFlag(t: TokenInfoAttrs | null | undefined): boolean | null {
  const s = num(t?.gt_score);
  return s === null ? null : s < 75;
}
