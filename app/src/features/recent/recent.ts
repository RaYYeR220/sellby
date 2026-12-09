import { storage } from '@/api/client'
import { refreshWidget } from '@/widget/task-handler'
import type { Verdict } from '@/api/contract'

export interface RecentCheck {
  mint: string
  pool: string
  symbol: string
  label: Verdict['label']
  neighbors: Verdict['neighbors']
  priceUsd: number | null
  at: string
}

const KEY = 'recentChecks'

export function recentChecks(): RecentCheck[] {
  const raw = storage.getString(KEY)
  return raw ? (JSON.parse(raw) as RecentCheck[]) : []
}

export function rememberCheck(v: Verdict) {
  const item: RecentCheck = {
    mint: v.mint,
    pool: v.pool,
    symbol: v.symbol,
    label: v.label,
    neighbors: v.neighbors,
    priceUsd: v.priceUsd,
    at: v.createdAt,
  }
  const next = [item, ...recentChecks().filter((r) => r.mint !== v.mint)].slice(0, 20)
  storage.set(KEY, JSON.stringify(next))
  refreshWidget()
}
