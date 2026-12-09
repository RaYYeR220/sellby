import { useQuery } from '@tanstack/react-query'
import { router, useFocusEffect } from 'expo-router'
import * as Sharing from 'expo-sharing'
import { useCallback, useRef, useState, type ComponentRef } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { captureRef } from 'react-native-view-shot'

import { api, ApiError, getSession, storage } from '@/api/client'
import { recentChecks } from '@/features/recent/recent'
import { MicroHundred } from '@/features/survival/hundred'
import { fmtDay, fmtPrice, fmtUsd } from '@/ui/format'
import { Button, Card } from '@/ui/kit'
import { ScreenHeader, SectionTitle } from '@/ui/screen'
import { color, font, LABEL_TEXT, objectColors, radius, space, tnum, type } from '@/ui/theme'

export default function LedgerScreen() {
  const insets = useSafeAreaInsets()
  const [signedIn, setSignedIn] = useState(Boolean(getSession()))
  const shareRef = useRef<ComponentRef<typeof View>>(null)
  const q = useQuery({ queryKey: ['ledger'], queryFn: api.ledger, enabled: signedIn })

  useFocusEffect(
    useCallback(() => {
      const s = Boolean(getSession())
      setSignedIn(s)
      if (s) void q.refetch()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  )

  const d = q.data
  if (d) storage.set('ledgerTotals', JSON.stringify({ avoided: d.avoidedUsd, missed: d.missedUsd, n: d.entries.length }))
  const local = recentChecks()

  async function share() {
    if (!shareRef.current) return
    const uri = await captureRef(shareRef, { format: 'png', quality: 1 })
    await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share your Sellby ledger' })
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingHorizontal: space(6), paddingTop: insets.top + space(2), paddingBottom: space(10), gap: space(3) }}>
      <ScreenHeader title="Ledger" sub="What passing saved you, and what it cost you. Both count." />

      {!signedIn ? (
        <Card style={{ gap: space(2) }}>
          <Text style={type.body}>Every time you tap Pass, your wallet signs the price you walked away from. Sign in on any token's verdict to start your ledger.</Text>
        </Card>
      ) : null}

      {signedIn ? (
        <>
          <View ref={shareRef} collapsable={false} style={{ backgroundColor: color.ground, gap: space(2) }}>
            <View style={styles.totals}>
              <Card style={styles.total}>
                <Text style={styles.totalCap}>Avoided</Text>
                <Text style={styles.totalNum}>{d ? fmtUsd(d.avoidedUsd) : '—'}</Text>
                <Text style={styles.totalSub}>Passed, then it fell</Text>
              </Card>
              <Card style={styles.total}>
                <Text style={styles.totalCap}>Missed</Text>
                <Text style={styles.totalNum}>{d ? fmtUsd(d.missedUsd) : '—'}</Text>
                <Text style={styles.totalSub}>Passed, then it rose</Text>
              </Card>
            </View>
            <Text style={[styles.src, { marginHorizontal: 4 }]}>As if you had put ${d?.stakeUsd ?? 20} into each token you passed · prices by CoinGecko API</Text>
          </View>

          {q.isError ? (
            <Card style={{ gap: space(3) }}>
              <Text style={type.body}>{q.error instanceof ApiError ? (q.error.hint ?? q.error.code) : 'Could not load the ledger.'}</Text>
              <Button label="Try again" kind="secondary" onPress={() => void q.refetch()} />
            </Card>
          ) : null}

          {d && d.entries.length ? (
            <>
              <SectionTitle>Passes</SectionTitle>
              <Card style={{ paddingVertical: 0, paddingHorizontal: 16 }}>
                {d.entries.map((e, i) => {
                  const lc = local.find((r) => r.mint === e.mint)
                  const amount = e.changePct === null ? null : (d.stakeUsd * Math.abs(e.changePct)) / 100
                  const outcomeLabel = e.outcome === 'avoided' ? 'Avoided' : e.outcome === 'missed' ? 'Missed' : e.outcome === 'flat' ? 'About flat' : 'No price yet'
                  return (
                    <Pressable
                      key={e.id}
                      style={[styles.row, i > 0 && styles.rowDivider]}
                      onPress={() => router.push({ pathname: '/verdict/[mint]', params: { mint: e.mint } })}
                      accessibilityRole="button"
                    >
                      {lc?.neighbors.length ? <MicroHundred neighbors={lc.neighbors} seed={e.mint} colors={objectColors} size={32} /> : <View style={styles.microEmpty} />}
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text style={styles.sym} numberOfLines={1}>
                          ${e.symbol ?? lc?.symbol ?? `${e.mint.slice(0, 4)}…`}
                        </Text>
                        <Text style={styles.small} numberOfLines={1}>
                          Passed {fmtDay(e.at)} at {fmtPrice(e.priceUsd)}
                          {lc ? ` · ${LABEL_TEXT[lc.label]}` : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <Text style={styles.small}>{outcomeLabel}</Text>
                        <Text style={styles.amount}>{amount === null || e.outcome === 'flat' ? '—' : fmtUsd(amount)}</Text>
                      </View>
                    </Pressable>
                  )
                })}
              </Card>
              <Button label="Share my ledger" kind="secondary" onPress={() => void share()} />
            </>
          ) : null}

          {d && !d.entries.length ? <Text style={[type.body, { color: color.muted, marginHorizontal: 4 }]}>No passes yet. Check a token and tap Pass.</Text> : null}
        </>
      ) : null}

      <View style={styles.foot}>
        <Text style={styles.src}>Every pass is signed by your wallet</Text>
        <Text style={styles.src}>Data by CoinGecko API</Text>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  totals: { flexDirection: 'row', gap: 10 },
  total: { flex: 1, paddingVertical: 16, paddingHorizontal: 16, gap: 4 },
  totalCap: { fontFamily: font.ui, fontSize: 13, color: color.muted },
  totalNum: { fontFamily: font.uiSemi, fontSize: 34, lineHeight: 38, letterSpacing: -1.2, color: color.ink, ...tnum },
  totalSub: { fontFamily: font.ui, fontSize: 12.5, lineHeight: 16, color: color.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hair2 },
  microEmpty: { width: 32, height: 32, borderRadius: 8, backgroundColor: color.back2 },
  sym: { fontFamily: font.uiSemi, fontSize: 16, color: color.ink },
  small: { fontFamily: font.ui, fontSize: 12.5, lineHeight: 16, color: color.muted, ...tnum },
  amount: { fontFamily: font.uiSemi, fontSize: 16, color: color.ink, ...tnum },
  src: { fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.muted },
  foot: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, paddingTop: space(3) },
})
