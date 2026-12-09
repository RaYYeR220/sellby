import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { address } from '@solana/kit'
import { useState } from 'react'
import { Linking, StyleSheet, Text, View } from 'react-native'

import { api, ApiError, getSession, setSession } from '@/api/client'
import type { Commitment } from '@/api/contract'
import { registerForAlarms } from '@/features/push/push'
import { useGetPrimarySkrDomain } from '@/features/seeker/use-primary-skr-domain'
import { useSellbyWallet } from '@/features/sellby/use-sellby-wallet'
import { fmtClock, fmtDay, shortAddress } from '@/ui/format'
import { Button, Card, Foot, Note, Tap } from '@/ui/kit'
import { SectionTitle, TabScreen } from '@/ui/screen'
import { SignInCard } from '@/ui/sign-in-card'
import { color, SCORECARD_URL, type } from '@/ui/theme'

const COMMIT_KIND: Record<string, string> = { model: 'Model frozen', hour: 'Hourly calls' }

function SkrName({ wallet }: { wallet: string }) {
  const q = useGetPrimarySkrDomain(address(wallet))
  const name = (q.data as { domain?: string } | null | undefined)?.domain
  return (
    <Text style={type.title} numberOfLines={1}>
      {name ? name : shortAddress(wallet)}
    </Text>
  )
}

function CommitRow({ c }: { c: Commitment }) {
  const body = (
    <>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.cardTitle}>{COMMIT_KIND[c.kind] ?? c.kind}</Text>
        <Text style={type.meta}>
          {fmtDay(c.at)} · {fmtClock(c.at)}
        </Text>
      </View>
      {c.explorer ? (
        <>
          <Text style={type.small}>Solscan</Text>
          <Ionicons name="open-outline" size={14} color={color.muted} />
        </>
      ) : (
        <Text style={type.small}>Sending…</Text>
      )}
    </>
  )
  return c.explorer ? (
    <Tap
      style={styles.commit}
      onPress={() => void Linking.openURL(c.explorer!)}
      accessibilityRole="link"
      accessibilityLabel={`${COMMIT_KIND[c.kind] ?? c.kind}, ${fmtDay(c.at)}, open on Solscan`}
    >
      {body}
    </Tap>
  ) : (
    <View style={styles.commit}>{body}</View>
  )
}

export default function MeScreen() {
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
  const recentCommits = (commits.data?.items ?? []).slice(-3).reverse()

  return (
    <TabScreen title="You" sub="Your wallet, Pro, and how Sellby keeps itself honest.">
      {note ? <Note>{note}</Note> : null}

      <SectionTitle>Wallet</SectionTitle>
      {session ? (
        <Card style={{ gap: 14 }}>
          <View style={{ gap: 6 }}>
            <SkrName wallet={session.wallet} />
            <Text style={type.cardSub}>Signed in. Sellby never holds your keys or your tokens.</Text>
          </View>
          <Button
            label="Sign out"
            kind="secondary"
            onPress={() => {
              setSession(null)
              setS(null)
              void wallet.disconnect()
            }}
          />
        </Card>
      ) : (
        <SignInCard
          text="Sign in to keep a ledger of your passes and get exit alarms. Checking tokens works without it."
          onSignedIn={() => setS(getSession())}
        />
      )}

      {session ? (
        <>
          <SectionTitle>Pro</SectionTitle>
          <Card style={{ gap: 14 }}>
            {pro?.active ? (
              <View style={{ gap: 4 }}>
                <Text style={type.cardTitle}>Pro is on</Text>
                <Text style={type.cardSub}>
                  {pro.via === 'sgt'
                    ? 'This wallet holds a Seeker Genesis Token.'
                    : `Until ${fmtDay(pro.until!)}, paid in SKR.`}{' '}
                  You can watch everything you hold.
                </Text>
              </View>
            ) : (
              <>
                <Text style={type.body}>
                  Free accounts watch 3 tokens. Pro watches everything you hold. Seeker Genesis Token holders get it
                  free; anyone can unlock 30 days for 500 SKR.
                </Text>
                <Button
                  label="Unlock with 500 SKR"
                  busy={busy === 'pro'}
                  onPress={() =>
                    void run('pro', async () => {
                      await wallet.buyPro()
                      await me.refetch()
                      setNote('Pro is on for 30 days.')
                    })
                  }
                />
                <Text style={type.small}>
                  Checked on Solana before it switches on. A Genesis Token only exists on a Seeker phone.
                </Text>
              </>
            )}
          </Card>

          <SectionTitle>Exit alarms</SectionTitle>
          <Card style={{ gap: 14 }}>
            <Text style={type.body}>
              Sellby sends an exit check the moment a token you watch starts draining. Pick which ones on Holdings.
            </Text>
            <Button
              label="Turn on notifications"
              kind="secondary"
              busy={busy === 'push'}
              onPress={() =>
                void run('push', async () => {
                  const r = await registerForAlarms()
                  setNote(
                    r === 'denied'
                      ? 'Notifications are off for Sellby in Android settings. Turn them on there to get exit checks.'
                      : 'Notifications are on for the tokens you watch.',
                  )
                })
              }
            />
          </Card>
        </>
      ) : null}

      <SectionTitle>How honest is it?</SectionTitle>
      <Card style={{ gap: 14 }}>
        <Text style={type.body}>
          Sellby’s model was frozen and its fingerprint written to Solana before the test window opened. Every hour, a
          fingerprint of every call it made goes on chain too, a day before anyone knows how those tokens end up.
        </Text>
        {recentCommits.length ? (
          <View>
            {recentCommits.map((c) => (
              <CommitRow key={c.payload} c={c} />
            ))}
          </View>
        ) : null}
        <Button
          label="Open the scorecard"
          kind="secondary"
          trailingIcon="open-outline"
          onPress={() => void Linking.openURL(SCORECARD_URL)}
        />
      </Card>

      <View style={{ marginTop: 2 }}>
        <Foot right="Not financial advice" />
      </View>
    </TabScreen>
  )
}

const styles = StyleSheet.create({
  commit: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.hair,
    marginHorizontal: -18,
    paddingHorizontal: 18,
  },
})
