import { getBase58Decoder, getBase64Decoder, getBase64Encoder, getTransactionDecoder } from '@solana/kit'
import { useMobileWallet, type SignInPayload } from '@wallet-ui/react-native-kit'
import { useCallback } from 'react'

import { api, getSession, setSession } from '@/api/client'
import type { SessionResponse } from '@/api/contract'

const b64 = (bytes: Uint8Array) => getBase64Decoder().decode(bytes)

/** The exact text the server checks for a pass (server/src/chain/pass.ts). */
export function passMessage(mint: string, priceUsd: number, atIso: string): string {
  return `Sellby pass\nmint: ${mint}\nprice: ${priceUsd}\nat: ${atIso}`
}

/** MWA returns either the bare 64-byte signature or the message with the signature appended. */
export function signatureFromSignedPayload(signed: Uint8Array, message: Uint8Array): Uint8Array {
  if (signed.length === 64) return signed
  if (signed.length === message.length + 64) return signed.slice(message.length)
  return signed.slice(signed.length - 64)
}

export function useSellbyWallet() {
  const wallet = useMobileWallet()

  /** Sign-In With Solana against a server-issued nonce, then store the session. */
  const signIn = useCallback(async (): Promise<SessionResponse> => {
    const payload = await api.siwsPayload()
    const out = await wallet.signIn(payload as unknown as SignInPayload)
    const res = await api.siws(payload, {
      publicKey: String(out.account.address),
      signedMessage: b64(out.signedMessage),
      signature: b64(out.signature),
    })
    setSession({ token: res.session, wallet: res.wallet })
    return res
  }, [wallet])

  const ensureSession = useCallback(async () => getSession() ?? (await signIn()), [signIn])

  /** Signs the pass message with the wallet and records it. */
  const pass = useCallback(
    async (mint: string, priceUsd: number) => {
      await ensureSession()
      const message = passMessage(mint, priceUsd, new Date().toISOString())
      const bytes = new TextEncoder().encode(message)
      const signed = await wallet.signMessages(bytes)
      const sig = getBase58Decoder().decode(signatureFromSignedPayload(signed, bytes))
      return api.pass(mint, message, sig)
    },
    [ensureSession, wallet],
  )

  /** Signs and sends a server-built transaction (Jupiter swap or SKR invoice); returns the base58 signature. */
  const signAndSendBase64 = useCallback(
    async (txBase64: string): Promise<string> => {
      const tx = getTransactionDecoder().decode(getBase64Encoder().encode(txBase64))
      const sig = await wallet.signAndSendTransaction(tx, 0n)
      return typeof sig === 'string' ? sig : getBase58Decoder().decode(sig as unknown as Uint8Array)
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

  return { ...wallet, signIn, ensureSession, pass, swap, buyPro }
}
