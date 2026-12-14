import Ionicons from '@expo/vector-icons/Ionicons'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import type { Reason, Verdict } from '@/api/contract'

import { dexName, fmtAge, fmtCount, fmtPrice, fmtUsd, fmtUsdShort, splitHeadline } from './format'
import { Card, Tap } from './kit'
import { TokenMark } from './token-mark'
import { color, font, layout, tnum, type } from './theme'

/** The big number on a reason card, written exactly the way the server wrote it into the sentence. */
export function reasonNumber(r: Reason): string {
  const ratio = (x: number) => (x >= 10 ? fmtCount(x) : x.toFixed(1))
  switch (r.id) {
    case 'liquidity':
    case 'lp_removed':
      return fmtUsdShort(r.value)
    case 'top10':
      return `${r.value.toFixed(0)}%`
    case 'dev':
      return `${r.value.toFixed(r.value < 10 ? 1 : 0)}%`
    case 'momentum':
      return `${r.value > 0 ? '+' : '−'}${Math.abs(Math.round(r.value))}%`
    case 'sells':
      return `${ratio(r.value)}:1`
    case 'fdv_vs_liq':
      return `${ratio(r.value)}×`
    case 'checklist':
      return '2 of 2'
    default:
      return fmtCount(r.value)
  }
}

function sourceLabel(v: Verdict, r: Reason) {
  const ep = v.receipts.find((x) => x.id === r.receiptId)?.endpoint ?? ''
  if (ep.includes('/info')) return 'CoinGecko API · token info'
  if (ep.includes('liquidity_events')) return 'CoinGecko API · liquidity events'
  if (r.id === 'traders' || r.id === 'sells') return 'CoinGecko API · pool trades, last hour'
  return 'CoinGecko API · onchain pool'
}

/** Avatar · $SYMBOL / age · dex · price (H1 .trow). */
export function TokenHeader({ v }: { v: Verdict }) {
  return (
    <View style={styles.trow}>
      <TokenMark symbol={v.symbol} seed={v.mint} imageUrl={v.imageUrl} />
      <View style={{ flex: 1, gap: 3, minWidth: 0 }}>
        <Text style={type.tk} numberOfLines={1}>
          ${v.symbol || '?'}
        </Text>
        <Text style={type.meta} numberOfLines={1}>
          {fmtAge(v.ageSec)}
          {v.dex ? ` · ${dexName(v.dex)}` : ''}
        </Text>
      </View>
      <Text style={styles.price}>{fmtPrice(v.priceUsd)}</Text>
    </View>
  )
}

/** The sell-by sentence with its key phrase on a lime mark. */
export function SellByLine({ headline, style }: { headline: string; style?: object }) {
  const head = splitHeadline(headline)
  return (
    <Text style={[type.sellBy, style]}>
      {head.before}
      {head.mark ? <Text style={styles.mark}>{` ${head.mark} `}</Text> : null}
      {head.after}
    </Text>
  )
}

export function ReasonCard({ v, r, onPress }: { v: Verdict; r: Reason; onPress?: () => void }) {
  const body = (
    <>
      <Text style={type.num}>{reasonNumber(r)}</Text>
      <Text style={styles.rt}>{r.sentence}</Text>
      <Text style={[type.small, { marginTop: 6 }]}>{sourceLabel(v, r)}</Text>
    </>
  )
  if (!onPress) return <Card style={styles.ins}>{body}</Card>
  return (
    <Tap onPress={onPress} accessibilityRole="button" accessibilityHint="Shows the CoinGecko response this number came from">
      <Card style={styles.ins}>{body}</Card>
    </Tap>
  )
}

const CHECK_NAMES: Record<string, string> = {
  mint_authority: 'Mint authority off',
  freeze_authority: 'Freeze authority off',
  top10_under_30: 'Top 10 holders under 30%',
  creator_under_10: 'Creator under 10%',
}

const FLAG_NAMES: Record<string, string> = {
  mint_authority: 'mint authority is live',
  freeze_authority: 'freeze authority is live',
  top10_under_30: 'the top 10 holders own over 30%',
  creator_under_10: 'the creator holds over 10%',
}

