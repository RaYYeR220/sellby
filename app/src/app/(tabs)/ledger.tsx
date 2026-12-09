import { useQuery } from '@tanstack/react-query'
import * as Sharing from 'expo-sharing'
import { useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState, type ComponentRef } from 'react'
import { FlatList, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { captureRef } from 'react-native-view-shot'

import { api, ApiError, getSession, storage } from '@/api/client'
import { Attribution, Button, Card, Hairline } from '@/ui/kit'
import { color, font, space, tnum, type } from '@/ui/theme'

const usd = (v: number) => `$${v.toFixed(v >= 100 ? 0 : 2)}`

export default function LedgerScreen() {
  const insets = useSafeAreaInsets()
  const [signedIn, setSignedIn] = useState(Boolean(getSession()))
  const card = useRef<ComponentRef<typeof View>>(null)
  const q = useQuery({ queryKey: ['ledger'], queryFn: api.ledger, enabled: signedIn })

  useFocusEffect(
    useCallback(() => {
      setSignedIn(Boolean(getSession()))
      if (getSession()) void q.refetch()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  )

  // keep the home-screen widget's numbers in sync
  if (q.data) storage.set('ledgerTotals', JSON.stringify({ avoided: q.data.avoidedUsd, missed: q.data.missedUsd, n: q.data.entries.length }))

  async function share() {
    if (!card.current) return
    const uri = await captureRef(card, { format: 'png', quality: 1 })
    await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share your Sellby ledger' })
  }

  if (!signedIn) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + space(6), padding: space(4) }]}>
        <Card style={{ gap: space(2) }}>
          <Text style={type.title}>Your passes</Text>
          <Text style={type.body}>Every time you tap Pass, your wallet signs the price you walked away from. This page keeps score, both ways.</Text>
        </Card>
      </View>
    )
  }

  const d = q.data
  return (
    <View style={[styles.screen, { paddingTop: insets.top + space(4) }]}>
      <FlatList
        data={d?.entries ?? []}
        keyExtractor={(e) => String(e.id)}
        contentContainerStyle={{ padding: space(4) }}
        refreshing={q.isFetching}
        onRefresh={() => void q.refetch()}
        ListHeaderComponent={
          <View style={{ gap: space(3), marginBottom: space(4) }}>
            <View ref={card} collapsable={false} style={styles.shareCard}>
              <Text style={type.small}>If you had put ${d?.stakeUsd ?? 50} into each token you passed</Text>
              <View style={{ flexDirection: 'row', gap: space(4) }}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.label, tnum]}>{d ? usd(d.avoidedUsd) : '—'}</Text>
                  <Text style={type.body}>losses avoided</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[type.label, tnum]}>{d ? usd(d.missedUsd) : '—'}</Text>
                  <Text style={type.body}>gains missed</Text>
                </View>
              </View>
              <Text style={type.small}>
                {d ? `${d.entries.length} passes, each signed by your wallet` : ''} · Data by CoinGecko API
              </Text>
            </View>
            {d && d.entries.length > 0 ? <Button label="Share" kind="secondary" onPress={() => void share()} /> : null}
            {q.isError ? (
              <Card>
                <Text style={type.body}>{q.error instanceof ApiError ? (q.error.hint ?? q.error.code) : 'Could not load the ledger.'}</Text>
              </Card>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={Hairline}
        ListEmptyComponent={q.isSuccess ? <Text style={type.body}>No passes yet. Check a token and tap Pass.</Text> : undefined}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontFamily: font.uiSemi }]}>${item.symbol ?? `${item.mint.slice(0, 4)}…`}</Text>
              <Text style={type.small}>passed {new Date(item.at).toLocaleDateString()}</Text>
            </View>
            <Text style={[type.num, { fontSize: 17 }]}>
              {item.changePct === null ? '—' : `${item.changePct > 0 ? '+' : ''}${Math.round(item.changePct)}%`}
            </Text>
          </View>
        )}
        ListFooterComponent={<Attribution />}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  shareCard: { backgroundColor: color.card, borderRadius: 24, padding: space(5), gap: space(3) },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
})
