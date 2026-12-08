import { CgError, type Cg } from "../cg/client.ts";
import { num } from "../cg/types.ts";
import type { CgStream, PoolStatsEvent, TokenPriceEvent, TradeEvent } from "../cg/ws.ts";
import type { Db } from "../db/db.ts";
import type { Push } from "../push/fcm.ts";
import { LP_EVENT_DEXES } from "../recorder/recorder.ts";
import { newMintState, step, type Alarm, type MintState, type WatchEvent } from "./alarms.ts";

export interface WatchTarget {
  mint: string;
  pool: string;
  symbol: string;
  dex: string;
  devAddress?: string | null;
}

export interface WatcherDeps {
  cg: Cg;
  db: Db;
  push: Push;
  stream?: CgStream | null;
  now?: () => number;
  log?: (s: string) => void;
}

export function createWatcher({ cg, db, push, stream = null, now = Date.now, log = () => {} }: WatcherDeps) {
  const targets = new Map<string, WatchTarget>();
  const states = new Map<string, MintState>();
  const byPool = new Map<string, string>();
  const lastLpSeen = new Map<string, number>();

  function resubscribe() {
    stream?.setTokenPrices([...targets.keys()]);
    stream?.setPools([...targets.values()].map((t) => t.pool));
  }

  async function dispatch(alarms: Alarm[]) {
    for (const a of alarms) {
      db.insertAlarm(a.mint, a.kind, new Date(a.at).toISOString(), a);
      const tokens = db.walletsWatching(a.mint).flatMap((w) => db.devicesFor(w));
      const res = await push.send(tokens, {
        title: a.title,
        body: a.body,
        data: { kind: a.kind, mint: a.mint, deeplink: `sellby://exit/${a.mint}` },
      });
      log(`alarm ${a.kind} ${a.mint}: pushed to ${res.sent}/${tokens.length}`);
    }
  }

  async function feed(mint: string, ev: WatchEvent) {
    const s = states.get(mint);
    if (!s) return;
    await dispatch(step(s, ev));
  }

  return {
    add(t: WatchTarget) {
      if (!targets.has(t.mint)) {
        targets.set(t.mint, t);
        states.set(t.mint, newMintState(t.mint, t.symbol, t.devAddress));
        byPool.set(t.pool, t.mint);
        lastLpSeen.set(t.pool, now());
        resubscribe();
      }
    },
    remove(mint: string) {
      if (db.walletsWatching(mint).length > 0) return;
      const t = targets.get(mint);
      if (!t) return;
      targets.delete(mint);
      states.delete(mint);
      byPool.delete(t.pool);
      resubscribe();
    },
    size: () => targets.size,

    onTokenPrice: (e: TokenPriceEvent) => feed(e.token, { kind: "price", t: e.at, priceUsd: e.priceUsd, reserveUsd: e.reserveUsd }),
    onPoolStats: (e: PoolStatsEvent) => {
      const mint = byPool.get(e.pool);
      if (mint && e.m5) return feed(mint, { kind: "stats", t: e.at, m5: { bvo: e.m5.bvo, svo: e.m5.svo } });
    },
    onTrade: (e: TradeEvent) => {
      const mint = byPool.get(e.pool);
      if (mint) return feed(mint, { kind: "trade", t: e.at, from: e.from, side: e.side, volumeUsd: e.volumeUsd });
    },

    /** Poll liquidity removals for watched PumpSwap / DAMM v2 pools (Analyst key only). */
    async pollLiquidity() {
      if (cg.publicMode) return;
      for (const t of targets.values()) {
        if (!LP_EVENT_DEXES.has(t.dex)) continue;
        try {
          const r = await cg.liquidityEvents(t.pool, { kind: "remove" });
          const since = lastLpSeen.get(t.pool) ?? now();
          const fresh = r.data.data.filter((e) => Date.parse(e.attributes.block_timestamp) > since);
          if (fresh.length === 0) continue;
          lastLpSeen.set(t.pool, Math.max(...fresh.map((e) => Date.parse(e.attributes.block_timestamp))));
          const removed = fresh.reduce((s, e) => s + (num(e.attributes.volume_in_usd) ?? 0), 0);
          const reserve = states.get(t.mint)?.reserves.at(-1)?.v ?? 0;
          await feed(t.mint, { kind: "lp", t: now(), removedUsd: removed, reserveUsd: reserve + removed });
        } catch (e) {
          if (!(e instanceof CgError)) throw e;
          log(`lp poll ${t.pool}: ${(e as Error).message}`);
        }
      }
    },
  };
}

export type Watcher = ReturnType<typeof createWatcher>;
