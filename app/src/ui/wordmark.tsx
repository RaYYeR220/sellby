import { StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, G } from 'react-native-svg'

import { color, font } from './theme'

/** The brand mark (H1 MARK): a 3×3 frozen Hundred. Four survivors at their sizes, five dead as specks. */
export function Glyph({ size = 22, tint = color.ink }: { size?: number; tint?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 22 22" accessibilityElementsHidden importantForAccessibility="no">
      <G fill={tint}>
        <Circle cx={3.5} cy={3.5} r={2.6} />
        <Circle cx={18.5} cy={3.5} r={3.3} />
        <Circle cx={11} cy={11} r={3.4} />
        <Circle cx={3.5} cy={18.5} r={2.2} />
      </G>
      <G fill={tint} fillOpacity={0.5}>
        <Circle cx={11} cy={3.5} r={1.4} />
        <Circle cx={3.5} cy={11} r={1.4} />
        <Circle cx={18.5} cy={11} r={1.4} />
        <Circle cx={11} cy={18.5} r={1.4} />
        <Circle cx={18.5} cy={18.5} r={1.4} />
      </G>
    </Svg>
  )
}

export function Wordmark() {
  return (
    <View style={styles.row} accessible accessibilityLabel="Sellby">
      <Glyph />
      <Text style={styles.text}>Sellby</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  text: { fontFamily: font.displaySemi, fontSize: 22, lineHeight: 26, letterSpacing: -0.77, color: color.ink },
})
