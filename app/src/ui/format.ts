const SUB = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉']

/** $0.0₅5062 style: zeros after the decimal point collapse into a subscript count, 4 significant digits. */
export function fmtPrice(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—'
  if (p >= 1000) return `$${p.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
  if (p >= 1) return `$${p.toFixed(2)}`
  if (p >= 0.001) return `$${p.toFixed(4)}`
  if (p <= 0) return '$0'
  const zeros = -Math.floor(Math.log10(p)) - 1
  const sig = Math.round(p * 10 ** (zeros + 4))
  const subs = String(zeros)
    .split('')
    .map((d) => SUB[Number(d)])
    .join('')
  return `$0.0${subs}${sig}`
}

/** Money in the app: $96.40 under a hundred, $5,229 under ten thousand, then $12.4k / $1.2M. */
export function fmtUsd(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  const a = Math.abs(v)
  const s = v < 0 ? '−' : ''
  if (a === 0) return '$0'
  if (a < 0.005) return `${s}<$0.01`
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`
  if (a >= 1e4) return `${s}$${(a / 1e3).toFixed(1)}k`
  if (a >= 100) return `${s}$${Math.round(a).toLocaleString('en-US')}`
  return `${s}$${a.toFixed(2)}`
}

/** The server's compact form ($5.2k, $69, $0.01), so a reason's big number reads exactly like its sentence. */
export function fmtUsdShort(v: number): string {
  const a = Math.abs(v)
  const s = v < 0 ? '−' : ''
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(1)}k`
  if (a >= 1) return `${s}$${a.toFixed(0)}`
  return `${s}$${a.toFixed(2)}`
}

/** 1,984 */
export function fmtCount(n: number): string {
  return Math.round(n).toLocaleString('en-US')
}

export function fmtAge(sec: number): string {
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} min old`
  if (sec < 86400) return `${Math.round(sec / 3600)} h old`
  if (sec < 86400 * 365) return `${Math.round(sec / 86400)} d old`
  return `${Math.floor(sec / (86400 * 365))} yr old`
}

/** "3 hours", "40 minutes", "2 days". */
export function fmtDuration(sec: number): string {
  if (sec < 3600) {
    const m = Math.max(1, Math.round(sec / 60))
    return `${m} ${m === 1 ? 'minute' : 'minutes'}`
  }
  if (sec < 86400 * 2) {
    const h = Math.round(sec / 3600)
    return `${h} ${h === 1 ? 'hour' : 'hours'}`
  }
  return `${Math.round(sec / 86400)} days`
}

export function fmtClock(iso: string): string {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function fmtDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** 14:02 today, Dec 8 before that. */
export function fmtWhen(iso: string): string {
  const d = new Date(iso)
  return d.toDateString() === new Date().toDateString() ? fmtClock(iso) : fmtDay(iso)
}

export function shortAddress(a: string): string {
  return a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a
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

/** Splits "…were gone within 3 hours." / "…were still trading a day later." so the key phrase carries the lime mark. */
export function splitHeadline(h: string): { before: string; mark: string | null; after: string } {
  const m = /^(.*within )(.+?)(\.)$/.exec(h) ?? /^(.* were )(still trading a day later)(\.)$/.exec(h)
  return m ? { before: m[1]!, mark: m[2]!, after: m[3]! } : { before: h, mark: null, after: '' }
}
