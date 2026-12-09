// Generated from server/src/contract.ts by scripts/sync-contract.mjs. Do not edit.
// The Sellby HTTP API contract. Self-contained (zod only) so the app can copy it verbatim.
import { z } from "zod";

export interface Receipt {
  id: string;
  endpoint: string;
  url: string;
  fetchedAt: string;
  bodySha256: string;
}

export type Label = "likely_dead" | "coin_flip" | "holding_up" | "established" | "unrated";
export type Tone = "bad" | "warn" | "good" | "neutral";
export type MedianLife = "1h" | "3h" | "6h" | "12h" | "24h" | ">24h";

export interface Reason {
  id: string;
  sentence: string;
  tone: Tone;
  metric: string;
  value: number;
  receiptId: string;
}

export interface Verdict {
  mint: string;
  pool: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  /** CoinGecko dex id of the main pool, e.g. pumpswap, meteora-damm-v2. */
  dex: string;
  label: Label;
  p: number | null;
  headline: string;
  sellBy: { medianLife: MedianLife; alive24: number; n: number } | null;
  /** Seconds from this age to each similar token's death, sorted; null = still trading 24 h later. */
  survivalDots: Array<number | null>;
  /** The similar past tokens behind the dots, nearest first: when each died (null = still trading after 24 h) and its liquidity at the same age. */
  neighbors: Array<{ mint: string | null; diedAfterSec: number | null; reserveUsd: number | null }>;
  reasons: Reason[];
  checklist: {
    authorityFlagged: boolean | null;
    fullFlagged: boolean | null;
    items: Array<{ name: "mint_authority" | "freeze_authority" | "top10_under_30" | "creator_under_10"; pass: boolean | null }>;
  };
  exit: { sellUsdAt5pct: number; sentence: string };
  priceUsd: number | null;
  reserveUsd: number | null;
  ageSec: number;
  ageBucket: "30m" | "2h" | "6h" | "24h" | null;
  modelHash: string | null;
  receipts: Receipt[];
  attribution: string;
  createdAt: string;
}

export type VerdictResponse =
  | { status: "ok"; verdict: Verdict; staleSeconds: number }
  | { status: "not_indexed"; mint: string; hint: string };

export interface Candidate {
  mint: string;
  pool: string;
  symbol: string;
  name: string;
  reserveUsd: number;
  ageHours: number;
  rank: number;
  isLikelyClone: boolean;
}

export type Resolution =
  | { status: "ok"; mint: string; pool: string; symbol: string; name: string; via: string }
  | { status: "choose"; query: string; candidates: Candidate[] }
  | { status: "not_solana" | "nothing_found" | "not_indexed"; hint: string };

export interface ProStatus {
  active: boolean;
  until: string | null;
  via: "sgt" | "skr" | null;
}

export interface SessionResponse {
  session: string;
  wallet: string;
  pro: ProStatus;
  sgt: { holder: boolean; mint: string | null };
}

export interface PassEntry {
  id: number;
  mint: string;
  symbol: string | null;
  priceUsd: number;
  at: string;
  signature: string;
}

export interface LedgerResponse {
  stakeUsd: number;
  entries: Array<PassEntry & { nowPriceUsd: number | null; changePct: number | null; outcome: "avoided" | "missed" | "flat" | "unknown" }>;
  avoidedUsd: number;
  missedUsd: number;
  attribution: string;
}

export interface Holding {
  mint: string;
  symbol: string;
  name: string;
  amount: number;
  valueUsd: number | null;
  priceUsd: number | null;
  watched: boolean;
  label: Label | null;
  /** The most recent exit alarm for this token in the last 24 h, if any. */
  lastAlarm: { kind: string; body: string; at: string } | null;
}

export interface HoldingsResponse {
  wallet: string;
  totalUsd: number | null;
  items: Holding[];
  attribution: string;
}

export interface SwapBuildResponse {
  txBase64: string;
  side: "buy" | "sell";
  inAmount: string;
  outAmount: string;
  priceImpactPct: number;
  route: string[];
  /** Effective price of this quote vs CoinGecko's price, in percent (positive = you pay more / get less). */
  gapVsCoinGeckoPct: number | null;
  coingeckoPriceUsd: number | null;
}

export interface InvoiceResponse {
  invoiceId: string;
  txBase64: string;
  amountSkr: number;
  skrPriceUsd: number | null;
}

export interface Commitment {
  kind: string;
  payload: string;
  txSig: string | null;
  explorer: string | null;
  at: string;
}

// ---- request bodies ----
export const ResolveBody = z.object({ text: z.string().min(1).max(4000) });
export const SiwsBody = z.object({
  input: z.record(z.string(), z.unknown()),
  result: z.object({ publicKey: z.string(), signedMessage: z.string(), signature: z.string() }),
});
export const PassBody = z.object({ mint: z.string(), message: z.string().max(400), signature: z.string() });
export const DeviceBody = z.object({ token: z.string().min(10).max(4096) });
export const SwapBody = z.object({
  mint: z.string(),
  side: z.enum(["buy", "sell"]),
  amountUsd: z.number().positive().max(10_000).optional(),
  fraction: z.number().positive().max(1).optional(),
});
export const ConfirmBody = z.object({ invoiceId: z.string(), signature: z.string() });

/** GET /v1/fresh: tokens launched in the last 6 hours that still held $5k+ in the pool at 30 minutes. */
export interface FreshLaunch {
  mint: string;
  pool: string;
  symbol: string | null;
  name: string | null;
  dex: string;
  createdAt: string;
  reserveUsdAt30m: number;
  priceUsdAt30m: number | null;
  /** Sellby's call at the 30-minute snapshot (null before the model was live). */
  labelAt30m: Label | null;
  pAt30m: number | null;
}
