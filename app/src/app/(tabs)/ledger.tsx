import { useQuery } from '@tanstack/react-query'
import { router, useFocusEffect } from 'expo-router'
import * as Sharing from 'expo-sharing'
import { useCallback, useRef, useState, type ComponentRef } from 'react'
import { Linking, StyleSheet, Text, View } from 'react-native'
import { captureRef } from 'react-native-view-shot'

import { api, ApiError, getSession, storage } from '@/api/client'
import { recentChecks } from '@/features/recent/recent'
import { fmtDay, fmtPrice, fmtUsd } from '@/ui/format'
import { Button, Card, ErrorNote, Foot, ListCard, ListRow, LoadingNote, Note } from '@/ui/kit'
import { SectionTitle, TabScreen } from '@/ui/screen'
import { SignInCard } from '@/ui/sign-in-card'
import { TokenMark } from '@/ui/token-mark'
import { color, font, rowLabelText, SCORECARD_URL, tnum, type } from '@/ui/theme'

const OUTCOME: Record<string, string> = {
  avoided: 'Avoided',
  missed: 'Missed',
  flat: 'About flat',
  unknown: 'No price yet',
}

export default function LedgerScreen() {
  const [signedIn, setSignedIn] = useState(Boolean(getSession()))
  const [shareNote, setShareNote] = useState<string | null>(null)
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
  if (d)
    storage.set('ledgerTotals', JSON.stringify({ avoided: d.avoidedUsd, missed: d.missedUsd, n: d.entries.length }))
  const local = recentChecks()

  async function share() {
    setShareNote(null)
    try {
      if (!shareRef.current || !(await Sharing.isAvailableAsync())) throw new Error('unavailable')
      const uri = await captureRef(shareRef, { format: 'png', quality: 1 })
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share your Sellby ledger' })
    } catch {
      setShareNote('Sharing is not available on this phone right now.')
    }
  }

  return (
    <TabScreen title="Ledger" sub="What passing saved you, and what it cost you. Both count.">
      {!signedIn ? (
        <SignInCard
          text="Every time you tap Pass, your wallet signs the price you walked away from. Sign in to start your ledger."
          onSignedIn={() => setSignedIn(true)}
        />
      ) : null}

      {signedIn && q.isLoading ? <LoadingNote text="Reading your passes…" /> : null}
      {signedIn && q.isError ? (
        <ErrorNote
          message={q.error instanceof ApiError ? (q.error.hint ?? q.error.code) : 'Could not load the ledger.'}
          onRetry={() => void q.refetch()}
        />
      ) : null}

      {signedIn && d ? (
        <>
          <View ref={shareRef} collapsable={false} style={styles.shareArea}>
            <View style={styles.totals}>
              <Card style={styles.total}>
                <Text style={styles.totalCap}>Avoided</Text>
                <Text style={styles.totalNum} numberOfLines={1} adjustsFontSizeToFit>
                  {fmtUsd(d.avoidedUsd)}
                </Text>
                <Text style={styles.totalSub}>Passed, then the price fell</Text>
              </Card>
              <Card style={styles.total}>
                <Text style={styles.totalCap}>Missed</Text>
                <Text style={styles.totalNum} numberOfLines={1} adjustsFontSizeToFit>
                  {fmtUsd(d.missedUsd)}
                </Text>
                <Text style={styles.totalSub}>Passed, then the price rose</Text>
              </Card>
            </View>
            <Text style={[type.small, styles.cap]}>
              As if you had put ${d.stakeUsd} into each token you passed. Prices by CoinGecko API.
            </Text>
          </View>

          {d.entries.length ? (
            <>
              <SectionTitle>Passes</SectionTitle>
              <ListCard>
                {d.entries.map((e, i) => {
                  const lc = local.find((r) => r.mint === e.mint)
                  const amount =
                    e.changePct === null || e.outcome === 'flat' ? null : (d.stakeUsd * Math.abs(e.changePct)) / 100
                  const symbol = e.symbol ?? lc?.symbol ?? `${e.mint.slice(0, 4)}…`
                  return (
                    <ListRow
                      key={e.id}
                      first={i === 0}
                      onPress={() => router.push({ pathname: '/verdict/[mint]', params: { mint: e.mint } })}
                      accessibilityLabel={`$${symbol}, passed ${fmtDay(e.at)}, ${OUTCOME[e.outcome]} ${amount === null ? '' : fmtUsd(amount)}`}
                    >
                      <TokenMark symbol={symbol} seed={e.mint} neighbors={lc?.neighbors} />
                      <View style={styles.rowText}>
                        <Text style={type.tk} numberOfLines={1}>
                          ${symbol}
                        </Text>
                        <Text style={type.meta} numberOfLines={1}>
                          Passed {fmtDay(e.at)} at {fmtPrice(e.priceUsd)}
                          {lc ? ` · ${rowLabelText(lc.label)}` : ''}
                        </Text>
                      </View>
                      <View style={styles.right}>
                        <Text style={type.small}>{OUTCOME[e.outcome]}</Text>
                        <Text style={styles.amount}>{amount === null ? '—' : fmtUsd(amount)}</Text>
                      </View>
                    </ListRow>
                  )
                })}
              </ListCard>
              <Button
                label="Share my ledger"
                kind="secondary"
                icon="share-outline"
                onPress={() => void share()}
                style={{ marginTop: 4 }}
              />
              {shareNote ? <Note>{shareNote}</Note> : null}
            </>
          ) : (
            <Note action={{ label: 'Check a token', onPress: () => router.navigate('/') }}>
              No passes yet. Check a token, and when you walk away from it, tap Pass.
            </Note>
          )}
        </>
      ) : null}

      <View style={{ marginTop: 2 }}>
        <Foot
          left="Every pass is signed by your wallet"
          right="Scorecard →"
          onRightPress={() => void Linking.openURL(SCORECARD_URL)}
        />
      </View>
    </TabScreen>
  )
}

const styles = StyleSheet.create({
  shareArea: { backgroundColor: color.ground, gap: 10 },
  totals: { flexDirection: 'row', gap: 10 },
  total: { flex: 1, paddingTop: 16, paddingBottom: 18 },
  totalCap: { fontFamily: font.uiSemi, fontSize: 13, lineHeight: 16, color: color.muted },
  totalNum: {
    marginTop: 12,
    fontFamily: font.uiSemi,
    fontSize: 40,
    lineHeight: 44,
    letterSpacing: -1.6,
    color: color.ink,
    ...tnum,
  },
  totalSub: { marginTop: 8, fontFamily: font.ui, fontSize: 12.5, lineHeight: 17, color: color.muted },
  cap: { marginHorizontal: 4 },
  rowText: { flex: 1, gap: 4, minWidth: 0 },
  right: { alignItems: 'flex-end', gap: 5 },
  amount: { fontFamily: font.uiSemi, fontSize: 16, lineHeight: 20, letterSpacing: -0.24, color: color.ink, ...tnum },
})
