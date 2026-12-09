import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { router, useLocalSearchParams } from 'expo-router'
import * as Sharing from 'expo-sharing'
import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { captureRef } from 'react-native-view-shot'

import { api, ApiError } from '@/api/client'
import type { Reason, Verdict } from '@/api/contract'
import { rememberCheck } from '@/features/recent/recent'
import { useSellbyWallet } from '@/features/sellby/use-sellby-wallet'
import { Hundred } from '@/features/survival/hundred'
import type { Dot } from '@/features/survival/survival'
import { Button, Card, ErrorNote } from '@/ui/kit'
import { dexName, fmtAge, fmtPrice, fmtUsd, splitHeadline } from '@/ui/format'
import { ShareCard } from '@/ui/share-card'
import { color, font, LABEL_TEXT, objectColors, radius, space, tnum, type } from '@/ui/theme'

const BUY_PRESETS = [5, 20, 50]
const GONE_DEF =
  'Gone means: 24 hours after this age, the price was a tenth of what it was or less, or under $1,000 was left in its pool. Each dot is one past token; its size is how much money its pool held at this age.'

function reasonNumber(r: Reason): string {
  switch (r.id) {
    case 'liquidity':
    case 'lp_removed':
      return fmtUsd(r.value)
    case 'top10':
    case 'dev':
      return `${r.value.toFixed(r.value < 10 ? 1 : r.value >= 99.95 ? 0 : 1)}%`
    case 'momentum':
      return `${r.value > 0 ? '+' : '−'}${Math.abs(Math.round(r.value))}%`
    case 'sells':
    case 'fdv_vs_liq':
      return `${r.value >= 10 ? Math.round(r.value) : r.value.toFixed(1)}×`
    case 'checklist':
      return '✓ ✓'
    default:
      return String(Math.round(r.value))
  }
}

function sourceLabel(v: Verdict, r: Reason) {
  const ep = v.receipts.find((x) => x.id === r.receiptId)?.endpoint ?? ''
  if (ep.includes('/info')) return 'CoinGecko API · token info'
  if (ep.includes('liquidity_events')) return 'CoinGecko API · liquidity events'
  return 'CoinGecko API · onchain pool'
}

const CHECK_NAMES: Record<string, string> = {
  mint_authority: 'Mint authority off',
  freeze_authority: 'Freeze authority off',
  top10_under_30: 'Top 10 holders under 30%',
  creator_under_10: 'Creator under 10%',
}

const FLAG_NAMES: Record<string, string> = {
  mint_authority: 'mint authority live',
  freeze_authority: 'freeze authority live',
  top10_under_30: 'top 10 holders over 30%',
  creator_under_10: 'creator over 10%',
}

