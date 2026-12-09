import { useQuery } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api, ApiError } from '@/api/client'
import type { Reason, Verdict } from '@/api/contract'
import { rememberCheck } from '@/features/recent/recent'
import { useSellbyWallet } from '@/features/sellby/use-sellby-wallet'
import { Hundred } from '@/features/survival/hundred'
import type { Dot } from '@/features/survival/survival'
import { Button, Card, ErrorNote, Hairline } from '@/ui/kit'
import { color, font, LABEL_TEXT, objectColors, radius, space, tnum, type } from '@/ui/theme'

const BUY_PRESETS = [5, 20, 50]

function fmtPrice(p: number | null) {
  if (p === null) return '—'
  if (p >= 1) return `$${p.toFixed(2)}`
  const digits = Math.max(2, -Math.floor(Math.log10(p)) + 2)
  return `$${p.toFixed(Math.min(digits, 10))}`
}

function fmtAge(sec: number) {
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} min old`
  if (sec < 86400) return `${Math.round(sec / 3600)} h old`
  return `${Math.round(sec / 86400)} d old`
}

function reasonNumber(r: Reason): string {
  switch (r.id) {
    case 'liquidity':
    case 'lp_removed':
      return r.value >= 1000 ? `$${(r.value / 1000).toFixed(1)}k` : `$${Math.round(r.value)}`
    case 'top10':
    case 'dev':
      return `${r.value.toFixed(r.value < 10 ? 1 : 0)}%`
    case 'momentum':
      return `${r.value > 0 ? '+' : ''}${Math.round(r.value)}%`
    case 'sells':
    case 'fdv_vs_liq':
      return `${r.value >= 10 ? Math.round(r.value) : r.value.toFixed(1)}×`
    case 'checklist':
      return '✓✓'
    default:
      return String(Math.round(r.value))
  }
}

export default function VerdictScreen() {
  const { mint, pool } = useLocalSearchParams<{ mint: string; pool?: string }>()
  const insets = useSafeAreaInsets()
  const wallet = useSellbyWallet()
  const [readout, setReadout] = useState('')
  const [busy, setBusy] = useState<'pass' | 'buy' | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [buyUsd, setBuyUsd] = useState(20)
  const [receipt, setReceipt] = useState<Reason | null>(null)
  const [dot, setDot] = useState<Dot | null>(null)

  const q = useQuery({ queryKey: ['verdict', mint, pool], queryFn: () => api.verdict(mint!, pool) })
  const v: Verdict | null = q.data?.status === 'ok' ? q.data.verdict : null

  useEffect(() => {
    if (v) rememberCheck(v)
  }, [v])

  async function onPass() {
    if (!v || v.priceUsd === null) return
    setBusy('pass')
    setNote(null)
    try {
      await wallet.pass(v.mint, v.priceUsd)
      setNote(`Passed at ${fmtPrice(v.priceUsd)}. It's in your ledger.`)
    } catch (e) {
      setNote(e instanceof ApiError ? (e.hint ?? e.code) : 'The wallet did not sign. Nothing was recorded.')
    } finally {
      setBusy(null)
    }
  }

  async function onBuy() {
    if (!v) return
    setBusy('buy')
    setNote(null)
    try {
      const { built, signature } = await wallet.swap({ mint: v.mint, side: 'buy', amountUsd: buyUsd })
      const gap = built.gapVsCoinGeckoPct
      setNote(
        `Bought. ${gap === null ? '' : `Your price was ${Math.abs(gap).toFixed(1)}% ${gap >= 0 ? 'above' : 'below'} CoinGecko's. `}Tap to view the transaction.`,
      )
      setReceipt(null)
      void Linking.openURL(`https://solscan.io/tx/${signature}`)
    } catch (e) {
      setNote(e instanceof ApiError ? (e.hint ?? e.code) : 'The swap was not sent.')
    } finally {
      setBusy(null)
    }
  }

  if (q.isLoading) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + space(4) }]}>
        <Hundred neighbors={[]} seed="loading" size={364} colors={objectColors} />
        <Text style={[type.readout, { marginTop: space(3) }]}>Reading CoinGecko…</Text>
      </View>
    )
  }
  if (q.isError) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + space(6) }]}>
        <ErrorNote message={q.error instanceof ApiError ? (q.error.hint ?? q.error.code) : 'Could not reach Sellby.'} onRetry={() => void q.refetch()} />
      </View>
    )
  }
  if (q.data?.status === 'not_indexed') {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + space(6) }]}>
        <ErrorNote message={q.data.hint} onRetry={() => void q.refetch()} />
      </View>
    )
  }
  if (!v) return null

  const checklistPasses = v.checklist.authorityFlagged === false
  const sellable = v.exit.sellUsdAt5pct

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space(2), paddingBottom: 140 + insets.bottom }}>
        {/* top bar */}
        <View style={styles.topBar}>
          <Pressable accessibilityLabel="Back" onPress={() => router.back()} hitSlop={12}>
            <Text style={[type.title, { fontSize: 22 }]}>‹</Text>
          </Pressable>
          <View style={styles.tokenChip}>
            {v.imageUrl ? <Image source={{ uri: v.imageUrl }} style={styles.avatar} /> : <View style={[styles.avatar, { backgroundColor: color.back2 }]} />}
            <Text style={[type.body, { fontFamily: font.uiSemi }]} numberOfLines={1}>
              ${v.symbol || '?'}
            </Text>
            <Text style={type.small}>{fmtAge(v.ageSec)}</Text>
          </View>
          <Text style={[type.body, tnum, { fontFamily: font.uiSemi }]}>{fmtPrice(v.priceUsd)}</Text>
        </View>

        {/* the object */}
        <Card style={{ marginHorizontal: space(4), alignItems: 'center', paddingVertical: space(6) }}>
          {v.neighbors.length > 0 ? (
            <Hundred
              neighbors={v.neighbors}
              seed={v.mint}
              size={316}
              colors={objectColors}
              onReadout={setReadout}
              onLongPressDot={setDot}
            />
          ) : (
            <Text style={[type.body, { color: color.muted, textAlign: 'center' }]}>{v.headline}</Text>
          )}
          {v.neighbors.length > 0 ? (
            <View style={styles.readoutRow}>
              <Text style={type.readout}>{readout || ' '}</Text>
              <Text style={type.readout}>tokens like ${v.symbol || 'this'}</Text>
            </View>
          ) : null}
        </Card>

        {/* label + sell-by */}
        <View style={{ paddingHorizontal: space(6), marginTop: space(6), gap: space(2) }}>
          <Text style={type.label} accessibilityRole="header">
            {LABEL_TEXT[v.label]}
          </Text>
          <Text style={type.sellBy}>{v.headline}</Text>
        </View>

        {/* reasons */}
        <Card style={{ marginHorizontal: space(4), marginTop: space(5), paddingVertical: space(2) }}>
          <Text style={[type.small, { marginTop: space(2), marginBottom: space(1) }]}>Why</Text>
          {v.reasons.map((r, i) => (
            <View key={r.id}>
              {i > 0 ? <Hairline /> : null}
              <Pressable style={styles.reason} onLongPress={() => setReceipt(r)} accessibilityHint="Long-press for the data source">
                <Text style={[type.num, { width: 76 }]}>{reasonNumber(r)}</Text>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={type.body}>{r.sentence}</Text>
                  <Text style={type.small}>
                    CoinGecko · {v.receipts.find((x) => x.id === r.receiptId)?.endpoint.includes('/info') ? 'token info' : 'onchain pool'} ·{' '}
                    {new Date(v.createdAt).toISOString().slice(11, 16)} UTC
                  </Text>
                </View>
              </Pressable>
            </View>
          ))}
        </Card>

        {/* checklist foil + exit */}
        <Card style={{ marginHorizontal: space(4), marginTop: space(3), gap: space(3) }}>
          <Text style={type.body}>
            {v.checklist.authorityFlagged === null
              ? 'No holder or authority data from CoinGecko yet.'
              : checklistPasses
                ? `A standard rug checklist would pass this: mint and freeze authority are off.`
                : `A standard rug checklist flags this too.`}
          </Text>
          <Hairline />
          <Text style={type.body}>{v.exit.sentence}</Text>
          {sellable < buyUsd ? <Text style={[type.small, { color: color.ink }]}>That's less than the ${buyUsd} you're about to put in.</Text> : null}
        </Card>

        <Text style={[type.small, { textAlign: 'center', marginTop: space(5), paddingHorizontal: space(6) }]}>
          Data by CoinGecko API{v.modelHash ? ` · model ${v.modelHash.slice(0, 8)}` : ''}
        </Text>

        {note ? (
          <Card style={{ marginHorizontal: space(4), marginTop: space(3), backgroundColor: color.lime }}>
            <Text style={[type.body, { color: color.onLime }]}>{note}</Text>
          </Card>
        ) : null}

        {receipt ? (
          <Card style={{ marginHorizontal: space(4), marginTop: space(3), gap: space(1) }}>
            <Text style={[type.small, { color: color.ink }]}>Source for “{receipt.sentence}”</Text>
            {v.receipts
              .filter((x) => x.id === receipt.receiptId)
              .map((x) => (
                <Text key={x.id} style={type.small} selectable>
                  {x.endpoint}
                  {'\n'}fetched {x.fetchedAt}
                  {'\n'}sha256 {x.bodySha256.slice(0, 16)}…
                </Text>
              ))}
          </Card>
        ) : null}

        {dot ? (
          <Card style={{ marginHorizontal: space(4), marginTop: space(3) }}>
            <Text style={type.body}>
              {dot.diedAfterSec === null
                ? 'This past token was still trading 24 hours later.'
                : `This past token was gone within ${dot.diedAfterSec >= 3600 ? `${Math.round(dot.diedAfterSec / 3600)} h` : `${Math.round(dot.diedAfterSec / 60)} min`}.`}
            </Text>
            {dot.mint ? (
              <Pressable onPress={() => router.push({ pathname: '/verdict/[mint]', params: { mint: dot.mint! } })}>
                <Text style={[type.small, { color: color.ink, marginTop: space(1) }]}>Open it →</Text>
              </Pressable>
            ) : null}
          </Card>
        ) : null}
      </ScrollView>

      {/* sticky actions */}
      <View style={[styles.sticky, { paddingBottom: insets.bottom + space(3) }]}>
        <View style={styles.presets}>
          {BUY_PRESETS.map((u) => (
            <Pressable key={u} onPress={() => setBuyUsd(u)} style={[styles.preset, buyUsd === u && styles.presetOn]}>
              <Text style={[type.small, tnum, { color: color.ink }]}>${u}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: space(3) }}>
          <Button label="Pass" kind="primary" busy={busy === 'pass'} onPress={onPass} style={{ flex: 1 }} />
          <Button label={`Buy $${buyUsd}`} kind="secondary" busy={busy === 'buy'} onPress={onBuy} style={{ flex: 1 }} />
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space(5),
    height: 56,
  },
  tokenChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    backgroundColor: color.card,
    borderRadius: radius.pill,
    paddingHorizontal: space(3),
    paddingVertical: space(1.5),
    maxWidth: 220,
  },
  avatar: { width: 22, height: 22, borderRadius: 11 },
  readoutRow: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: space(4) },
  reason: { flexDirection: 'row', gap: space(3), paddingVertical: space(3), alignItems: 'flex-start' },
  sticky: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space(4),
    paddingTop: space(3),
    backgroundColor: color.ground,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.hair2,
    gap: space(2),
  },
  presets: { flexDirection: 'row', gap: space(2), justifyContent: 'flex-end' },
  preset: { paddingHorizontal: space(3), paddingVertical: space(1), borderRadius: radius.pill, backgroundColor: color.back1 },
  presetOn: { backgroundColor: color.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.ink },
})