/** "A rug checklist flags this too" — collapsed by default, + turns into × when open. */
export function ChecklistCard({ v }: { v: Verdict }) {
  const [open, setOpen] = useState(false)
  const items = v.checklist.items
  const flags = items.filter((i) => i.pass === false)
  const passes = items.filter((i) => i.pass === true)
  const unknown = items.filter((i) => i.pass === null)
  const title = flags.length ? 'A rug checklist flags this too' : 'A rug checklist would pass this'
  const count = flags.length
    ? `${flags.length} ${flags.length === 1 ? 'flag' : 'flags'}`
    : `${passes.length} of ${passes.length}`
  const sub = flags.length
    ? `It flags it because ${flags.map((f) => FLAG_NAMES[f.name]).join(' and ')}.`
    : `${passes.length} of ${items.length} checks pass.`
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <Tap
        style={styles.checksHead}
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <View style={{ flex: 1 }}>
          <Text style={type.cardTitle}>{title}</Text>
          <Text style={[type.cardSub, { marginTop: 3 }]}>
            {sub}
            {unknown.length ? ` ${unknown.length} of ${items.length} not reported.` : ''}
          </Text>
        </View>
        <Text style={styles.ckCount}>{count}</Text>
        <View style={styles.tg}>
          <Ionicons name={open ? 'close' : 'add'} size={16} color={color.ink} />
        </View>
      </Tap>
      {open ? (
        <View style={styles.ckList}>
          {items.map((i) => (
            <View key={i.name} style={styles.ckItem}>
              <Text style={styles.ckName}>{CHECK_NAMES[i.name]}</Text>
              <Text style={[styles.ckName, i.pass === false ? styles.ckFlag : { color: color.muted }]}>
                {i.pass === null ? 'not reported' : i.pass ? 'pass' : 'flag'}
              </Text>
            </View>
          ))}
          <Text style={[type.small, { marginTop: 8 }]}>
            These are the checks most rug scanners run. CoinGecko’s top-10 share counts the pool’s own account.
          </Text>
        </View>
      ) : null}
    </Card>
  )
}

/** How much could leave before the price moves 5%, from the pool's own reserves. */
export function ExitCard({ v }: { v: Verdict }) {
  const usd = v.exit.sellUsdAt5pct
  return (
    <Card style={styles.exit}>
      <Text style={styles.exitText}>
        You could sell {usd < 1 ? 'less than ' : 'about '}
        <Text style={{ fontFamily: font.uiSemi }}>{usd < 1 ? '$1' : fmtUsdShort(usd)}</Text> before the price drops 5%.
      </Text>
      <Text style={[type.small, { marginTop: 5 }]}>
        From {fmtUsd(v.reserveUsd)} in the pool · constant-product estimate · CoinGecko API
      </Text>
    </Card>
  )
}

const styles = StyleSheet.create({
  trow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  price: { fontFamily: font.uiSemi, fontSize: 15, lineHeight: 18, letterSpacing: -0.15, color: color.ink, ...tnum },
  mark: { backgroundColor: color.lime, fontFamily: font.uiSemi },
  ins: { paddingTop: 16, paddingHorizontal: layout.card, paddingBottom: 17 },
  rt: { marginTop: 6, fontFamily: font.uiRegular, fontSize: 15, lineHeight: 21, color: color.ink, ...tnum },
  checksHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 17,
    paddingHorizontal: layout.card,
  },
  ckCount: { fontFamily: font.uiSemi, fontSize: 13, color: color.muted, ...tnum },
  tg: {
    width: 28,
    height: 28,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ckList: { paddingHorizontal: layout.card, paddingBottom: 16 },
  ckItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 40,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.hair,
  },
  ckName: { fontFamily: font.uiRegular, fontSize: 14, lineHeight: 20, color: color.ink },
  ckFlag: { fontFamily: font.uiSemi, color: color.ink },
  exit: { paddingTop: 17, paddingHorizontal: layout.card, paddingBottom: 18 },
  exitText: { fontFamily: font.uiRegular, fontSize: 16, lineHeight: 23, color: color.ink, ...tnum },
})