export default function VerdictScreen() {
  const { mint, pool } = useLocalSearchParams<{ mint: string; pool?: string }>()
  const insets = useSafeAreaInsets()
  const wallet = useSellbyWallet()
  const [readout, setReadout] = useState('')
  const [showDef, setShowDef] = useState(false)
  const [checksOpen, setChecksOpen] = useState(false)
  const [busy, setBusy] = useState<'pass' | 'buy' | 'share' | null>(null)
  const [signed, setSigned] = useState(false)
  const [snack, setSnack] = useState<{ text: string; link?: { label: string; go: () => void } } | null>(null)
  const [buyUsd, setBuyUsd] = useState(20)
  const [showPresets, setShowPresets] = useState(false)
  const [sheet, setSheet] = useState<{ title: string; body: string; note?: string; mint?: string | null } | null>(null)
  const shareRef = useRef<ComponentRef<typeof View>>(null)

  const q = useQuery({ queryKey: ['verdict', mint, pool], queryFn: () => api.verdict(mint!, pool) })
  const v: Verdict | null = q.data?.status === 'ok' ? q.data.verdict : null

  useEffect(() => {
    if (v) rememberCheck(v)
  }, [v])

  async function onPass() {
    if (!v || v.priceUsd === null || signed) return
    setBusy('pass')
    setSnack(null)
    try {
      await wallet.pass(v.mint, v.priceUsd)
      setSigned(true)
      setSnack({ text: `Signed · $${v.symbol} passed at ${fmtPrice(v.priceUsd)}`, link: { label: 'Ledger', go: () => router.push('/ledger') } })
    } catch (e) {
      setSnack({ text: e instanceof ApiError ? (e.hint ?? e.code) : 'The wallet did not sign. Nothing was recorded.' })
    } finally {
      setBusy(null)
    }
  }

  async function onBuy() {
    if (!v) return
    setBusy('buy')
    setSnack(null)
    try {
      const { built, signature } = await wallet.swap({ mint: v.mint, side: 'buy', amountUsd: buyUsd })
      const gap = built.gapVsCoinGeckoPct
      setSnack({
        text: `Bought $${buyUsd} of $${v.symbol}${gap === null ? '' : ` · ${Math.abs(gap).toFixed(1)}% ${gap >= 0 ? 'above' : 'below'} CoinGecko's price`}`,
        link: { label: 'Solscan', go: () => void Linking.openURL(`https://solscan.io/tx/${signature}`) },
      })
    } catch (e) {
      setSnack({ text: e instanceof ApiError ? (e.hint ?? e.code) : 'The swap was not sent.' })
    } finally {
      setBusy(null)
    }
  }

  async function onShare() {
    if (!shareRef.current) return
    setBusy('share')
    try {
      const uri = await captureRef(shareRef, { format: 'png', quality: 1 })
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share this verdict' })
    } finally {
      setBusy(null)
    }
  }

  const top = (
    <View style={[styles.topBar, { marginTop: insets.top }]}>
      <Pressable accessibilityLabel="Back" onPress={() => router.back()} style={styles.iconBtn}>
        <Ionicons name="chevron-back" size={22} color={color.ink} />
      </Pressable>
      <Text style={styles.topTitle}>Verdict</Text>
      <Pressable accessibilityLabel="Share this verdict" onPress={() => void onShare()} style={styles.iconBtn} disabled={!v}>
        <Ionicons name="share-outline" size={21} color={v ? color.ink : color.muted} />
      </Pressable>
    </View>
  )

  if (q.isLoading || q.isError || q.data?.status === 'not_indexed' || !v) {
    return (
      <View style={styles.screen}>
        {top}
        <View style={{ paddingHorizontal: space(6), gap: space(3) }}>
          {q.isLoading ? (
            <Card style={{ alignItems: 'center', paddingVertical: space(8), gap: space(3) }}>
              <Hundred neighbors={[]} seed="loading" size={196} colors={objectColors} />
              <Text style={type.readout}>Reading CoinGecko…</Text>
            </Card>
          ) : (
            <ErrorNote
              message={
                q.data?.status === 'not_indexed'
                  ? q.data.hint
                  : q.error instanceof ApiError
                    ? (q.error.hint ?? q.error.code)
                    : 'Could not reach Sellby. Check your connection.'
              }
              onRetry={() => void q.refetch()}
            />
          )}
        </View>
      </View>
    )
  }

  const head = splitHeadline(v.headline)
  const flags = v.checklist.items.filter((i) => i.pass === false)
  const passes = v.checklist.items.filter((i) => i.pass === true)
  const unknown = v.checklist.items.filter((i) => i.pass === null)
  const checklistTitle = flags.length ? 'A rug checklist flags this too' : 'A rug checklist would pass this'
  const checklistCount = flags.length ? `${flags.length} ${flags.length === 1 ? 'flag' : 'flags'}` : `${passes.length} of ${passes.length}`
  const alive = v.sellBy?.alive24 ?? null
  const n = v.sellBy?.n ?? 0
  const actionPass = v.label !== 'holding_up'

  return (
    <View style={styles.screen}>
      {top}
      <ScrollView contentContainerStyle={{ paddingHorizontal: space(6), paddingBottom: 150 + insets.bottom, gap: space(3) }}>
        {/* hero */}
        <Card style={styles.hero}>
          <View style={styles.trow}>
            {v.imageUrl ? <Image source={{ uri: v.imageUrl }} style={styles.avatar} /> : <View style={[styles.avatar, { backgroundColor: color.hair }]} />}
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.tk} numberOfLines={1}>
                ${v.symbol || '?'}
              </Text>
              <Text style={styles.tm} numberOfLines={1}>
                {fmtAge(v.ageSec)}
                {v.dex ? ` · ${dexName(v.dex)}` : ''}
              </Text>
            </View>
            <Text style={styles.tp}>{fmtPrice(v.priceUsd)}</Text>
          </View>

          {v.neighbors.length > 0 ? (
            <>
              <View style={styles.hbody}>
                <Hundred
                  neighbors={v.neighbors}
                  seed={v.mint}
                  size={196}
                  colors={objectColors}
                  onReadout={setReadout}
                  onLongPressDot={(d: Dot) =>
                    setSheet({
                      title: `Past token ${d.seat + 1} of ${n}`,
                      body:
                        d.diedAfterSec === null
                          ? 'Still trading 24 hours after this age.'
                          : `Gone ${d.diedAfterSec >= 3600 ? `${Math.round(d.diedAfterSec / 3600)} hours` : `${Math.round(d.diedAfterSec / 60)} minutes`} after this age.`,
                      note: `One of the ${n} past tokens most like $${v.symbol} at the same age. Its dot's size is how much money its pool held then.`,
                      mint: d.mint,
                    })
                  }
                />
                <View style={styles.hside}>
                  <Text style={styles.label} accessibilityRole="header">
                    {LABEL_TEXT[v.label]}
                  </Text>
                  {alive !== null ? (
                    <View>
                      <Text style={styles.countNum}>{alive}</Text>
                      <Text style={styles.countCap}>of {n} still here</Text>
                    </View>
                  ) : null}
                </View>
              </View>
              <Pressable style={styles.rline} onPress={() => setShowDef((s) => !s)} accessibilityRole="button" accessibilityState={{ expanded: showDef }}>
                <Text style={type.readout}>{readout || ' '}</Text>
                <Text style={styles.linkish}>what's gone?</Text>
              </Pressable>
              {showDef ? <Text style={styles.gonedef}>{GONE_DEF}</Text> : null}
            </>
          ) : (
            <Text style={[styles.label, { marginTop: space(4) }]} accessibilityRole="header">
              {LABEL_TEXT[v.label]}
            </Text>
          )}

          <View style={styles.sellbyWrap}>
            <Text style={styles.sellby}>
              {head.before}
              {head.mark ? <Text style={styles.mark}> {head.mark} </Text> : null}
              {head.after}
            </Text>
          </View>
        </Card>

        {/* why */}
        <Text style={styles.sect}>Why</Text>
        {v.reasons.map((r) => (
          <Card key={r.id} style={styles.ins}>
            <Text style={styles.rn}>{reasonNumber(r)}</Text>
            <Text style={styles.rt}>{r.sentence}</Text>
            <Text style={styles.src}>{sourceLabel(v, r)}</Text>
          </Card>
        ))}

        {/* checklist */}
        {v.checklist.authorityFlagged !== null ? (
          <Card style={{ padding: 0 }}>
            <Pressable style={styles.checksHead} onPress={() => setChecksOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: checksOpen }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.ckTitle}>{checklistTitle}</Text>
                <Text style={styles.ckSub}>
                  {flags.length ? `It flags: ${flags.map((f) => FLAG_NAMES[f.name]).join(', ')}.` : `${passes.length} of 4 checks pass.`}
                  {unknown.length ? ` ${unknown.length} of 4 not reported.` : ''}
                </Text>
              </View>
              <Text style={styles.ckCount}>{checklistCount}</Text>
              <View style={[styles.tg, checksOpen && { transform: [{ rotate: '45deg' }] }]}>
                <Ionicons name="add" size={16} color={color.ink} />
              </View>
            </Pressable>
            {checksOpen ? (
              <View style={{ paddingHorizontal: 18, paddingBottom: 16 }}>
                {v.checklist.items.map((i) => (
                  <View key={i.name} style={styles.ckItem}>
                    <Text style={type.body}>{CHECK_NAMES[i.name]}</Text>
                    <Text style={[type.body, { color: i.pass === false ? color.ink : color.muted, fontFamily: i.pass === false ? font.uiSemi : font.uiRegular }]}>
                      {i.pass === null ? 'not reported' : i.pass ? 'pass' : 'flag'}
                    </Text>
                  </View>
                ))}
                <Text style={[styles.src, { marginTop: space(2) }]}>
                  These are the checks most rug scanners run. CoinGecko's top-10 share counts the pool's own account.
                </Text>
              </View>
            ) : null}
          </Card>
        ) : null}

        {/* exit */}
        <Card style={styles.exit}>
          <Text style={styles.exitText}>
            You could sell about <Text style={{ fontFamily: font.uiSemi }}>{fmtUsd(v.exit.sellUsdAt5pct)}</Text> before the price drops 5%.
          </Text>
          <Text style={[styles.src, { marginTop: 5 }]}>From {fmtUsd(v.reserveUsd)} in the pool · constant-product estimate · CoinGecko API</Text>
        </Card>

        <View style={styles.foot}>
          <Text style={styles.src}>Data by CoinGecko API{v.modelHash ? ` · model ${v.modelHash.slice(0, 8)}` : ''}</Text>
          <Text style={styles.src} onPress={() => void Linking.openURL('https://sellby.vercel.app/scorecard')}>
            Scorecard →
          </Text>
        </View>
      </ScrollView>

      {/* snackbar */}
      {snack ? (
        <View style={[styles.snack, { bottom: 104 + insets.bottom }]}>
          <Text style={styles.snackText} numberOfLines={2}>
            {snack.text}
          </Text>
          {snack.link ? (
            <Text style={styles.snackLink} onPress={snack.link.go}>
              {snack.link.label}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* sticky actions */}
      <View style={[styles.actions, { paddingBottom: insets.bottom + space(3) }]}>
        {showPresets ? (
          <View style={styles.presets}>
            {BUY_PRESETS.map((u) => (
              <Pressable
                key={u}
                onPress={() => {
                  setBuyUsd(u)
                  setShowPresets(false)
                }}
                style={[styles.preset, buyUsd === u && styles.presetOn]}
              >
                <Text style={[type.body, tnum, { fontFamily: font.uiSemi }]}>${u}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            label={signed ? '✓ Signed' : 'Pass'}
            kind={actionPass ? 'primary' : 'secondary'}
            busy={busy === 'pass'}
            onPress={() => void onPass()}
            style={{ flex: 1, height: 56 }}
          />
          <View style={[styles.buy, !actionPass && { backgroundColor: color.lime }]}>
            <Pressable onPress={() => void onBuy()} disabled={busy === 'buy'} style={styles.buyMain} accessibilityRole="button">
              <Text style={[type.button, tnum, { color: color.ink }]}>{busy === 'buy' ? 'Sending…' : `Buy $${buyUsd}`}</Text>
            </Pressable>
            <Pressable onPress={() => setShowPresets((s) => !s)} style={styles.buyMore} accessibilityLabel="Change amount">
              <Ionicons name={showPresets ? 'chevron-up' : 'chevron-down'} size={16} color={color.ink} />
            </Pressable>
          </View>
        </View>
      </View>

      {/* receipt sheet */}
      {sheet ? (
        <Pressable style={styles.scrim} onPress={() => setSheet(null)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + space(8) }]} onPress={() => {}}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>{sheet.title}</Text>
            <Text style={[type.body, { marginTop: space(2) }]}>{sheet.body}</Text>
            {sheet.note ? <Text style={[styles.src, { marginTop: space(2), fontSize: 13, lineHeight: 19 }]}>{sheet.note}</Text> : null}
            {sheet.mint ? (
              <Button
                label="Check it now"
                kind="secondary"
                style={{ marginTop: space(4) }}
                onPress={() => {
                  const m = sheet.mint!
                  setSheet(null)
                  router.push({ pathname: '/verdict/[mint]', params: { mint: m } })
                }}
              />
            ) : null}
          </Pressable>
        </Pressable>
      ) : null}

      {/* off-screen share card */}
      <View style={styles.offscreen} pointerEvents="none">
        <View ref={shareRef} collapsable={false}>
          <ShareCard verdict={v} />
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  topBar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(2) },
  iconBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.btn },
  topTitle: { fontFamily: font.uiSemi, fontSize: 16, color: color.ink },
  hero: { paddingTop: 18, paddingHorizontal: 18, paddingBottom: 22 },
  trow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  avatar: { width: 32, height: 32, borderRadius: 16 },
  tk: { fontFamily: font.uiSemi, fontSize: 16, lineHeight: 18, color: color.ink },
  tm: { fontFamily: font.ui, fontSize: 12.5, lineHeight: 15, color: color.muted },
  tp: { fontFamily: font.uiSemi, fontSize: 15, color: color.ink, ...tnum },
  hbody: { marginTop: 18, flexDirection: 'row', gap: 12 },
  hside: { flex: 1, justifyContent: 'space-between', paddingVertical: 3 },
  label: { fontFamily: font.display, fontSize: 35, lineHeight: 35, letterSpacing: -1.4, color: color.ink },
  countNum: { fontFamily: font.uiSemi, fontSize: 34, lineHeight: 36, letterSpacing: -1.2, color: color.ink, ...tnum },
  countCap: { fontFamily: font.ui, fontSize: 12.5, lineHeight: 16, color: color.muted, marginTop: 4 },
  rline: { marginTop: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  linkish: { fontFamily: font.ui, fontSize: 13, color: color.muted, textDecorationLine: 'underline' },
  gonedef: { marginTop: 8, fontFamily: font.uiRegular, fontSize: 13, lineHeight: 19, color: color.muted },
  sellbyWrap: { marginTop: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hair2 },
  sellby: { fontFamily: font.ui, fontSize: 20, lineHeight: 27, letterSpacing: -0.24, color: color.ink },
  mark: { backgroundColor: color.lime, fontFamily: font.uiSemi },
  sect: { fontFamily: font.uiSemi, fontSize: 15, lineHeight: 20, color: color.ink, marginTop: space(2), marginHorizontal: 4 },
  ins: { paddingTop: 16, paddingHorizontal: 18, paddingBottom: 17 },
  rn: { fontFamily: font.uiSemi, fontSize: 24, lineHeight: 28, letterSpacing: -0.6, color: color.ink, ...tnum },
  rt: { marginTop: 6, fontFamily: font.uiRegular, fontSize: 15, lineHeight: 21, color: color.ink },
  src: { fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.muted },
  checksHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 17, paddingHorizontal: 18 },
  ckTitle: { fontFamily: font.uiSemi, fontSize: 15, lineHeight: 21, color: color.ink },
  ckSub: { marginTop: 3, fontFamily: font.uiRegular, fontSize: 13, lineHeight: 18, color: color.muted },
  ckCount: { fontFamily: font.uiSemi, fontSize: 13, color: color.muted, ...tnum },
  tg: { width: 28, height: 28, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: color.hair2, alignItems: 'center', justifyContent: 'center' },
  ckItem: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hair },
  exit: { paddingTop: 17, paddingHorizontal: 18, paddingBottom: 18 },
  exitText: { fontFamily: font.uiRegular, fontSize: 16, lineHeight: 23, color: color.ink },
  foot: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, paddingTop: 8 },
  actions: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space(6), paddingTop: space(4), backgroundColor: color.ground, gap: space(2) },
  buy: {
    flex: 1,
    height: 56,
    borderRadius: radius.btn,
    backgroundColor: color.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair2,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  buyMain: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  buyMore: { width: 44, alignItems: 'center', justifyContent: 'center', borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.hair2 },
  presets: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  preset: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.btn, backgroundColor: color.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.hair2 },
  presetOn: { borderColor: color.ink, borderWidth: 1.5 },
  snack: {
    position: 'absolute',
    left: space(6),
    right: space(6),
    minHeight: 52,
    borderRadius: radius.btn,
    backgroundColor: color.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 18,
    paddingRight: 16,
    gap: 12,
  },
  snackText: { flex: 1, fontFamily: font.ui, fontSize: 14, lineHeight: 18, color: color.ground },
  snackLink: { fontFamily: font.uiSemi, fontSize: 14, color: color.ground, textDecorationLine: 'underline' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: '#1a191633', justifyContent: 'flex-end' },
  sheet: { backgroundColor: color.card, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 12, paddingHorizontal: space(6) },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: color.hair2, alignSelf: 'center', marginBottom: 20 },
  sheetTitle: { fontFamily: font.display, fontSize: 28, lineHeight: 30, letterSpacing: -1, color: color.ink },
  offscreen: { position: 'absolute', left: -2000, top: 0 },
})
