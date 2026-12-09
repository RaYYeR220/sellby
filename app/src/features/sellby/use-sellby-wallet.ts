import { getBase58Decoder, getBase64Decoder, getBase64Encoder, getTransactionDecoder } from '@solana/kit'
import type { SeekerConnect as SeekerConnectApi } from '@solana-mobile/seeker-connect-react-native'
import { useMobileWallet, type SignInPayload } from '@wallet-ui/react-native-kit'
import { useCallback } from 'react'

import { api, getSession, setSession, storage } from '@/api/client'
import type { SessionResponse } from '@/api/contract'
import { SELLBY_IDENTITY } from '@/features/core/sellby-providers'

const b64 = (bytes: Uint8Array) => getBase64Decoder().decode(bytes)
const b58 = (bytes: Uint8Array) => getBase58Decoder().decode(bytes)

/**
 * Mobile Wallet Adapter returns sign-in results as base64 text, and @wallet-ui hands that text over as its UTF-8 bytes.
 * Returns the base64 the server expects whether the bytes are that text or the raw value.
 */
export function walletBytesToBase64(bytes: Uint8Array): string {
  const text = new TextDecoder().decode(bytes)
  if (text.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(text)) return text
  return b64(bytes)
}

/** How the user connected: the Seeker's own wallet through Seeker Connect, or any wallet through Mobile Wallet Adapter. */
export type WalletPath = 'seeker' | 'mwa'

export function walletPath(): WalletPath {
  return storage.getString('walletPath') === 'seeker' ? 'seeker' : 'mwa'
}

/** Loaded lazily: builds without the native module (older dev builds) still run, just without the Seeker path. */
function seekerModule(): typeof SeekerConnectApi {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('@solana-mobile/seeker-connect-react-native').SeekerConnect
}

let seekerConfigured: Promise<void> | null = null
export function configureSeeker(): Promise<void> {
  const SeekerConnect = seekerModule()
  seekerConfigured ??= SeekerConnect.configure({
    identity: { name: SELLBY_IDENTITY.name ?? 'Sellby', uri: SELLBY_IDENTITY.uri!, icon: 'favicon.png' },
    chain: 'solana:mainnet',
  }).catch((e) => {
    seekerConfigured = null
    throw e
  })
  return seekerConfigured
}

/** 'certified' on a Seeker (its own wallet answers directly), 'other' when another MWA wallet is installed, 'none' otherwise. */
export async function seekerAvailability() {
  try {
    await configureSeeker()
    return await seekerModule().walletAvailability()
  } catch {
    return 'none' as const
  }
}

/** The exact text the server checks for a pass (server/src/chain/pass.ts). */
export function passMessage(mint: string, priceUsd: number, atIso: string): string {
  return `Sellby pass\nmint: ${mint}\nprice: ${priceUsd}\nat: ${atIso}`
}

/** Wallets return either the bare 64-byte signature or the message with the signature appended. */
export function signatureFromSignedPayload(signed: Uint8Array, message: Uint8Array): Uint8Array {
  if (signed.length === 64) return signed
  if (signed.length === message.length + 64) return signed.slice(message.length)
  return signed.slice(signed.length - 64)
}

export function useSellbyWallet() {
  const wallet = useMobileWallet()

  /** Sign-In With Solana against a server-issued nonce, then store the session. */
  const signIn = useCallback(
    async (path: WalletPath = 'mwa'): Promise<SessionResponse> => {
      const payload = await api.siwsPayload()
      let result: { publicKey: string; signedMessage: string; signature: string }
      if (path === 'seeker') {
        await configureSeeker()
        const out = await seekerModule().signIn(payload)
        result = { publicKey: out.address, signedMessage: b64(out.signedMessage), signature: b64(out.signature) }
      } else {
        const out = await wallet.signIn(payload as unknown as SignInPayload)
        result = { publicKey: String(out.account.address), signedMessage: walletBytesToBase64(out.signedMessage), signature: walletBytesToBase64(out.signature) }
      }
      const res = await api.siws(payload, result)
      setSession({ token: res.session, wallet: res.wallet })
      storage.set('walletPath', path)
      return res
    },
    [wallet],
  )

  const ensureSession = useCallback(async () => getSession() ?? (await signIn(walletPath())), [signIn])

  const signMessage = useCallback(
    async (bytes: Uint8Array, address: string): Promise<Uint8Array> => {
      if (walletPath() === 'seeker') {
        await configureSeeker()
        const [signed] = await seekerModule().signMessages([address], [bytes])
        return signed!
      }
      return wallet.signMessages(bytes)
    },
    [wallet],
  )

  /** Signs the pass message with the wallet and records it. */
  const pass = useCallback(
    async (mint: string, priceUsd: number) => {
      const s = await ensureSession()
      const message = passMessage(mint, priceUsd, new Date().toISOString())
      const bytes = new TextEncoder().encode(message)
      const signed = await signMessage(bytes, 'wallet' in s ? s.wallet : '')
      return api.pass(mint, message, b58(signatureFromSignedPayload(signed, bytes)))
    },
    [ensureSession, signMessage],
  )

  /** Signs and sends a server-built transaction (Jupiter swap or SKR invoice); returns the base58 signature. */
  const signAndSendBase64 = useCallback(
    async (txBase64: string): Promise<string> => {
      const bytes = getBase64Encoder().encode(txBase64)
      if (walletPath() === 'seeker') {
        await configureSeeker()
        const [sig] = await seekerModule().signAndSendTransactions([Uint8Array.from(bytes)])
        return b58(sig!)
      }
      const tx = getTransactionDecoder().decode(bytes)
      const sig = await wallet.signAndSendTransaction(tx, 0n)
      return typeof sig === 'string' ? sig : b58(sig as unknown as Uint8Array)
    },
    [wallet],
  )

  const swap = useCallback(
    async (b: { mint: string; side: 'buy' | 'sell'; amountUsd?: number; fraction?: number }) => {
      await ensureSession()
      const built = await api.swap(b)
      const signature = await signAndSendBase64(built.txBase64)
      return { built, signature }
    },
    [ensureSession, signAndSendBase64],
  )

  const buyPro = useCallback(async () => {
    await ensureSession()
    const inv = await api.invoice()
    const signature = await signAndSendBase64(inv.txBase64)
    for (let i = 0; i < 15; i++) {
      try {
        return await api.confirmPro(inv.invoiceId, signature)
      } catch (e) {
        if (i === 14) throw e
        await new Promise((r) => setTimeout(r, 2000))
      }
    }
    throw new Error('unreachable')
  }, [ensureSession, signAndSendBase64])

  const disconnect = useCallback(async () => {
    if (walletPath() === 'seeker') await seekerModule().disconnect().catch(() => {})
    else await wallet.disconnect().catch(() => {})
    storage.remove('walletPath')
  }, [wallet])

  return { ...wallet, signIn, ensureSession, pass, swap, buyPro, disconnect }
}
