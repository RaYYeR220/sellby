import type { MedianLife } from "../model/neighbors.ts";

export function fmtUsd(v: number): string {
  const a = Math.abs(v);
  const s = v < 0 ? "-" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(1)}k`;
  if (a >= 1) return `${s}$${a.toFixed(0)}`;
  return `${s}$${a.toFixed(2)}`;
}

export function fmtPct(v: number, digits = 0): string {
  return `${v.toFixed(digits)}%`;
}

export function fmtRatio(r: number): string {
  return r >= 10 ? r.toFixed(0) : r.toFixed(1);
}

export function lifeWords(l: MedianLife): string {
  switch (l) {
    case "1h":
      return "an hour";
    case "3h":
      return "3 hours";
    case "6h":
      return "6 hours";
    case "12h":
      return "12 hours";
    case "24h":
      return "a day";
    default:
      return "more than a day";
  }
}

export const T = {
  liquidityLow: (usd: number) => `Only ${fmtUsd(usd)} of liquidity backs this token.`,
  liquidity: (usd: number) => `${fmtUsd(usd)} of liquidity in its main pool.`,
  liquidityUnbacked: (usd: number, traders: number) =>
    `CoinGecko shows ${fmtUsd(usd)} in its pool, but only ${traders} wallet${traders === 1 ? "" : "s"} traded it in the last hour. A new pool's value can be set by whoever made it.`,
  traders: (n: number) => (n === 0 ? "Nobody traded it in the last hour." : `${n} different wallet${n === 1 ? "" : "s"} traded it in the last hour.`),
  sellersWin: (r: number) => `Sellers outnumber buyers ${fmtRatio(r)}:1 over the last hour.`,
  buyersWin: (r: number) => `Buyers outnumber sellers ${fmtRatio(r)}:1 over the last hour.`,
  top10: (pct: number) => `The top 10 holders, the pool included, own ${fmtPct(pct)} of the supply.`,
  dev: (pct: number) => `The creator still holds ${fmtPct(pct, pct < 10 ? 1 : 0)}.`,
  lpRemoved: (usd: number) => `${fmtUsd(usd)} of liquidity was pulled in the last hour.`,
  fdvVsLiq: (x: number) => `It's valued at ${fmtRatio(x)}× the money in its pool.`,
  exit: (usd: number) => `You could sell about ${fmtUsd(usd)} before the price drops 5%.`,
  down: (pct: number) => `The price is down ${fmtPct(pct)} in the last hour.`,
  up: (pct: number) => `The price is up ${fmtPct(pct)} in the last hour.`,
  checklistPasses: () => `A standard rug checklist passes it: mint and freeze authority are off.`,
  headlineDying: (n: number, life: MedianLife) => `Half of the ${n} tokens most like this were gone within ${lifeWords(life)}.`,
  headlineAlive: (alive: number, n: number) => `${alive} of the ${n} tokens most like this were still trading a day later.`,
  headlineEstablished: () => `Outside the model: this token is more than a week old or already listed on CoinGecko.`,
  headlineUnrated: () => `Not enough history yet to compare this token with others its age.`,
  headlineDrained: (usd: number) => `Only ${fmtUsd(usd)} is left in its pool. Under $1,000 is how Sellby counts a token as dead.`,
};
