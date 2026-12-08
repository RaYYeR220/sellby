import { OFFSETS, OFFSET_SECONDS, type Offset } from "../db/db.ts";

export interface NeighborRow {
  z: number[];
  deadAt: Offset | null;
  takenAt: string;
}

export type MedianLife = Offset | ">24h";

export interface Survival {
  n: number;
  /** Per neighbour: the checkpoint at which it was dead, or null if alive at +24 h. */
  deadAt: Array<Offset | null>;
  alive24: number;
  medianLife: MedianLife;
}

function dist2(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i]! - b[i]!) ** 2;
  return s;
}

/** The k most similar past snapshots (Euclidean on standardized features; ties go to the most recent). */
export function neighborsSurvival(rows: NeighborRow[], z: number[], k = 100): Survival {
  const picked = rows
    .map((r) => ({ r, d: dist2(r.z, z) }))
    .sort((a, b) => a.d - b.d || (a.r.takenAt < b.r.takenAt ? 1 : -1))
    .slice(0, k)
    .map((x) => x.r);
  return survivalOf(picked.map((r) => r.deadAt));
}

export function survivalOf(deadAt: Array<Offset | null>): Survival {
  const n = deadAt.length;
  let cum = 0;
  let medianLife: MedianLife = ">24h";
  for (const o of OFFSETS) {
    cum += deadAt.filter((d) => d === o).length;
    if (n > 0 && cum >= n / 2) {
      medianLife = o;
      break;
    }
  }
  return { n, deadAt, alive24: deadAt.filter((d) => d === null).length, medianLife };
}

/** Seconds-to-death per neighbour for the app's dot field (null = alive after 24 h). */
export function survivalDots(s: Survival): Array<number | null> {
  const dead = s.deadAt.filter((d): d is Offset => d !== null).map((d) => OFFSET_SECONDS[d]).sort((a, b) => a - b);
  return [...dead, ...s.deadAt.filter((d) => d === null).map(() => null)];
}
