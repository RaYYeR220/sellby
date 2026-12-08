import { fmtUsd } from "../verdict/sentences.ts";

export type AlarmKind = "price_crash" | "liquidity_drain" | "lp_pulled" | "sell_wall" | "dev_sold";

export interface Alarm {
  mint: string;
  kind: AlarmKind;
  at: number;
  title: string;
  body: string;
  value: number;
}

export interface MintState {
  mint: string;
  symbol: string;
  devAddress?: string | null;
  prices: Array<{ t: number; v: number }>;
  reserves: Array<{ t: number; v: number }>;
  lastFired: Partial<Record<AlarmKind, number>>;
}

export type WatchEvent =
  | { kind: "price"; t: number; priceUsd: number; reserveUsd?: number }
  | { kind: "stats"; t: number; m5: { bvo: number; svo: number }; reserveUsd?: number }
  | { kind: "trade"; t: number; from: string; side: "buy" | "sell"; volumeUsd: number }
  | { kind: "lp"; t: number; removedUsd: number; reserveUsd: number };

export const RULES = {
  priceCrashDrop: 0.3,
  priceWindowMs: 5 * 60e3,
  drainLeft: 0.6,
  reserveWindowMs: 60 * 60e3,
  lpPulledShare: 0.2,
  sellWallRatio: 3,
  sellWallReserveShare: 0.1,
  cooldownMs: 30 * 60e3,
} as const;

export function newMintState(mint: string, symbol: string, devAddress?: string | null): MintState {
  return { mint, symbol, devAddress, prices: [], reserves: [], lastFired: {} };
}

function trim(xs: Array<{ t: number; v: number }>, since: number) {
  while (xs.length && xs[0]!.t < since) xs.shift();
}

const maxOf = (xs: Array<{ v: number }>) => xs.reduce((m, x) => Math.max(m, x.v), -Infinity);
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Feed one event into the mint's state and return any alarms it triggers (respecting a 30-minute cooldown per kind). */
export function step(s: MintState, ev: WatchEvent): Alarm[] {
  const out: Alarm[] = [];
  const fire = (kind: AlarmKind, body: string, value: number) => {
    const last = s.lastFired[kind];
    if (last !== undefined && ev.t - last < RULES.cooldownMs) return;
    s.lastFired[kind] = ev.t;
    out.push({ mint: s.mint, kind, at: ev.t, title: `Exit check: ${s.symbol}`, body, value });
  };
  const noteReserve = (r: number | undefined) => {
    if (r === undefined || !Number.isFinite(r)) return;
    s.reserves.push({ t: ev.t, v: r });
    trim(s.reserves, ev.t - RULES.reserveWindowMs);
    const peak = maxOf(s.reserves);
    if (peak > 0 && r <= peak * RULES.drainLeft + 1e-9) fire("liquidity_drain", `${s.symbol}'s pool lost ${pct(1 - r / peak)} of its liquidity in the last hour.`, 1 - r / peak);
  };

  if (ev.kind === "price") {
    s.prices.push({ t: ev.t, v: ev.priceUsd });
    trim(s.prices, ev.t - RULES.priceWindowMs);
    const peak = maxOf(s.prices);
    if (peak > 0 && ev.priceUsd <= peak * (1 - RULES.priceCrashDrop) + 1e-12) {
      fire("price_crash", `${s.symbol} fell ${pct(1 - ev.priceUsd / peak)} in 5 minutes.`, 1 - ev.priceUsd / peak);
    }
    noteReserve(ev.reserveUsd);
  } else if (ev.kind === "stats") {
    const { bvo, svo } = ev.m5;
    const reserve = ev.reserveUsd ?? s.reserves.at(-1)?.v;
    if (reserve && svo >= RULES.sellWallRatio * Math.max(bvo, 1e-9) && svo >= RULES.sellWallReserveShare * reserve) {
      fire("sell_wall", `Sellers dumped ${fmtUsd(svo)} of ${s.symbol} in 5 minutes, ${bvo > 0 ? `${(svo / bvo).toFixed(1)}×` : "far more than"} the buying.`, svo);
    }
    noteReserve(ev.reserveUsd);
  } else if (ev.kind === "trade") {
    if (ev.side === "sell" && s.devAddress && ev.from === s.devAddress) {
      fire("dev_sold", `${s.symbol}'s creator just sold ${fmtUsd(ev.volumeUsd)}.`, ev.volumeUsd);
    }
  } else if (ev.kind === "lp") {
    if (ev.reserveUsd > 0 && ev.removedUsd >= RULES.lpPulledShare * ev.reserveUsd) {
      fire("lp_pulled", `${fmtUsd(ev.removedUsd)} of liquidity was just pulled from ${s.symbol}'s pool.`, ev.removedUsd);
    }
  }
  return out;
}
