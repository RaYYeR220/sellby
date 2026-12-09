import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { color, layout, type } from './theme'
import { Wordmark } from './wordmark'

/** Tab screen header (H1 .bar + .pt + .lede): wordmark, title, one-line purpose. */
export function ScreenHeader({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <View style={styles.wrap}>
      <View style={styles.top}>
        <Wordmark />
        {right}
      </View>
      <Text style={[type.page, styles.title]} accessibilityRole="header">
        {title}
      </Text>
      {sub ? <Text style={type.lede}>{sub}</Text> : null}
    </View>
  )
}

/** The scrolling body every tab shares: 24 dp margins, 12 dp between blocks, room under the last one. */
export function TabScreen({
  title,
  sub,
  right,
  children,
}: {
  title: string
  sub?: string
  right?: ReactNode
  children: ReactNode
}) {
  const insets = useSafeAreaInsets()
  return (
    <ScrollView
      style={styles.screen}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.body, { paddingTop: insets.top }]}
    >
      <ScreenHeader title={title} sub={sub} right={right} />
      {children}
    </ScrollView>
  )
}

/** Section heading inside a screen (H1 .sect): 26 dp above, 10 dp below. */
export function SectionTitle({ children }: { children: string }) {
  return (
    <Text style={[type.sect, styles.section]} accessibilityRole="header">
      {children}
    </Text>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  body: { paddingHorizontal: layout.page, paddingBottom: 40, gap: layout.gap },
  wrap: { marginBottom: 10 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56 },
  title: { marginTop: 10, marginBottom: 10 },
  section: { marginTop: 14, marginBottom: -2, marginHorizontal: 4 },
})
