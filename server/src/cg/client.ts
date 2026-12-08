import { createHash } from "node:crypto";
import type { Config } from "../config.ts";
import type {
  Doc,
  HolderRow,
  LiquidityEventAttrs,
  PoolResource,
  TokenInfoAttrs,
  TradeAttrs,
  WalletBalance,
} from "./types.ts";

export interface Receipt {
  id: string;
  endpoint: string;
  url: string;
  fetchedAt: string;
  bodySha256: string;
}

export interface CgResult<T> {
  data: T;
  receipt: Receipt;
}

export class CgError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = new.target.name;
  }
}
export class CgNotFound extends CgError {}
export class CgRateLimited extends CgError {}
export class CgBudgetExceeded extends CgError {}
export class CgUnavailable extends CgError {}

export interface CgDeps {
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  initialCredits?: { day: string; used: number };
  onCredit?: (day: string, used: number) => void;
}

type Resource<A> = { id: string; type: string; attributes: A };

export interface Cg {
  readonly publicMode: boolean;
  pool(pool: string): Promise<CgResult<Doc<PoolResource>>>;
  poolsMulti(pools: string[]): Promise<CgResult<Doc<PoolResource[]>>>;
  tokenInfo(mint: string): Promise<CgResult<Doc<Resource<TokenInfoAttrs>>>>;
  tokenPools(mint: string): Promise<CgResult<Doc<PoolResource[]>>>;
  poolTrades(pool: string, opts?: { minUsd?: number }): Promise<CgResult<Doc<Resource<TradeAttrs>[]>>>;
  liquidityEvents(pool: string, opts?: { kind?: "add" | "remove" }): Promise<CgResult<Doc<Resource<LiquidityEventAttrs>[]>>>;
  topHolders(mint: string): Promise<CgResult<{ data: { attributes: { holders: HolderRow[]; last_updated_at?: string } } }>>;
  searchPools(query: string): Promise<CgResult<Doc<PoolResource[]>>>;
  newPools(page: number): Promise<CgResult<Doc<PoolResource[]>>>;
  walletBalances(owner: string): Promise<CgResult<{ data: { attributes: { total_value_usd?: string; balances: WalletBalance[] } } }>>;
  tokenPrices(mints: string[]): Promise<CgResult<{ data: { attributes: { token_prices: Record<string, string | null> } } }>>;
  simplePrice(ids: string[], vs: string[]): Promise<CgResult<Record<string, Record<string, number>>>>;
  creditsUsedToday(): number;
}

const NET = "/networks/solana";

