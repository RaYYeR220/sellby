import { StyleSheet, Text, View } from 'react-native'

import type { Verdict } from '@/api/contract'
import { Hundred } from '@/features/survival/hundred'

import { dexName, fmtAge, fmtPrice, splitHeadline } from './format'
import { color, font, LABEL_TEXT, objectColors, tnum } from './theme'

/** 1080×1350 share image, rendered at 360×450 and captured at 3×. Frozen end state of the dots. */
export function ShareCard({ verdict: v }: { verdict: Verdict }) {
  const head = splitHeadline(v.headline)
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.word}>Sellby</Text>
        <Text style={styles.meta}>{new Date(v.createdAt).toISOString().slice(0, 10)}</Text>
      </View>
      <View style={{ marginTop: 22 }}>
        <Text style={styles.tk}>${v.symbol}</Text>
        <Text style={styles.meta}>
          {fmtAge(v.ageSec)}
          {v.dex ? ` · ${dexName(v.dex)}` : ''} · {fmtPrice(v.priceUsd)}
        </Text>
      </View>
      <View style={styles.body}>
        {v.neighbors.length ? <Hundred neighbors={v.neighbors} seed={v.mint} size={168} colors={objectColors} frozen /> : null}
        <View style={{ flex: 1, justifyContent: 'space-between' }}>
          <Text style={styles.label}>{LABEL_TEXT[v.label]}</Text>
          {v.sellBy ? (
            <View>
              <Text style={styles.count}>{v.sellBy.alive24}</Text>
              <Text style={styles.meta}>of {v.sellBy.n} still here</Text>
            </View>
          ) : null}
        </View>
      </View>
      <Text style={styles.sellby}>
        {head.before}
        {head.mark ? <Text style={styles.mark}> {head.mark} </Text> : null}
        {head.after}
      </Text>
      <Text style={styles.attr}>Data by CoinGecko API · sellby.vercel.app</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { width: 360, height: 450, backgroundColor: color.card, padding: 24, borderRadius: 0 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  word: { fontFamily: font.displaySemi, fontSize: 18, letterSpacing: -0.6, color: color.ink },
  tk: { fontFamily: font.uiSemi, fontSize: 18, color: color.ink },
  meta: { fontFamily: font.ui, fontSize: 11.5, lineHeight: 15, color: color.muted, ...tnum },
  body: { marginTop: 16, flexDirection: 'row', gap: 12, height: 168 },
  label: { fontFamily: font.display, fontSize: 30, lineHeight: 30, letterSpacing: -1.2, color: color.ink },
  count: { fontFamily: font.uiSemi, fontSize: 30, lineHeight: 32, color: color.ink, ...tnum },
  sellby: { marginTop: 18, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hair2, fontFamily: font.ui, fontSize: 16, lineHeight: 22, color: color.ink },
  mark: { backgroundColor: color.lime, fontFamily: font.uiSemi },
  attr: { position: 'absolute', left: 24, bottom: 18, fontFamily: font.ui, fontSize: 11, color: color.muted },
})
