import { storage } from '@/api/client'
import { recentChecks } from '@/features/recent/recent'
import { cohort } from '@/features/survival/survival'

export interface WidgetData {
  avoidedUsd: number | null
  missedUsd: number | null
  passes: number
  lastCheck: { symbol: string; label: string; dotsSvg: string } | null
  lastAlarm: { title: string; body: string; at: string } | null
}

const INK = '#1a1916'

/** The frozen end state of a verdict's dots as an SVG string (survivors sized by liquidity, the dead as specks). */
export function dotsSvg(neighbors: Parameters<typeof cohort>[0], seed: string, size = 120): string {
  const dots = cohort(neighbors, seed)
  const P = size / 10
  const circles = dots
    .map((d) => {
      const x = P * ((d.seat % 10) + 0.5)
      const y = P * (Math.floor(d.seat / 10) + 0.5)
      const alive = d.tau === Infinity
      const r = alive ? P * (0.1 + 0.36 * d.size) : 1.1 * (P / 36.4) * 3
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="${INK}" fill-opacity="${alive ? 1 : 0.42}"/>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${circles}</svg>`
}

const LABELS: Record<string, string> = {
  likely_dead: 'Likely dead',
  coin_flip: 'Coin flip',
  holding_up: 'Holding up',
  established: 'Established',
  unrated: 'Not rated yet',
}

export function readWidgetData(): WidgetData {
  const totals = storage.getString('ledgerTotals')
  const t = totals ? (JSON.parse(totals) as { avoided: number; missed: number; n: number }) : null
  const last = recentChecks().find((r) => r.neighbors.length > 0) ?? recentChecks()[0] ?? null
  const alarmRaw = storage.getString('lastAlarm')
  return {
    avoidedUsd: t?.avoided ?? null,
    missedUsd: t?.missed ?? null,
    passes: t?.n ?? 0,
    lastCheck: last ? { symbol: last.symbol, label: LABELS[last.label] ?? '', dotsSvg: last.neighbors.length ? dotsSvg(last.neighbors, last.mint) : '' } : null,
    lastAlarm: alarmRaw ? (JSON.parse(alarmRaw) as WidgetData['lastAlarm']) : null,
  }
}

export function rememberAlarm(title: string, body: string) {
  storage.set('lastAlarm', JSON.stringify({ title, body, at: new Date().toISOString() }))
}
