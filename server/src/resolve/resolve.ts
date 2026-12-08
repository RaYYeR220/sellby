import { CgNotFound, type Cg } from "../cg/client.ts";
import { num, type Doc, type PoolResource } from "../cg/types.ts";
import { looksEvm, parseInput, QUOTE_MINTS, type ParsedInput } from "./parse.ts";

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
  | { status: "ok"; mint: string; pool: string; symbol: string; name: string; via: ParsedInput["source"] }
  | { status: "choose"; query: string; candidates: Candidate[] }
  | { status: "not_solana" | "nothing_found" | "not_indexed"; hint: string };

const idTail = (id: string | undefined) => (id ? id.slice(id.indexOf("_") + 1) : "");

function baseOf(p: PoolResource): string {
  return idTail(p.relationships?.base_token?.data?.id);
}

function quoteOf(p: PoolResource): string {
  return idTail(p.relationships?.quote_token?.data?.id);
}

function tokenMeta(doc: Doc<unknown>, mint: string): { symbol: string; name: string } {
  const t = doc.included?.find((r) => r.type === "token" && idTail(r.id) === mint);
  return { symbol: String(t?.attributes.symbol ?? ""), name: String(t?.attributes.name ?? "") };
}

/** The pool most likely to be "the" market for a token: highest reserve where it is the base. */
export function bestPoolFor(mint: string, pools: PoolResource[]): PoolResource | undefined {
  const own = pools.filter((p) => baseOf(p) === mint);
  const list = own.length ? own : pools;
  return [...list].sort((a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0))[0];
}

async function viaMint(cg: Cg, mint: string, source: ParsedInput["source"]): Promise<Resolution | null> {
  try {
    const r = await cg.tokenPools(mint);
    const best = bestPoolFor(mint, r.data.data);
    if (!best) return null;
    const meta = tokenMeta(r.data, mint);
    return { status: "ok", mint, pool: best.attributes.address, symbol: meta.symbol, name: meta.name, via: source };
  } catch (e) {
    if (e instanceof CgNotFound) return null;
    throw e;
  }
}

async function viaPool(cg: Cg, pool: string, source: ParsedInput["source"]): Promise<Resolution | null> {
  try {
    const r = await cg.pool(pool);
    let mint = baseOf(r.data.data);
    if (QUOTE_MINTS.has(mint)) mint = quoteOf(r.data.data) || mint;
    if (!mint) return null;
    const meta = tokenMeta(r.data, mint);
    return { status: "ok", mint, pool, symbol: meta.symbol, name: meta.name, via: source };
  } catch (e) {
    if (e instanceof CgNotFound) return null;
    throw e;
  }
}

export function rankCandidates(ticker: string, doc: Doc<PoolResource[]>, nowMs: number): Candidate[] {
  const byMint = new Map<string, Candidate>();
  for (const p of doc.data) {
    const mint = baseOf(p);
    if (!mint || QUOTE_MINTS.has(mint)) continue;
    const meta = tokenMeta(doc, mint);
    if (meta.symbol.toUpperCase() !== ticker.toUpperCase()) continue;
    const reserve = num(p.attributes.reserve_in_usd) ?? 0;
    const prev = byMint.get(mint);
    if (prev && prev.reserveUsd >= reserve) continue;
    byMint.set(mint, {
      mint,
      pool: p.attributes.address,
      symbol: meta.symbol,
      name: meta.name,
      reserveUsd: reserve,
      ageHours: Math.max(0, (nowMs - Date.parse(p.attributes.pool_created_at)) / 3.6e6),
      rank: 0,
      isLikelyClone: false,
    });
  }
  return [...byMint.values()]
    .sort((a, b) => b.reserveUsd - a.reserveUsd)
    .map((c, i) => ({ ...c, rank: i + 1, isLikelyClone: i > 0 }));
}

export async function resolve(cg: Cg, text: string, nowMs = Date.now()): Promise<Resolution> {
  const parsed = parseInput(text);
  const address = parsed.find((p) => p.kind !== "ticker");
  if (address) {
    const order = address.kind === "pool" ? [viaPool, viaMint] : [viaMint, viaPool];
    for (const step of order) {
      const r = await step(cg, address.value, address.source);
      if (r) return r;
    }
    return { status: "not_indexed", hint: "CoinGecko hasn't indexed this address yet. Brand-new pools show up within a minute or two." };
  }
  const ticker = parsed.find((p) => p.kind === "ticker");
  if (ticker) {
    const r = await cg.searchPools(ticker.value);
    const candidates = rankCandidates(ticker.value, r.data, nowMs);
    if (candidates.length === 0) return { status: "nothing_found", hint: `No Solana token called $${ticker.value} found.` };
    if (candidates.length === 1) {
      const c = candidates[0]!;
      return { status: "ok", mint: c.mint, pool: c.pool, symbol: c.symbol, name: c.name, via: "cashtag" };
    }
    return { status: "choose", query: ticker.value, candidates };
  }
  if (looksEvm(text)) return { status: "not_solana", hint: "That's an EVM address. Sellby checks Solana tokens." };
  return { status: "nothing_found", hint: "No token address, link or $TICKER found in what you shared." };
}
