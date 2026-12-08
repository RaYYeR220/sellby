import WebSocket from "ws";
import type { Config } from "../config.ts";

export interface NewTokenEvent {
  type: "launchpad_new" | "launchpad_graduated" | "dex_new" | string;
  network: string;
  token: string;
  name?: string;
  symbol?: string;
  pool?: string;
  at: number;
}

export interface TokenPriceEvent {
  token: string;
  priceUsd: number;
  reserveUsd?: number;
  totalReserveUsd?: number;
  topPool?: string;
  at: number;
}

export interface PoolStatsEvent {
  pool: string;
  m5?: { b: number; s: number; bvo: number; svo: number };
  h1?: { b: number; s: number; bvo: number; svo: number };
  at: number;
}

export interface TradeEvent {
  pool: string;
  tx: string;
  from: string;
  side: "buy" | "sell";
  volumeUsd: number;
  priceUsd: number;
  at: number;
}

export interface StreamHandlers {
  onNewToken?(ev: NewTokenEvent): void;
  onTokenPrice?(ev: TokenPriceEvent): void;
  onPoolStats?(ev: PoolStatsEvent): void;
  onTrade?(ev: TradeEvent): void;
  onStatus?(s: "open" | "closed" | "error", detail?: string): void;
}

const n = (v: unknown): number => (typeof v === "number" ? v : Number(v));
const ms = (t: unknown): number => {
  const v = n(t);
  return v > 1e12 ? v : v * 1000;
};

function windowStats(w: unknown) {
  if (!w || typeof w !== "object") return undefined;
  const o = w as Record<string, unknown>;
  return { b: n(o.b ?? o.by ?? 0), s: n(o.s ?? o.sl ?? 0), bvo: n(o.bvo ?? 0), svo: n(o.svo ?? 0) };
}

/** Route one decoded stream payload (flat keys, channel code in `c`) to the right handler. */
export function routeMessage(payload: Record<string, unknown>, h: StreamHandlers): void {
  const c = String(payload.c ?? "");
  if (c === "G4") {
    h.onNewToken?.({
      type: String(payload.ty ?? ""),
      network: String(payload.n ?? ""),
      token: String(payload.ta ?? ""),
      name: payload.tn ? String(payload.tn) : undefined,
      symbol: payload.tsy ? String(payload.tsy) : undefined,
      pool: payload.pa ? String(payload.pa) : payload.fpa ? String(payload.fpa) : undefined,
      at: ms(payload.t ?? Date.now()),
    });
  } else if (c === "G1") {
    h.onTokenPrice?.({
      token: String(payload.ta ?? ""),
      priceUsd: n(payload.p),
      reserveUsd: payload.r !== undefined ? n(payload.r) : undefined,
      totalReserveUsd: payload.tr !== undefined ? n(payload.tr) : undefined,
      topPool: payload.pa ? String(payload.pa) : undefined,
      at: ms(payload.t ?? Date.now()),
    });
  } else if (c === "G5") {
    h.onPoolStats?.({ pool: String(payload.pa ?? ""), m5: windowStats(payload.m5), h1: windowStats(payload.h1), at: ms(payload.t ?? Date.now()) });
  } else if (c === "G2") {
    h.onTrade?.({
      pool: String(payload.pa ?? ""),
      tx: String(payload.tx ?? ""),
      from: String(payload.txf ?? ""),
      side: payload.ty === "s" ? "sell" : "buy",
      volumeUsd: n(payload.vo),
      priceUsd: n(payload.pu),
      at: ms(payload.t ?? Date.now()),
    });
  }
}

const ident = (channel: string) => JSON.stringify({ channel });

export interface CgStream {
  setTokenPrices(mints: string[]): void;
  setPools(pools: string[]): void;
  close(): void;
}

/** Persistent CoinGecko WebSocket with auto-reconnect; re-applies the current subscriptions on every reconnect. */
export function createCgStream(cfg: Config, h: StreamHandlers, opts: { newTokens?: boolean } = {}): CgStream {
  let ws: WebSocket | null = null;
  let closed = false;
  let backoff = 1000;
  let tokens: string[] = [];
  let pools: string[] = [];

  const send = (o: unknown) => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(o));
  const message = (channel: string, data: unknown) => send({ command: "message", identifier: ident(channel), data: JSON.stringify(data) });

  function applySubscriptions() {
    if (opts.newTokens) {
      send({ command: "subscribe", identifier: ident("OnchainNewToken") });
      message("OnchainNewToken", { network_ids: ["solana"], event_types: ["launchpad_graduated", "dex_new"], action: "set_filter" });
    }
    if (tokens.length) {
      send({ command: "subscribe", identifier: ident("OnchainSimpleTokenPrice") });
      message("OnchainSimpleTokenPrice", { "network_id:token_addresses": tokens.map((t) => `solana:${t}`), action: "set_tokens" });
    }
    if (pools.length) {
      for (const ch of ["OnchainPoolStats", "OnchainTrade"]) {
        send({ command: "subscribe", identifier: ident(ch) });
        message(ch, { "network_id:pool_addresses": pools.map((p) => `solana:${p}`), action: "set_pools" });
      }
    }
  }

  function connect() {
    if (closed || !cfg.cgApiKey) return;
    ws = new WebSocket(cfg.cgWsUrl, { headers: { "x-cg-pro-api-key": cfg.cgApiKey } });
    ws.on("open", () => {
      backoff = 1000;
      h.onStatus?.("open");
      applySubscriptions();
    });
    ws.on("message", (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (msg.type === "ping" || msg.type === "welcome" || msg.type === "confirm_subscription") return;
      const inner = (msg.message && typeof msg.message === "object" ? msg.message : msg) as Record<string, unknown>;
      routeMessage(inner, h);
    });
    ws.on("close", () => {
      h.onStatus?.("closed");
      if (!closed) setTimeout(connect, backoff);
      backoff = Math.min(backoff * 2, 60_000);
    });
    ws.on("error", (e) => h.onStatus?.("error", String(e)));
  }

  connect();
  return {
    setTokenPrices(mints) {
      tokens = [...new Set(mints)].slice(0, 100);
      applySubscriptions();
    },
    setPools(ps) {
      pools = [...new Set(ps)].slice(0, 100);
      applySubscriptions();
    },
    close() {
      closed = true;
      ws?.close();
    },
  };
}
