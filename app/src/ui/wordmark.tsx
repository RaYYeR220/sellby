import { StyleSheet, Text, View } from 'react-native'

import { color, font } from './theme'

const DOTS: Array<[number, number, number]> = [
  // x, y, size — a tiny frozen Hundred: some dots alive, some specks
  [0, 0, 4.5],
  [7, 0, 2],
  [14, 0, 4.5],
  [0, 7, 2],
  [7, 7, 5.5],
  [14, 7, 2],
  [0, 14, 4],
  [7, 14, 2],
  [14, 14, 2],
]

export function Glyph({ size = 19 }: { size?: number }) {
  const k = size / 19
  return (
    <View style={{ width: size, height: size }}>
      {DOTS.map(([x, y, s], i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            left: (x + 2.5 - s / 2) * k,
            top: (y + 2.5 - s / 2) * k,
            width: s * k,
            height: s * k,
            borderRadius: (s * k) / 2,
            backgroundColor: color.ink,
            opacity: s < 3 ? 0.5 : 1,
          }}
        />
      ))}
    </View>
  )
}

export function Wordmark() {
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel="Sellby">
      <Glyph />
      <Text style={styles.text}>Sellby</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { fontFamily: font.displaySemi, fontSize: 22, letterSpacing: -0.8, color: color.ink },
})
