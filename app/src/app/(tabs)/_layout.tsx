import Ionicons from '@expo/vector-icons/Ionicons'
import { Tabs } from 'expo-router'
import { useState, type ComponentProps } from 'react'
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

/** M3 bottom navigation (H1 .bnav): a 64×32 indicator behind the icon, the pressed state washes the same pill. */
function TabItem({
  label,
  focused,
  icons,
  onPress,
}: {
  label: string
  focused: boolean
  icons: [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]
  onPress: () => void
}) {
  const [kbFocus, setKbFocus] = useState(false)
  return (
    <Pressable
      style={styles.item}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      onPress={onPress}
      onFocus={() => setKbFocus(true)}
      onBlur={() => setKbFocus(false)}
    >
      {({ pressed }) => (
        <>
          <View
            style={[
              styles.pill,
              focused && styles.pillOn,
              pressed && !focused && styles.pillPressed,
              kbFocus && styles.pillFocus,
            ]}
          >
            <Ionicons name={focused ? icons[0] : icons[1]} size={20} color={focused ? color.ink : color.muted} />
          </View>
          <Text
            style={[
              styles.label,
              { color: focused ? color.ink : color.muted, fontFamily: focused ? font.uiSemi : font.ui },
            ]}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  )
}

function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]}>
      {state.routes.map((route, i) => {
        const focused = state.index === i
        const { options } = descriptors[route.key]!
        return (
          <TabItem
            key={route.key}
            label={(options.title ?? route.name) as string}
            focused={focused}
            icons={ICONS[route.name] ?? ['ellipse', 'ellipse-outline']}
            onPress={() => {
              const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true }) as
                { defaultPrevented?: boolean } | undefined
              if (!focused && !e?.defaultPrevented) navigateToTab(route.key)
            }}
          />
        )
      })}
    </View>
  )
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.ground } }}
      tabBar={(p) => <TabBar {...p} />}
    >
      <Tabs.Screen name="index" options={{ title: 'Check' }} />
      <Tabs.Screen name="holdings" options={{ title: 'Holdings' }} />
      <Tabs.Screen name="ledger" options={{ title: 'Ledger' }} />
      <Tabs.Screen name="me" options={{ title: 'You' }} />
    </Tabs>
  )
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: color.ground,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.hair2,
  },
  item: { flex: 1, height: 80, alignItems: 'center', justifyContent: 'center', gap: 4 },
  pill: { width: 64, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: color.selected },
  pillPressed: { backgroundColor: color.press },
  pillFocus: { outlineWidth: 2, outlineColor: color.ink, outlineStyle: 'solid', outlineOffset: 2 },
  label: { fontSize: 12, lineHeight: 16 },
})
