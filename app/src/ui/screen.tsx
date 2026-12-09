import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { color, font, space } from './theme'
import { Wordmark } from './wordmark'

/** Tab screen header: wordmark, title, one-line purpose. */
export function ScreenHeader({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <View style={styles.wrap}>
      <View style={styles.top}>
        <Wordmark />
        {right}
      </View>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  )
}

export function SectionTitle({ children }: { children: string }) {
  return <Text style={styles.section}>{children}</Text>
}

const styles = StyleSheet.create({
  wrap: { gap: space(2), marginBottom: space(5) },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 44 },
  title: { marginTop: space(4), fontFamily: font.display, fontSize: 36, lineHeight: 40, letterSpacing: -1.4, color: color.ink },
  sub: { fontFamily: font.uiRegular, fontSize: 15, lineHeight: 21, color: color.muted },
  section: { fontFamily: font.uiSemi, fontSize: 15, lineHeight: 20, color: color.ink, marginTop: space(2), marginBottom: space(2), marginHorizontal: 4 },
})
