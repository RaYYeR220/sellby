import { router, useLocalSearchParams } from 'expo-router'
import { FlatList, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { Resolution } from '@/api/contract'
import { fmtAge, fmtUsd } from '@/ui/format'
import { Foot, ListRow, TopBar } from '@/ui/kit'
import { color, font, layout, radius, tnum, type } from '@/ui/theme'

function copiesLine(clones: number, total: number) {
  const check = 'check the address in the post you saw.'
  if (clones === 0) return `None of them look like copies, so ${check}`
  const who = clones === total - 1 ? 'All but one' : String(clones)
  return `${who} of them are most likely copies. The one with the most money in its pool is usually the original, but ${check}`
}

/** Several tokens share the ticker: list them by money in the pool, and say plainly that the rest are likely copies. */
export default function ChooseScreen() {
  const insets = useSafeAreaInsets()
  const { data } = useLocalSearchParams<{ data: string }>()
  const r = JSON.parse(data ?? '{}') as Extract<Resolution, { status: 'choose' }>
  const candidates = r.candidates ?? []
  const clones = candidates.filter((c) => c.isLikelyClone).length

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <TopBar title="Which one?" />
      <FlatList
        data={candidates}
        keyExtractor={(c) => c.mint}
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 32 }]}
        ListHeaderComponent={
          <View style={styles.head}>
            <Text style={type.page} accessibilityRole="header">
              {candidates.length} tokens are called ${r.query}
            </Text>
            <Text style={type.lede}>{copiesLine(clones, candidates.length)}</Text>
          </View>
        }
        renderItem={({ item, index }) => (
          <View
            style={[styles.item, index === 0 && styles.itemFirst, index === candidates.length - 1 && styles.itemLast]}
          >
            <ListRow
              first={index === 0}
              onPress={() =>
                router.replace({ pathname: '/verdict/[mint]', params: { mint: item.mint, pool: item.pool } })
              }
              accessibilityLabel={`Number ${item.rank}, ${item.name || item.symbol}, ${fmtUsd(item.reserveUsd)} in its pool${item.isLikelyClone ? ', likely a copy' : ''}`}
            >
              <Text style={styles.rank}>{item.rank}</Text>
              <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
                <Text style={type.tk} numberOfLines={1}>
                  {item.name || item.symbol}
                </Text>
                <Text style={type.meta} numberOfLines={1}>
                  {item.mint.slice(0, 4)}…{item.mint.slice(-4)} · {fmtAge(item.ageHours * 3600)}
                  {item.isLikelyClone ? ' · likely a copy' : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 5 }}>
                <Text style={type.small}>in pool</Text>
                <Text style={styles.amount}>{fmtUsd(item.reserveUsd)}</Text>
              </View>
            </ListRow>
          </View>
        )}
        ListFooterComponent={
          <View style={{ marginTop: layout.gap }}>
            <Foot />
          </View>
        }
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  body: { paddingHorizontal: layout.page, paddingTop: 2 },
  head: { gap: 10, marginBottom: 22, marginTop: 8 },
  // the list is one card, drawn row by row so FlatList can still virtualise it
  item: {
    backgroundColor: color.card,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair,
    overflow: 'hidden',
  },
  itemFirst: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
  },
  itemLast: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomLeftRadius: radius.card,
    borderBottomRightRadius: radius.card,
  },
  rank: { width: 24, fontFamily: font.uiSemi, fontSize: 14, color: color.muted, textAlign: 'center', ...tnum },
  amount: { fontFamily: font.uiSemi, fontSize: 16, lineHeight: 20, letterSpacing: -0.24, color: color.ink, ...tnum },
})
