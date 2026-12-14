import Constants from 'expo-constants'
import { AppState } from 'react-native'
import { createMMKV } from 'react-native-mmkv'
import type {
  FreshLaunch,
  Commitment,
  HoldingsResponse,
  InvoiceResponse,
  LedgerResponse,
  PassEntry,
  ProStatus,
  Resolution,
  SessionResponse,
  SwapBuildResponse,
  VerdictResponse,
} from './contract'

export const API_BASE: string =
  (Constants.expoConfig?.extra as { apiBase?: string } | undefined)?.apiBase ?? 'https://34-179-213-203.sslip.io'

export const storage = createMMKV({ id: 'sellby' })

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly hint?: string,
  ) {
    super(hint ?? code)
  }
}

export function getSession(): { token: string; wallet: string } | null {
  const raw = storage.getString('session')
  return raw ? (JSON.parse(raw) as { token: string; wallet: string }) : null
}

export function setSession(s: { token: string; wallet: string } | null) {
  if (s) storage.set('session', JSON.stringify(s))
  else storage.remove('session')
}

/**
 * Resolves once the app is in the foreground, or after `maxMs`. Android refuses network to an app that is
 * still in the background, which is where Sellby is for a moment after a wallet hands control back.
 */
export function whenActive(maxMs = 3000): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(done, maxMs)
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') done()
    })
    function done() {
      clearTimeout(timer)
      sub.remove()
      resolve()
    }
  })
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function call<T>(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (init.body) headers['content-type'] = 'application/json'
  if (init.auth) {
    const s = getSession()
    if (!s) throw new ApiError(401, 'sign_in_required', 'Connect your wallet first.')
    headers.authorization = `Bearer ${s.token}`
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 45_000)
  try {
    let res: Response
    // A request that fails before reaching the server (no socket, no DNS) is retried twice; HTTP errors are not.
    for (let attempt = 0; ; attempt++) {
      await whenActive()
      try {
        res = await fetch(`${API_BASE}${path}`, { ...init, headers, signal: controller.signal })
        break
      } catch (e) {
        if (attempt >= 2 || controller.signal.aborted) throw e
        await pause(700 * (attempt + 1))
      }
    }
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok) {
      if (res.status === 401 && init.auth) setSession(null)
      throw new ApiError(res.status, String(body.error ?? res.status), body.hint ? String(body.hint) : undefined)
    }
    return body as T
  } finally {
    clearTimeout(timer)
  }
}

export const api = {
  resolve: (text: string) => call<Resolution>('/v1/resolve', { method: 'POST', body: JSON.stringify({ text }) }),
  verdict: (mint: string, pool?: string) =>
    call<VerdictResponse>(`/v1/verdict/${mint}${pool ? `?pool=${pool}` : ''}`),
  recent: () => call<{ items: unknown[] }>('/v1/recent'),
  fresh: () => call<{ items: FreshLaunch[]; attribution: string }>('/v1/fresh'),
  siwsPayload: () => call<Record<string, string>>('/v1/auth/siws-payload'),
  siws: (input: Record<string, unknown>, result: { publicKey: string; signedMessage: string; signature: string }) =>
    call<SessionResponse>('/v1/auth/siws', { method: 'POST', body: JSON.stringify({ input, result }) }),
  me: () => call<{ wallet: string; pro: ProStatus; watches: string[] }>('/v1/me', { auth: true }),
  pass: (mint: string, message: string, signature: string) =>
    call<PassEntry>('/v1/pass', { method: 'POST', auth: true, body: JSON.stringify({ mint, message, signature }) }),
  ledger: () => call<LedgerResponse>('/v1/ledger', { auth: true }),
  holdings: () => call<HoldingsResponse>('/v1/holdings', { auth: true }),
  watch: (mint: string) => call<{ watches: string[] }>(`/v1/watch/${mint}`, { method: 'PUT', auth: true }),
  unwatch: (mint: string) => call<{ watches: string[] }>(`/v1/watch/${mint}`, { method: 'DELETE', auth: true }),
  device: (token: string) => call<{ ok: true }>('/v1/device', { method: 'POST', auth: true, body: JSON.stringify({ token }) }),
  swap: (b: { mint: string; side: 'buy' | 'sell'; amountUsd?: number; fraction?: number }) =>
    call<SwapBuildResponse>('/v1/swap/build', { method: 'POST', auth: true, body: JSON.stringify(b) }),
  invoice: () => call<InvoiceResponse>('/v1/pro/invoice', { method: 'POST', auth: true }),
  confirmPro: (invoiceId: string, signature: string) =>
    call<{ pro: ProStatus }>('/v1/pro/confirm', { method: 'POST', auth: true, body: JSON.stringify({ invoiceId, signature }) }),
  commitments: () => call<{ items: Commitment[]; serverWallet: string }>('/v1/commitments'),
}
