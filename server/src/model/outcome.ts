import { OFFSETS, type CheckpointRow, type Offset } from "../db/db.ts";

/** Pre-registered death rule: price at or below 10 % of the snapshot price, or less than $1,000 left in the pool. */
export const DEATH_PRICE_RATIO = 0.1;
export const DEATH_RESERVE_USD = 1000;

export function isDead(snapPrice: number | null, cp: { price_usd: number | null; reserve_usd: number | null }): boolean {
  if (cp.reserve_usd !== null && cp.reserve_usd < DEATH_RESERVE_USD) return true;
  if (snapPrice && cp.price_usd !== null && cp.price_usd <= DEATH_PRICE_RATIO * snapPrice) return true;
  return false;
}

export interface Outcome {
  /** Label: dead at the +24 h checkpoint. null when that checkpoint is missing. */
  dead24: 0 | 1 | null;
  /** First checkpoint at which the death rule held, for tokens dead at +24 h; null if alive at +24 h. */
  deadAt: Offset | null;
}

export function outcomeOf(snapPrice: number | null, checkpoints: CheckpointRow[]): Outcome {
  const by = new Map(checkpoints.map((c) => [c.offset, c]));
  const last = by.get("24h");
  if (!last) return { dead24: null, deadAt: null };
  if (!isDead(snapPrice, last)) return { dead24: 0, deadAt: null };
  for (const o of OFFSETS) {
    const c = by.get(o);
    if (c && isDead(snapPrice, c)) return { dead24: 1, deadAt: o };
  }
  return { dead24: 1, deadAt: "24h" };
}
