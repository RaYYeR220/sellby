// Pure helpers for the "tokens like this" object: time mapping, cohort layout, readout landmarks.

export const HORIZON_SEC = 86400
export const PLAY_MS = 2800
const KNEE_SEC = 300
const LN = Math.log(1 + HORIZON_SEC / KNEE_SEC)

/** Real seconds → playback fraction 0..1 (log-compressed so minute-scale deaths stay visible). */
export function tau(sec: number | null): number {
  'worklet'
  if (sec === null) return Infinity
  return Math.min(1, Math.log(1 + sec / KNEE_SEC) / LN)
}

export interface Neighbor {
  mint: string | null
  diedAfterSec: number | null
  reserveUsd: number | null
}

export interface Dot {
  seat: number
  tau: number
  /** 0..1, from the neighbour's liquidity at the same age (log scale within this cohort). */
  size: number
  phase: number
  mint: string | null
  diedAfterSec: number | null
}

function hash(str: string) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Seats the neighbours nearest-first in reading order; dot size encodes each one's liquidity. */
export function cohort(neighbors: Neighbor[], key: string): Dot[] {
  const r = rng(hash(key))
  const reserves = neighbors.map((n) => n.reserveUsd ?? 0).filter((v) => v > 0)
  const lmin = reserves.length ? Math.log(Math.min(...reserves)) : 0
  const lmax = reserves.length ? Math.log(Math.max(...reserves)) : 1
  return neighbors.slice(0, 100).map((n, i) => {
    const v = n.reserveUsd && n.reserveUsd > 0 ? n.reserveUsd : null
    const size = v === null || lmax <= lmin ? 0.5 : Math.pow((Math.log(v) - lmin) / (lmax - lmin), 0.8)
    return { seat: i, tau: tau(n.diedAfterSec), size, phase: r(), mint: n.mint, diedAfterSec: n.diedAfterSec }
  })
}

export const LANDMARKS: Array<[number, string]> = [
  [300, '+5 min'],
  [3600, '+1 hour'],
  [10800, '+3 hours'],
  [43200, '+12 hours'],
  [86400, '+24 hours'],
]

export function goneBy(dots: Dot[], sec: number) {
  return dots.filter((d) => d.diedAfterSec !== null && d.diedAfterSec <= sec).length
}

/** "+24 hours · 81 gone · 19 left" style readout for a landmark. */
export function readout(dots: Dot[], sec: number, label: string) {
  const gone = goneBy(dots, sec)
  return sec >= HORIZON_SEC ? `${label} · ${gone} gone · ${dots.length - gone} left` : `${label} · ${gone} gone`
}

/** Accessible summary of the end state. */
export function ariaLabel(dots: Dot[]) {
  const gone = goneBy(dots, HORIZON_SEC)
  return `Of ${dots.length} similar tokens at this age, ${gone} were gone within 24 hours.`
}