export function createCg(cfg: Config, deps: CgDeps = {}): Cg {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const minGap = cfg.publicMode ? 6500 : 125;
  const backoffBase = cfg.publicMode ? 15000 : 1000;
  let lastStart = -Infinity;
  let queue: Promise<void> = Promise.resolve();
  let creditDay = deps.initialCredits?.day ?? "";
  let creditUsed = deps.initialCredits?.used ?? 0;

  const today = () => new Date(now()).toISOString().slice(0, 10);

  function spendCredit() {
    const d = today();
    if (d !== creditDay) {
      creditDay = d;
      creditUsed = 0;
    }
    if (creditUsed >= cfg.dailyCreditCap) {
      throw new CgBudgetExceeded(`daily CoinGecko credit cap ${cfg.dailyCreditCap} reached`);
    }
    creditUsed += 1;
    deps.onCredit?.(creditDay, creditUsed);
  }

  // Serialize request starts so consecutive calls respect the minimum gap.
  function slot(): Promise<void> {
    const next = queue.then(async () => {
      const wait = lastStart + minGap - now();
      if (wait > 0) await sleep(wait);
      lastStart = now();
    });
    queue = next.catch(() => {});
    return next;
  }

  function onchain(path: string): string {
    return cfg.publicMode ? path : `/onchain${path}`;
  }

  async function get<T>(path: string, endpoint: string, query: Record<string, string | number | undefined> = {}): Promise<CgResult<T>> {
    const qs = Object.entries(query)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v)).replace(/%2C/g, ",")}`)
      .join("&");
    const url = `${cfg.cgBase}${path}${qs ? `?${qs}` : ""}`;
    const headers: Record<string, string> = { accept: "application/json" };
    if (cfg.cgApiKey) headers["x-cg-pro-api-key"] = cfg.cgApiKey;

    for (let attempt = 0; ; attempt++) {
      spendCredit();
      await slot();
      const res = await doFetch(url, { headers });
      if (res.status === 429) {
        if (attempt >= 3) throw new CgRateLimited(`rate limited: ${endpoint}`, 429);
        await sleep(backoffBase * 2 ** attempt);
        continue;
      }
      if (res.status === 404) throw new CgNotFound(`not found: ${endpoint}`, 404);
      if (!res.ok) {
        if (res.status >= 500 && attempt < 2) {
          await sleep(backoffBase * 2 ** attempt);
          continue;
        }
        throw new CgError(`CoinGecko ${res.status} on ${endpoint}`, res.status);
      }
      const text = await res.text();
      const fetchedAt = new Date(now()).toISOString();
      const bodySha256 = createHash("sha256").update(text).digest("hex");
      const id = createHash("sha256").update(url + fetchedAt).digest("hex").slice(0, 16);
      return { data: JSON.parse(text) as T, receipt: { id, endpoint, url, fetchedAt, bodySha256 } };
    }
  }

  function analystOnly(name: string): never {
    throw new CgUnavailable(`${name} needs the Analyst plan key`);
  }

  const ep = (p: string) => (cfg.publicMode ? p : `/onchain${p}`);

  return {
    publicMode: cfg.publicMode,
    pool: (pool) =>
      get(onchain(`${NET}/pools/${pool}`), ep(`${NET}/pools/{pool}`), {
        include: "base_token,quote_token,dex",
        ...(cfg.publicMode ? {} : { include_volume_breakdown: "true" }),
      }),
    poolsMulti: async (pools) => {
      if (pools.length === 0 || pools.length > 30) throw new CgError("poolsMulti takes 1 to 30 addresses");
      return get(onchain(`${NET}/pools/multi/${pools.join(",")}`), ep(`${NET}/pools/multi/{pools}`), {
        include: "base_token,dex",
        ...(cfg.publicMode ? {} : { include_volume_breakdown: "true" }),
      });
    },
    tokenInfo: (mint) => get(onchain(`${NET}/tokens/${mint}/info`), ep(`${NET}/tokens/{mint}/info`)),
    tokenPools: (mint) =>
      get(onchain(`${NET}/tokens/${mint}/pools`), ep(`${NET}/tokens/{mint}/pools`), {
        include: "base_token,quote_token,dex",
        page: 1,
      }),
    poolTrades: (pool, opts = {}) =>
      get(onchain(`${NET}/pools/${pool}/trades`), ep(`${NET}/pools/{pool}/trades`), {
        trade_volume_in_usd_greater_than: opts.minUsd,
      }),
    liquidityEvents: async (pool, opts = {}) => {
      if (cfg.publicMode) analystOnly("liquidity_events");
      return get(onchain(`${NET}/pools/${pool}/liquidity_events`), ep(`${NET}/pools/{pool}/liquidity_events`), {
        kind: opts.kind,
        per_page: 50,
      });
    },
    topHolders: async (mint) => {
      if (cfg.publicMode) analystOnly("top_holders");
      return get(onchain(`${NET}/tokens/${mint}/top_holders`), ep(`${NET}/tokens/{mint}/top_holders`), { holders: 40 });
    },
    searchPools: (query) =>
      get(onchain(`/search/pools`), ep(`/search/pools`), { query, network: "solana", include: "base_token,dex", page: 1 }),
    newPools: (page) => get(onchain(`${NET}/new_pools`), ep(`${NET}/new_pools`), { page, include: "base_token,dex" }),
    walletBalances: async (owner) => {
      if (cfg.publicMode) analystOnly("wallet balances");
      return get(`/onchain/wallets/${owner}/balances`, `/onchain/wallets/{owner}/balances`, {
        networks: "solana",
        sort: "value_usd_desc",
        per_page: 100,
      });
    },
    tokenPrices: (mints) =>
      get(onchain(`/simple${NET}/token_price/${mints.join(",")}`), ep(`/simple${NET}/token_price/{mints}`), {
        include_total_reserve_in_usd: "true",
      }),
    simplePrice: async (ids, vs) => {
      if (cfg.publicMode) analystOnly("simple price");
      return get(`/simple/price`, `/simple/price`, { ids: ids.join(","), vs_currencies: vs.join(",") });
    },
    creditsUsedToday: () => (creditDay === today() ? creditUsed : 0),
  };
}
