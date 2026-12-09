import { Tabs } from 'expo-router'

import { color, font, space } from '@/ui/theme'

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: color.ground },
        tabBarActiveTintColor: color.ink,
        tabBarInactiveTintColor: color.muted,
        tabBarStyle: { backgroundColor: color.ground, borderTopColor: color.hair2, height: 64 },
        tabBarLabelStyle: { fontFamily: font.uiSemi, fontSize: 13, marginBottom: space(2) },
        tabBarIconStyle: { display: 'none' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Check' }} />
      <Tabs.Screen name="holdings" options={{ title: 'Holdings' }} />
      <Tabs.Screen name="ledger" options={{ title: 'Ledger' }} />
      <Tabs.Screen name="me" options={{ title: 'You' }} />
    </Tabs>
  )
}
