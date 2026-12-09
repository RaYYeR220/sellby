import { storage } from '@/api/client'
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
  // Required here, not at the top: the widget reads this module, so a static import would be circular.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ;(require('@/widget/task-handler') as typeof import('@/widget/task-handler')).refreshWidget()
}
