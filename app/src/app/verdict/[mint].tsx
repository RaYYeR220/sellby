import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router'
import * as Sharing from 'expo-sharing'
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react'
import { BackHandler, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { captureRef } from 'react-native-view-shot'

import { api, ApiError } from '@/api/client'
import type { Verdict } from '@/api/contract'
import { rememberCheck } from '@/features/recent/recent'
import { useSellbyWallet } from '@/features/sellby/use-sellby-wallet'
import { Hundred } from '@/features/survival/hundred'
import type { Dot } from '@/features/survival/survival'
import { fmtDuration, fmtPrice } from '@/ui/format'
import { Button, Card, ErrorNote, Foot, IconButton, Snack, Tap, TopBar } from '@/ui/kit'
import { ShareCard } from '@/ui/share-card'
import { color, font, LABEL_TEXT, layout, objectColors, radius, SCORECARD_URL, tnum, type } from '@/ui/theme'
import { ChecklistCard, ExitCard, ReasonCard, SellByLine, TokenHeader } from '@/ui/verdict-parts'

const BUY_PRESETS = [5, 20, 50]
const GONE_DEF =
  'Gone means: 24 hours after this age, the price was a tenth of what it was or less, or under $1,000 was left in its pool. Each dot is one past token; its size is how much money its pool held at this age.'

type SnackState = { text: string; link?: { label: string; go: () => void } }
type SheetState = { title: string; body: string; note: string; mint: string | null }

/** Buy $20 ⌄ — one button, the caret end opens the amount presets. */
function BuyButton({
  usd,
  primary,
  busy,
  open,
  onBuy,
  onToggle,
}: {
  usd: number
  primary: boolean
  busy: boolean
  open: boolean
  onBuy: () => void
  onToggle: () => void
}) {
  const pressed = primary ? color.limePressed : color.cardPressed
  return (
    <View style={[styles.buy, primary ? { backgroundColor: color.lime, borderColor: 'transparent' } : null]}>
      <Tap
        onPress={() => {
          void Haptics.selectionAsync()
          onBuy()
        }}
        disabled={busy}
        style={styles.buyMain}
        pressedStyle={{ backgroundColor: pressed }}
        accessibilityRole="button"
        accessibilityLabel={`Buy $${usd}`}
      >
        <Text style={[type.button, { color: color.ink }]}>{busy ? 'Sending…' : `Buy $${usd}`}</Text>
      </Tap>
      <View style={styles.buyRule} />
      <Tap
        onPress={onToggle}
        style={styles.buyMore}
        pressedStyle={{ backgroundColor: pressed }}
        accessibilityRole="button"
        accessibilityLabel="Change the amount"
        accessibilityState={{ expanded: open }}
      >
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={color.ink} />
      </Tap>
    </View>
  )
}

/** $5 · $20 · $50, a segmented row above the actions. */
function Presets({ value, onPick }: { value: number; onPick: (usd: number) => void }) {
  return (
    <View style={styles.presets}>
      <Text style={[type.small, { flex: 1 }]}>Buy amount</Text>
      {BUY_PRESETS.map((u) => {
        const on = value === u
        return (
          <Tap
            key={u}
            onPress={() => onPick(u)}
            style={[styles.preset, on && styles.presetOn]}
            pressedStyle={on ? { backgroundColor: color.inkPressed } : { backgroundColor: color.cardPressed }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`$${u}`}
          >
            <Text style={[styles.presetText, on && { color: color.card }]}>${u}</Text>
          </Tap>
        )
      })}
    </View>
  )
}

export default function VerdictScreen() {
  const { mint, pool } = useLocalSearchParams<{ mint: string; pool?: string }>()
  const insets = useSafeAreaInsets()
  const wallet = useSellbyWallet()
  const [readout, setReadout] = useState('')
  const [showDef, setShowDef] = useState(false)
  const [busy, setBusy] = useState<'pass' | 'buy' | 'share' | null>(null)
  const [signed, setSigned] = useState(false)
  const [snack, setSnack] = useState<SnackState | null>(null)
  const [buyUsd, setBuyUsd] = useState(20)
  const [showPresets, setShowPresets] = useState(false)
  const [sheet, setSheet] = useState<SheetState | null>(null)
  const shareRef = useRef<ComponentRef<typeof View>>(null)

  const q = useQuery({ queryKey: ['verdict', mint, pool], queryFn: () => api.verdict(mint!, pool) })
  const v: Verdict | null = q.data?.status === 'ok' ? q.data.verdict : null

  useEffect(() => {
    if (v) rememberCheck(v)
  }, [v])

  // Android back closes the amount presets before it leaves the screen.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!showPresets) return false
        setShowPresets(false)
        return true
      })
      return () => sub.remove()
    }, [showPresets]),
  )

  const hideSnack = useCallback(() => setSnack(null), [])

  async function onPass() {
    if (!v || v.priceUsd === null || signed) return
    setBusy('pass')
    setSnack(null)
    try {
      await wallet.pass(v.mint, v.priceUsd)
      setSigned(true)
      setSnack({
        text: `Signed · $${v.symbol} passed at ${fmtPrice(v.priceUsd)}`,
        link: { label: 'Ledger', go: () => router.navigate('/ledger') },
      })
    } catch (e) {
      setSnack({ text: e instanceof ApiError ? (e.hint ?? e.code) : 'The wallet did not sign. Nothing was recorded.' })
    } finally {
      setBusy(null)
    }
  }

  async function onBuy() {
    if (!v) return
    setShowPresets(false)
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
      setSnack({
        text: e instanceof ApiError ? (e.hint ?? e.code) : 'The swap was not sent. Nothing left your wallet.',
      })
    } finally {
      setBusy(null)
    }
  }

  async function onShare() {
    setBusy('share')
    try {
      if (!shareRef.current || !(await Sharing.isAvailableAsync())) throw new Error('unavailable')
      const uri = await captureRef(shareRef, { format: 'png', quality: 1, width: 1080, height: 1350 })
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share this verdict' })
    } catch {
      setSnack({ text: 'Could not open sharing on this phone.' })
    } finally {
      setBusy(null)
    }
  }

  const top = (
    <View style={{ paddingTop: insets.top }}>
      <TopBar
        title="Verdict"
        right={
          <IconButton
            icon="share-outline"
            label="Share this verdict"
            onPress={() => void onShare()}
            disabled={!v || busy === 'share'}
          />
        }
      />
    </View>
  )

  if (!v) {
    return (
      <View style={styles.screen}>
        {top}
        <View style={styles.body}>
          {q.isLoading ? (
            <Card style={styles.loading}>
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

  const alive = v.sellBy?.alive24 ?? null
  const n = v.sellBy?.n ?? 0
  const actionPass = v.label !== 'holding_up'
  const hasDots = v.neighbors.length > 0
  const actionsHeight = 56 + 16 + insets.bottom + 12

  return (
    <View style={styles.screen}>
      {top}
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: actionsHeight + 24 }]}>
        {/* hero */}
        <Card style={styles.hero}>
          <TokenHeader v={v} />

          {hasDots ? (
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
                          : `Gone ${fmtDuration(d.diedAfterSec)} after this age.`,
                      note: `One of the ${n} past tokens most like $${v.symbol} at the same age. Its dot's size is how much money its pool held then.`,
                      mint: d.mint,
                    })
                  }
                />
                <View style={styles.hside}>
                  <Text style={type.label} accessibilityRole="header">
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
              <Pressable
                style={styles.rline}
                onPress={() => setShowDef((s) => !s)}
                accessibilityRole="button"
                accessibilityState={{ expanded: showDef }}
                accessibilityLabel={`${readout}. What's gone?`}
              >
                <Text style={type.readout}>{readout || ' '}</Text>
                <View style={styles.linkishLine}>
                  <Text style={styles.linkish}>what’s gone?</Text>
                </View>
              </Pressable>
              {showDef ? <Text style={styles.gonedef}>{GONE_DEF}</Text> : null}
            </>
          ) : (
            <Text style={[type.label, styles.labelAlone]} accessibilityRole="header">
              {LABEL_TEXT[v.label]}
            </Text>
          )}

          <View style={[styles.sellbyWrap, hasDots && !showDef ? { marginTop: 0 } : null]}>
            <SellByLine headline={v.headline} />
          </View>
        </Card>

        {/* why */}
        {v.reasons.length ? <Text style={[type.sect, styles.sect]}>Why</Text> : null}
        {v.reasons.map((r) => (
          <ReasonCard
            key={r.id}
            v={v}
            r={r}
            onPress={() => {
              const rc = v.receipts.find((x) => x.id === r.receiptId)
              setSheet({
                title: 'CoinGecko receipt',
                body: rc ? rc.endpoint : 'No receipt for this number.',
                note: rc
                  ? `Fetched ${new Date(rc.fetchedAt).toUTCString().replace(' GMT', ' UTC')}. SHA-256 of the response: ${rc.bodySha256}`
                  : '',
                mint: null,
              })
            }}
          />
        ))}

        {v.checklist.authorityFlagged !== null ? <ChecklistCard v={v} /> : null}
        <ExitCard v={v} />

        <Foot
          left={`Data by CoinGecko API${v.modelHash ? ` · model ${v.modelHash.slice(0, 8)}` : ''}`}
          right="Scorecard →"
          onRightPress={() => void Linking.openURL(SCORECARD_URL)}
        />
      </ScrollView>

      {snack ? (
        <Snack
          text={snack.text}
          link={snack.link}
          bottom={actionsHeight + (showPresets ? 60 : 0) + 8}
          onDone={hideSnack}
        />
      ) : null}

      {/* sticky actions, fading the content out above them */}
      <View style={[styles.actions, { paddingBottom: insets.bottom + 12 }]} pointerEvents="box-none">
        {showPresets ? (
          <Presets
            value={buyUsd}
            onPick={(u) => {
              setBuyUsd(u)
              setShowPresets(false)
            }}
          />
        ) : null}
        <View style={styles.acts}>
          <Button
            label={signed ? 'Signed' : 'Pass'}
            icon={signed ? 'checkmark' : undefined}
            kind={actionPass ? 'primary' : 'secondary'}
            busy={busy === 'pass'}
            onPress={() => void onPass()}
            style={{ flex: 1 }}
          />
          <BuyButton
            usd={buyUsd}
            primary={!actionPass}
            busy={busy === 'buy'}
            open={showPresets}
            onBuy={() => void onBuy()}
            onToggle={() => setShowPresets((s) => !s)}
          />
        </View>
      </View>

      {/* sheet: a past token (long-press a dot) or a reason's CoinGecko receipt (tap a reason) */}
      <Modal
        visible={sheet !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setSheet(null)}
      >
        <Pressable style={styles.scrim} onPress={() => setSheet(null)} accessibilityLabel="Close">
          {sheet ? (
            <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + 28 }]} onPress={() => {}}>
              <View style={styles.handle} />
              <Text style={type.title}>{sheet.title}</Text>
              <Text style={[type.body, { marginTop: 8 }]}>{sheet.body}</Text>
              <Text style={[type.cardSub, { marginTop: 8 }]}>{sheet.note}</Text>
              {sheet.mint ? (
                <Button
                  label="Check that token"
                  kind="secondary"
                  style={{ marginTop: 20 }}
                  onPress={() => {
                    const m = sheet.mint!
                    setSheet(null)
                    router.push({ pathname: '/verdict/[mint]', params: { mint: m } })
                  }}
                />
              ) : null}
            </Pressable>
          ) : null}
        </Pressable>
      </Modal>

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
  body: { paddingHorizontal: layout.page, paddingTop: 2, gap: layout.gap },
  loading: { alignItems: 'center', paddingVertical: 32, gap: 16 },
  hero: { paddingTop: 18, paddingHorizontal: layout.card, paddingBottom: 22 },
  hbody: { marginTop: 18, flexDirection: 'row', gap: 12 },
  hside: { flex: 1, justifyContent: 'space-between', paddingVertical: 3 },
  labelAlone: { marginTop: 18 },
  countNum: { fontFamily: font.uiSemi, fontSize: 34, lineHeight: 36, letterSpacing: -1.2, color: color.ink, ...tnum },
  countCap: { fontFamily: font.ui, fontSize: 12.5, lineHeight: 16, color: color.muted, marginTop: 5, ...tnum },
  // 48 dp tall so the readout line is easy to hit; its text sits 14 dp under the dots as in H1
  rline: { minHeight: 48, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  // H1 .linkish: a hairline underline 3 dp under the text (drawn as a border, Android drops text underlines on re-render)
  linkishLine: { borderBottomWidth: 1, borderBottomColor: color.hair2, paddingBottom: 1 },
  linkish: { fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.muted },
  gonedef: { marginTop: -6, fontFamily: font.uiRegular, fontSize: 13, lineHeight: 19, color: color.muted },
  sellbyWrap: { marginTop: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hair2 },
  sect: { marginTop: 10, marginHorizontal: 4 },
  actions: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: layout.page,
    paddingTop: 16,
    gap: 10,
    backgroundImage: `linear-gradient(to bottom, ${color.ground}00 0px, ${color.ground} 18px)`,
  },
  acts: { flexDirection: 'row', gap: 10 },
  buy: {
    flex: 1,
    height: 56,
    borderRadius: radius.btn,
    backgroundColor: color.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair2,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  buyMain: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', paddingLeft: 12 },
  buyRule: { width: StyleSheet.hairlineWidth, height: 24, backgroundColor: color.hair2 },
  buyMore: { width: 52, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  presets: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4 },
  preset: {
    minWidth: 64,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: radius.btn,
    backgroundColor: color.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetOn: { backgroundColor: color.ink, borderColor: color.ink },
  presetText: { fontFamily: font.uiSemi, fontSize: 15, color: color.ink, ...tnum },
  scrim: { flex: 1, backgroundColor: color.scrim, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: 12,
    paddingHorizontal: layout.page,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: color.hair2,
    alignSelf: 'center',
    marginBottom: 20,
  },
  offscreen: { position: 'absolute', left: -2000, top: 0 },
})
