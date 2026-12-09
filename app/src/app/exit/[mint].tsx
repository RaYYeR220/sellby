import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api, ApiError } from '@/api/client'
import { useSellbyWallet } from '@/features/sellby/use-sellby-wallet'
import { Button, Card, ErrorNote, Foot, LoadingNote, Note, TopBar } from '@/ui/kit'
import { color, LABEL_TEXT, layout, type } from '@/ui/theme'
import { ExitCard, ReasonCard, SellByLine, TokenHeader } from '@/ui/verdict-parts'

/** Opened from an exit alarm: the fresh verdict and a one-tap sell of the whole position. */
export default function ExitScreen() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const insets = useSafeAreaInsets()
  const wallet = useSellbyWallet()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const q = useQuery({ queryKey: ['verdict', mint, undefined], queryFn: () => api.verdict(mint!) })
  const v = q.data?.status === 'ok' ? q.data.verdict : null

  async function sellAll() {
    setBusy(true)
    setNote(null)
    try {
      const { built, signature } = await wallet.swap({ mint: mint!, side: 'sell', fraction: 1 })
      setNote(`Sold. The price moved ${built.priceImpactPct.toFixed(1)}% on the way out.`)
      void Linking.openURL(`https://solscan.io/tx/${signature}`)
    } catch (e) {
      setNote(e instanceof ApiError ? (e.hint ?? e.code) : 'The sale was not sent. Nothing left your wallet.')
    } finally {
      setBusy(false)
    }
  }

  const actionsHeight = 56 + 16 + insets.bottom + 12

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <TopBar title="Exit check" />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: actionsHeight + 24 }]}>
        {v ? (
          <>
            <Card style={styles.hero}>
              <TokenHeader v={v} />
              <Text style={[type.label, { marginTop: 18 }]} accessibilityRole="header">
                {LABEL_TEXT[v.label]}
              </Text>
              <View style={styles.sellbyWrap}>
                <SellByLine headline={v.headline} />
              </View>
            </Card>
            {note ? <Note>{note}</Note> : null}
            {v.reasons.length ? <Text style={[type.sect, styles.sect]}>Why now</Text> : null}
            {v.reasons.slice(0, 3).map((r) => (
              <ReasonCard key={r.id} v={v} r={r} />
            ))}
            <ExitCard v={v} />
            <Foot />
          </>
        ) : q.isLoading ? (
          <LoadingNote text="Reading CoinGecko…" />
        ) : (
          <ErrorNote
            message={
              q.data?.status === 'not_indexed'
                ? q.data.hint
                : q.error instanceof ApiError
                  ? (q.error.hint ?? q.error.code)
                  : 'No fresh data for this token.'
            }
            onRetry={() => void q.refetch()}
          />
        )}
      </ScrollView>

      <View style={[styles.actions, { paddingBottom: insets.bottom + 12 }]}>
        <Button label="Keep it" kind="secondary" onPress={() => router.replace('/holdings')} style={{ flex: 1 }} />
        <Button label="Sell all of it" busy={busy} disabled={!v} onPress={() => void sellAll()} style={{ flex: 1 }} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  body: { paddingHorizontal: layout.page, paddingTop: 2, gap: layout.gap },
  hero: { paddingTop: 18, paddingHorizontal: layout.card, paddingBottom: 22 },
  sellbyWrap: { marginTop: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hair2 },
  sect: { marginTop: 10, marginHorizontal: 4 },
  actions: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: layout.page,
    paddingTop: 16,
    backgroundImage: `linear-gradient(to bottom, ${color.ground}00 0px, ${color.ground} 18px)`,
  },
})
