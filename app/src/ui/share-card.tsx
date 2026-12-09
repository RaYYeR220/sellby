import { StyleSheet, Text, View } from 'react-native'

import type { Verdict } from '@/api/contract'
import { Hundred } from '@/features/survival/hundred'
import { cohort, HORIZON_SEC, readout } from '@/features/survival/survival'

import { dexName, fmtAge, fmtPrice, splitHeadline } from './format'
import { color, font, LABEL_TEXT, objectColors, SITE, tnum } from './theme'
import { TokenMark } from './token-mark'
import { Glyph } from './wordmark'

/** 1080×1350 share image (H1 share.png), laid out at 360×450 and captured at 3×. Frozen end state of the dots. */
export function ShareCard({ verdict: v }: { verdict: Verdict }) {
  const head = splitHeadline(v.headline)
  const hasDots = v.neighbors.length > 0
  const date = new Date(v.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  return (
    <View style={styles.page}>
      <View style={styles.top}>
        <View style={styles.wm}>
          <Glyph size={12} />
          <Text style={styles.word}>Sellby</Text>
        </View>
        <Text style={styles.meta}>{date}</Text>
      </View>

      <View style={styles.card}>
        <View style={styles.trow}>
          <TokenMark symbol={v.symbol} seed={v.mint} imageUrl={v.imageUrl} size={26} />
          <View style={{ flex: 1 }}>
            <Text style={styles.tk} numberOfLines={1}>
              ${v.symbol}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {fmtAge(v.ageSec)}
              {v.dex ? ` · ${dexName(v.dex)}` : ''}
            </Text>
          </View>
          <Text style={styles.price}>{fmtPrice(v.priceUsd)}</Text>
        </View>

        {hasDots ? (
          <>
            <View style={styles.body}>
              <Hundred neighbors={v.neighbors} seed={v.mint} size={160} colors={objectColors} frozen />
              <View style={{ flex: 1, justifyContent: 'space-between', paddingVertical: 2 }}>
                <Text style={styles.label}>{LABEL_TEXT[v.label]}</Text>
                {v.sellBy ? (
                  <View>
                    <Text style={styles.count}>{v.sellBy.alive24}</Text>
                    <Text style={styles.meta}>of {v.sellBy.n} still here</Text>
                  </View>
                ) : null}
              </View>
            </View>
            <Text style={[styles.meta, { marginTop: 12 }]}>
              {readout(cohort(v.neighbors, v.mint), HORIZON_SEC, '+24 hours')}
            </Text>
          </>
        ) : (
          <Text style={[styles.label, { marginTop: 14 }]}>{LABEL_TEXT[v.label]}</Text>
        )}

        <Text style={styles.sellby}>
          {head.before}
          {head.mark ? <Text style={styles.mark}>{` ${head.mark} `}</Text> : null}
          {head.after}
        </Text>
      </View>

      <View style={styles.foot}>
        <Text style={styles.footText}>Share any Solana token to Sellby · {SITE.replace('https://', '')}</Text>
        <Text style={styles.footText}>Data by CoinGecko API</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { width: 360, height: 450, backgroundColor: color.ground, paddingHorizontal: 23, paddingTop: 20 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  wm: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  word: { fontFamily: font.displaySemi, fontSize: 15, letterSpacing: -0.5, color: color.ink },
  card: {
    marginTop: 18,
    backgroundColor: color.card,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair,
    padding: 15,
  },
  trow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  tk: { fontFamily: font.uiSemi, fontSize: 13, lineHeight: 16, color: color.ink, ...tnum },
  price: { fontFamily: font.uiSemi, fontSize: 12, color: color.ink, ...tnum },
  meta: { fontFamily: font.ui, fontSize: 10, lineHeight: 13, color: color.muted, ...tnum },
  body: { marginTop: 14, flexDirection: 'row', gap: 12, height: 160 },
  label: { fontFamily: font.display, fontSize: 28, lineHeight: 28, letterSpacing: -1.1, color: color.ink },
  count: { fontFamily: font.uiSemi, fontSize: 26, lineHeight: 28, letterSpacing: -0.9, color: color.ink, ...tnum },
  sellby: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.hair2,
    fontFamily: font.ui,
    fontSize: 14.5,
    lineHeight: 21,
    color: color.ink,
    ...tnum,
  },
  mark: { backgroundColor: color.lime, fontFamily: font.uiSemi },
  foot: {
    position: 'absolute',
    left: 23,
    right: 23,
    bottom: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  footText: { fontFamily: font.ui, fontSize: 8, color: color.muted },
})
