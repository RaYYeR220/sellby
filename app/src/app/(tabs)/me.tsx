import { useQuery } from '@tanstack/react-query'
import { address } from '@solana/kit'
import { useState } from 'react'
import { Linking, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api, ApiError, getSession, setSession } from '@/api/client'
import { registerForAlarms } from '@/features/push/push'
import { useGetPrimarySkrDomain } from '@/features/seeker/use-primary-skr-domain'
import { useSellbyWallet } from '@/features/sellby/use-sellby-wallet'
import { Attribution, Button, Card, Hairline } from '@/ui/kit'
import { color, font, space, type } from '@/ui/theme'

function SkrName({ wallet }: { wallet: string }) {
  const q = useGetPrimarySkrDomain(address(wallet))
  const name = (q.data as { domain?: string } | null | undefined)?.domain
  return <Text style={type.title}>{name ? name : `${wallet.slice(0, 4)}…${wallet.slice(-4)}`}</Text>
}

export default function MeScreen() {
  const insets = useSafeAreaInsets()
  const wallet = useSellbyWallet()
  const [session, setS] = useState(getSession())
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const me = useQuery({ queryKey: ['me', session?.wallet], queryFn: api.me, enabled: Boolean(session) })
  const commits = useQuery({ queryKey: ['commitments'], queryFn: api.commitments })

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key)
    setNote(null)
    try {
      await fn()
    } catch (e) {
      setNote(e instanceof ApiError ? (e.hint ?? e.code) : e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }

  const pro = me.data?.pro
  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.ground }} contentContainerStyle={{ padding: space(4), paddingTop: insets.top + space(4), gap: space(3) }}>
      <Text style={[type.label, { fontSize: 34, lineHeight: 38 }]}>You</Text>

      <Card style={{ gap: space(3) }}>
        {session ? (
          <>
            <SkrName wallet={session.wallet} />
            <Text style={type.small}>Signed in with your wallet. Sellby never holds your keys or your tokens.</Text>
            <Button
              label="Sign out"
              kind="secondary"
              onPress={() => {
                setSession(null)
                setS(null)
                void wallet.disconnect()
              }}
            />
          </>
        ) : (
          <>
            <Text style={type.title}>Not signed in</Text>
            <Text style={type.body}>Sign in to keep a ledger of your passes and get exit alarms. Checking tokens works without it.</Text>
            <Button
              label="Connect wallet"
              kind="ink"
              busy={busy === 'in'}
              onPress={() =>
                void run('in', async () => {
                  await wallet.signIn()
                  setS(getSession())
                })
              }
            />
          </>
        )}
      </Card>

      {session ? (
        <Card style={{ gap: space(3) }}>
          <Text style={type.title}>Pro</Text>
          {pro?.active ? (
            <Text style={type.body}>
              {pro.via === 'sgt' ? 'On, because this wallet holds a Seeker Genesis Token.' : `On until ${new Date(pro.until!).toLocaleDateString()}, paid in SKR.`}
            </Text>
          ) : (
            <>
              <Text style={type.body}>Free accounts watch 3 tokens. Pro watches as many as you hold. Seeker Genesis Token holders get it free; everyone else can unlock 30 days for 500 SKR.</Text>
              <Button
                label="Unlock with 500 SKR"
                kind="primary"
                busy={busy === 'pro'}
                onPress={() =>
                  void run('pro', async () => {
                    await wallet.buyPro()
                    await me.refetch()
                    setNote('Pro is on for 30 days.')
                  })
                }
              />
              <Text style={type.small}>Verified on Solana mainnet before it switches on. Seeker perks need a Seeker: an emulator can't hold a Genesis Token.</Text>
            </>
          )}
          <Hairline />
          <Button
            label="Turn on exit alarms"
            kind="secondary"
            busy={busy === 'push'}
            onPress={() =>
              void run('push', async () => {
                const r = await registerForAlarms()
                setNote(r === 'denied' ? 'Notifications are off for Sellby in Android settings.' : 'Alarms are on for the tokens you watch.')
              })
            }
          />
        </Card>
      ) : null}

      {note ? (
        <Card style={{ backgroundColor: color.lime }}>
          <Text style={type.body}>{note}</Text>
        </Card>
      ) : null}

      <Card style={{ gap: space(2) }}>
        <Text style={type.title}>How honest is it?</Text>
        <Text style={type.body}>
          Sellby's model was frozen and its fingerprint written to Solana before the test window opened. Every hour, a fingerprint of every call it made goes on chain too, a day before anyone knows how those tokens end up.
        </Text>
        {(commits.data?.items ?? []).slice(-3).map((c) => (
          <Text key={c.payload} style={[type.small, { fontFamily: font.ui }]} onPress={() => c.explorer && void Linking.openURL(c.explorer)}>
            {c.kind} · {c.at.slice(0, 16).replace('T', ' ')} {c.explorer ? '→ Solscan' : '(pending)'}
          </Text>
        ))}
        <Button label="Open the scorecard" kind="secondary" onPress={() => void Linking.openURL('https://sellby.vercel.app/scorecard')} />
      </Card>

      <View>
        <Attribution extra="Sellby is not financial advice" />
      </View>
    </ScrollView>
  )
}
