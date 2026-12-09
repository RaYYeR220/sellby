const SUB = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉']

/** $0.0₅5062 style: zeros after the decimal point collapse into a subscript count, 4 significant digits. */
export function fmtPrice(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—'
  if (p >= 1000) return `$${p.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
  if (p >= 1) return `$${p.toFixed(2)}`
  if (p >= 0.001) return `$${p.toFixed(4)}`
  const zeros = -Math.floor(Math.log10(p)) - 1
  const sig = Math.round(p * 10 ** (zeros + 4))
  const subs = String(zeros)
    .split('')
    .map((d) => SUB[Number(d)])
    .join('')
  return `$0.0${subs}${sig}`
}

export function fmtUsd(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  const a = Math.abs(v)
  const s = v < 0 ? '−' : ''
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`
  if (a >= 1e4) return `${s}$${(a / 1e3).toFixed(1)}k`
  if (a >= 100) return `${s}$${Math.round(a).toLocaleString('en-US')}`
  return `${s}$${a.toFixed(2)}`
}

export function fmtAge(sec: number): string {
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} min old`
  if (sec < 86400) return `${Math.round(sec / 3600)} h old`
  return `${Math.round(sec / 86400)} d old`
}

export function fmtClock(iso: string): string {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function fmtDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

const DEX_NAMES: Record<string, string> = {
  pumpswap: 'PumpSwap',
  'meteora-damm-v2': 'Meteora',
  meteora: 'Meteora',
  raydium: 'Raydium',
  'raydium-clmm': 'Raydium',
  'raydium-cpmm': 'Raydium',
  orca: 'Orca',
  fluxbeam: 'FluxBeam',
}

export function dexName(id: string | undefined | null): string {
  if (!id) return ''
  return DEX_NAMES[id] ?? id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Splits "…were gone within 3 hours." so the duration can carry the lime mark. */
export function splitHeadline(h: string): { before: string; mark: string | null; after: string } {
  const m = /^(.*within )(.+?)(\.)$/.exec(h)
  return m ? { before: m[1]!, mark: m[2]!, after: m[3]! } : { before: h, mark: null, after: '' }
}
