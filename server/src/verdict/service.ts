import { CgNotFound, type Cg, type Receipt } from "../cg/client.ts";
import { num, type PoolResource, type TokenInfoAttrs } from "../cg/types.ts";
import type { VerdictResponse } from "../contract.ts";
import type { Db } from "../db/db.ts";
import { LP_EVENT_DEXES } from "../recorder/recorder.ts";
import { bestPoolFor } from "../resolve/resolve.ts";
import { buildVerdict, type ModelContext } from "./verdict.ts";

const idTail = (id: string | undefined) => (id ? id.slice(id.indexOf("_") + 1) : "");

export interface VerdictServiceDeps {
  cg: Cg;
  db: Db;
  model: () => ModelContext;
  now?: () => number;
  cacheMs?: number;
}

export interface PoolTarget {
  mint: string;
  pool: string;
  symbol: string;
  dex: string;
  devAddress: string | null;
}

export function createVerdictService({ cg, db, model, now = Date.now, cacheMs = 30_000 }: VerdictServiceDeps) {
  const cache = new Map<string, { at: number; res: VerdictResponse; target?: PoolTarget }>();

  async function loadPool(mint: string, pool?: string): Promise<{ res: PoolResource; receipt: Receipt; included: Array<{ id: string; type: string; attributes: Record<string, unknown> }> } | null> {
    try {
      if (pool) {
        const r = await cg.pool(pool);
        return { res: r.data.data, receipt: r.receipt, included: r.data.included ?? [] };
      }
      const r = await cg.tokenPools(mint);
      const best = bestPoolFor(mint, r.data.data);
      return best ? { res: best, receipt: r.receipt, included: r.data.included ?? [] } : null;
    } catch (e) {
      if (e instanceof CgNotFound) return null;
      throw e;
    }
  }

  async function compute(mint: string, pool?: string): Promise<{ res: VerdictResponse; target?: PoolTarget }> {
    const p = await loadPool(mint, pool);
    if (!p) {
      return { res: { status: "not_indexed", mint, hint: "CoinGecko hasn't seen trades for this token yet. Try again in a few minutes." } };
    }
    let info: TokenInfoAttrs | null = null;
    let infoReceipt: Receipt | undefined;
    try {
      const r = await cg.tokenInfo(mint);
      info = r.data.data.attributes;
      infoReceipt = r.receipt;
    } catch (e) {
      if (!(e instanceof CgNotFound)) throw e;
    }
    const dex = idTail(p.res.relationships?.dex?.data?.id);
    let lpRemoved: number | null = null;
    let lpReceipt: Receipt | undefined;
    if (!cg.publicMode && LP_EVENT_DEXES.has(dex)) {
      try {
        const r = await cg.liquidityEvents(p.res.attributes.address, { kind: "remove" });
        const since = now() - 3600e3;
        lpRemoved = r.data.data
          .filter((e) => Date.parse(e.attributes.block_timestamp) >= since)
          .reduce((s, e) => s + (num(e.attributes.volume_in_usd) ?? 0), 0);
        lpReceipt = r.receipt;
      } catch (e) {
        if (!(e instanceof CgNotFound)) throw e;
      }
    }
    const baseInc = p.included.find((r) => r.type === "token" && idTail(r.id) === mint);
    const symbol = info?.symbol ?? String(baseInc?.attributes.symbol ?? "");
    const name = info?.name ?? String(baseInc?.attributes.name ?? "");
    const ageSec = Math.max(0, (now() - Date.parse(p.res.attributes.pool_created_at)) / 1000);
    const verdict = buildVerdict(
      {
        mint,
        pool: p.res.attributes.address,
        symbol,
        name,
        imageUrl: info?.image_url ?? null,
        dex,
        ageSec,
        poolAttrs: p.res.attributes,
        tokenInfo: info,
        lpRemovedUsd1h: lpRemoved,
        receipts: { pool: p.receipt, info: infoReceipt, lp: lpReceipt },
        nowIso: new Date(now()).toISOString(),
      },
      model(),
    );
    db.insertVerdict({
      mint,
      pool: verdict.pool,
      created_at: verdict.createdAt,
      model_hash: verdict.modelHash,
      p: verdict.p,
      label: verdict.label,
      payload_json: JSON.stringify(verdict),
    });
    return {
      res: { status: "ok", verdict, staleSeconds: 0 },
      target: { mint, pool: verdict.pool, symbol, dex, devAddress: info?.developer_address ?? null },
    };
  }

  return {
    async verdict(mint: string, pool?: string): Promise<VerdictResponse> {
      const key = `${mint}:${pool ?? ""}`;
      const hit = cache.get(key);
      if (hit && now() - hit.at < cacheMs) {
        return hit.res.status === "ok" ? { ...hit.res, staleSeconds: Math.round((now() - hit.at) / 1000) } : hit.res;
      }
      const out = await compute(mint, pool);
      cache.set(key, { at: now(), ...out });
      if (cache.size > 2000) cache.delete(cache.keys().next().value!);
      return out.res;
    },
    /** Pool + creator for the watcher, from the last verdict (computing one if needed). */
    async target(mint: string): Promise<PoolTarget | null> {
      const hit = [...cache.entries()].find(([k]) => k.startsWith(`${mint}:`))?.[1];
      if (hit?.target) return hit.target;
      const out = await compute(mint);
      cache.set(`${mint}:`, { at: now(), ...out });
      return out.target ?? null;
    },
    last(mint: string) {
      for (const [k, v] of cache) if (k.startsWith(`${mint}:`) && v.res.status === "ok") return v.res.verdict;
      return null;
    },
    lastLabel(mint: string) {
      return this.last(mint)?.label ?? null;
    },
  };
}

export type VerdictService = ReturnType<typeof createVerdictService>;
