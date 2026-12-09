import { router } from 'expo-router'

import { api } from '@/api/client'
import type { Resolution } from '@/api/contract'

/** Resolves shared/pasted/scanned text and routes to the verdict, the clone picker, or returns a hint to show. */
export async function openFromText(text: string): Promise<string | null> {
  const r: Resolution = await api.resolve(text)
  if (r.status === 'ok') {
    router.push({ pathname: '/verdict/[mint]', params: { mint: r.mint, pool: r.pool } })
    return null
  }
  if (r.status === 'choose') {
    router.push({ pathname: '/choose', params: { data: JSON.stringify(r) } })
    return null
  }
  return r.hint
}

/** Cheap client-side check so the clipboard chip only appears for things that look like a token. */
export function looksLikeToken(text: string): boolean {
  return /[1-9A-HJ-NP-Za-km-z]{32,44}/.test(text) || /\$[A-Za-z][A-Za-z0-9]{1,14}\b/.test(text) || /(pump\.fun|dexscreener|geckoterminal|birdeye|jup\.ag|solscan|gmgn)/i.test(text)
}
