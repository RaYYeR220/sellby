import Ionicons from '@expo/vector-icons/Ionicons'
import { Tabs } from 'expo-router'
import type { ComponentProps } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { color, font } from '@/ui/theme'

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]

const ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]> = {
  index: ['search', 'search-outline'],
  holdings: ['albums', 'albums-outline'],
  ledger: ['list', 'list-outline'],
  me: ['person-circle', 'person-circle-outline'],
}

function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom + 6 }]}>
      {state.routes.map((route, i) => {
        const focused = state.index === i
        const { options } = descriptors[route.key]!
        const label = (options.title ?? route.name) as string
        const [on, off] = ICONS[route.name] ?? ['ellipse', 'ellipse-outline']
        return (
          <Pressable
            key={route.key}
            style={styles.item}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            onPress={() => {
              const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true }) as { defaultPrevented?: boolean } | undefined
              if (!focused && !e?.defaultPrevented) navigateToTab(route.key)
            }}
          >
            <View style={[styles.pill, focused && styles.pillOn]}>
              <Ionicons name={focused ? on : off} size={20} color={focused ? color.ink : color.muted} />
            </View>
            <Text style={[styles.label, { color: focused ? color.ink : color.muted, fontFamily: focused ? font.uiSemi : font.ui }]}>{label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.ground } }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="index" options={{ title: 'Check' }} />
      <Tabs.Screen name="holdings" options={{ title: 'Holdings' }} />
      <Tabs.Screen name="ledger" options={{ title: 'Ledger' }} />
      <Tabs.Screen name="me" options={{ title: 'You' }} />
    </Tabs>
  )
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: color.ground, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hair2, paddingTop: 8 },
  item: { flex: 1, alignItems: 'center', gap: 4 },
  pill: { width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: color.back2 },
  label: { fontSize: 12.5 },
})
