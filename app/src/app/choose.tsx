import { router, useLocalSearchParams } from 'expo-router'
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { Resolution } from '@/api/contract'
import { Attribution, Card, Hairline } from '@/ui/kit'
import { color, font, space, tnum, type } from '@/ui/theme'

function usd(v: number) {
  return v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}k` : `$${Math.round(v)}`
}

/** Several tokens share the ticker: list them by liquidity, and say plainly that the rest are likely copies. */
export default function ChooseScreen() {
  const insets = useSafeAreaInsets()
  const { data } = useLocalSearchParams<{ data: string }>()
  const r = JSON.parse(data ?? '{}') as Extract<Resolution, { status: 'choose' }>
  const clones = r.candidates.filter((c) => c.isLikelyClone).length

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space(4) }]}>
      <FlatList
        data={r.candidates}
        keyExtractor={(c) => c.mint}
        contentContainerStyle={{ padding: space(4) }}
        ListHeaderComponent={
          <Card style={{ marginBottom: space(4), gap: space(2) }}>
            <Text style={type.title}>
              {r.candidates.length} tokens are called ${r.query}
            </Text>
            <Text style={type.body}>
              {clones} of them are most likely copies. The one with the most money in its pool is usually the original, but check the address in the post you saw.
            </Text>
          </Card>
        }
        ItemSeparatorComponent={Hairline}
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => router.replace({ pathname: '/verdict/[mint]', params: { mint: item.mint, pool: item.pool } })}>
            <Text style={[type.num, { width: 36 }]}>#{item.rank}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontFamily: font.uiSemi }]} numberOfLines={1}>
                {item.name || item.symbol}
              </Text>
              <Text style={type.small} numberOfLines={1}>
                {item.mint.slice(0, 6)}…{item.mint.slice(-6)} · {item.ageHours < 48 ? `${Math.round(item.ageHours)} h old` : `${Math.round(item.ageHours / 24)} d old`}
                {item.isLikelyClone ? ' · likely a copy' : ''}
              </Text>
            </View>
            <Text style={[type.body, tnum]}>{usd(item.reserveUsd)}</Text>
          </Pressable>
        )}
        ListFooterComponent={<Attribution />}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
})
