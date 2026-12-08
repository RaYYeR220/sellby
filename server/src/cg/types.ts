// Minimal shapes of the CoinGecko onchain (GeckoTerminal) JSON:API responses we read.
// Numbers arrive as strings; parse them with `num()` at the edges.

export type Windowed<T> = Partial<Record<"m5" | "m15" | "m30" | "h1" | "h6" | "h24", T>>;

export interface TxCounts {
  buys: number;
  sells: number;
  buyers: number;
  sellers: number;
  unique_traders?: number;
}

export interface PoolAttrs {
  address: string;
  name: string;
  pool_created_at: string;
  base_token_price_usd: string | null;
  quote_token_price_usd?: string | null;
  fdv_usd: string | null;
  market_cap_usd: string | null;
  reserve_in_usd: string | null;
  price_change_percentage: Windowed<string | null>;
  transactions: Windowed<TxCounts>;
  volume_usd: Windowed<string | null>;
  buy_volume_usd?: Windowed<string | null>;
  sell_volume_usd?: Windowed<string | null>;
  net_buy_volume_usd?: Windowed<string | null>;
  locked_liquidity_percentage?: string | null;
  base_token_liquidity_usd?: string | null;
  quote_token_liquidity_usd?: string | null;
  pool_fee_percentage?: string | null;
}

export interface Relationship {
  data: { id: string; type: string } | null;
}

export interface PoolResource {
  id: string;
  type: "pool";
  attributes: PoolAttrs;
  relationships?: Record<string, Relationship>;
}

export interface TokenInfoAttrs {
  address: string;
  name: string;
  symbol: string;
  image_url?: string | null;
  coingecko_coin_id?: string | null;
  gt_score?: number | null;
  gt_score_details?: Record<string, number> | null;
  holders?: {
    count: number | null;
    distribution_percentage: Record<string, string | number | null> | null;
    last_updated?: string;
  } | null;
  mint_authority?: string | null;
  freeze_authority?: string | null;
  is_honeypot?: string | null;
  developer_address?: string | null;
  developer_holding_percentage?: string | null;
  launchpad_details?: Record<string, unknown> | null;
}

export interface IncludedResource {
  id: string;
  type: string;
  attributes: Record<string, unknown>;
}

export interface Doc<T> {
  data: T;
  included?: IncludedResource[];
}

export interface TradeAttrs {
  block_timestamp: string;
  kind: "buy" | "sell";
  volume_in_usd: string;
  tx_from_address: string;
  tx_hash: string;
  price_to_in_usd?: string;
  price_from_in_usd?: string;
}

export interface LiquidityEventAttrs {
  block_timestamp: string;
  kind: "add" | "remove";
  volume_in_usd: string;
  tx_hash: string;
  tx_from_address: string;
}

export interface HolderRow {
  rank: number;
  address: string;
  label?: string | null;
  percentage: string | number;
  value?: string | number | null;
}

export interface WalletBalance {
  network: string;
  address: string;
  token_type: string;
  name: string;
  symbol: string;
  decimals: number;
  coingecko_coin_id?: string | null;
  balance: string;
  price_usd: string | null;
  value_usd: string | null;
  total_reserve_in_usd?: string | null;
}

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
