import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'

import { ApiError } from '@/api/client'
import type { SessionResponse } from '@/api/contract'
import { Button } from '@/ui/kit'
import { color, font, space } from '@/ui/theme'

import { seekerAvailability, useSellbyWallet, type WalletPath } from './use-sellby-wallet'

/**
 * Sign-in entry: on a Seeker, the native "Sign in with Seeker" button goes straight to the device's own wallet;
 * everywhere else (and as a fallback on a Seeker) any Mobile Wallet Adapter wallet works.
 */
export function ConnectButtons({ onSignedIn }: { onSignedIn?: (s: SessionResponse) => void }) {
  const wallet = useSellbyWallet()
  const [certified, setCertified] = useState(false)
  const [busy, setBusy] = useState<WalletPath | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void seekerAvailability().then((a) => setCertified(a === 'certified'))
  }, [])

  async function go(path: WalletPath) {
    setBusy(path)
    setError(null)
    try {
      onSignedIn?.(await wallet.signIn(path))
    } catch (e) {
      console.warn('sign-in failed', path, e)
      setError(e instanceof ApiError ? (e.hint ?? e.code) : 'The wallet did not sign in. Nothing was shared.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <View style={{ gap: space(3) }}>
      {certified ? (
        <SeekerButton variant="sign-in" theme="light" enabled={busy === null} style={{ height: 56, width: '100%' }} onPress={() => void go('seeker')} />
      ) : null}
      <Button label={certified ? 'Use another wallet' : 'Connect wallet'} kind={certified ? 'secondary' : 'ink'} busy={busy === 'mwa'} onPress={() => void go('mwa')} />
      {error ? <Text style={{ fontFamily: font.uiRegular, fontSize: 13, lineHeight: 18, color: color.muted }}>{error}</Text> : null}
      <Text style={{ fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.muted }}>
        Signing in costs nothing and moves no funds. It proves the wallet is yours.
      </Text>
    </View>
  )
}

/** The native Seeker button, required lazily so builds without the module still render. */
function SeekerButton(props: Record<string, unknown>) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { SeekerConnectButton } = require('@solana-mobile/seeker-connect-react-native')
  return <SeekerConnectButton {...props} />
}
