import '../global.css'

import { Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold } from '@expo-google-fonts/figtree'
import { useFonts } from 'expo-font'
import { router, Stack } from 'expo-router'
import { useShareIntentContext } from 'expo-share-intent'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'

import { SellbyProviders } from '@/features/core/sellby-providers'
import { ensureAlarmChannel, listenForAlarmTaps } from '@/features/push/push'
import { color } from '@/ui/theme'

void SplashScreen.preventAutoHideAsync()

export default function RootLayout() {
  const [loaded, fontError] = useFonts({
    'GeneralSans-Regular': require('../../assets/fonts/GeneralSans-Regular.ttf'),
    'GeneralSans-Medium': require('../../assets/fonts/GeneralSans-Medium.ttf'),
    'GeneralSans-Semibold': require('../../assets/fonts/GeneralSans-Semibold.ttf'),
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
  })

  console.log('[sellby] layout', loaded, fontError?.message ?? null)
  useEffect(() => {
    if (fontError) console.warn('font load failed', fontError.message)
    if (loaded || fontError) void SplashScreen.hideAsync()
  }, [loaded, fontError])

  if (!loaded && !fontError) return null

  return (
    <SellbyProviders>
      <StatusBar style="dark" />
      <Bootstrap />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground }, animation: 'fade_from_bottom' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="verdict/[mint]" />
        <Stack.Screen name="choose" />
        <Stack.Screen name="scan" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="shared" />
        <Stack.Screen name="exit/[mint]" />
      </Stack>
    </SellbyProviders>
  )
}

/** App-wide listeners: the alarm channel, taps on alarms, and incoming shares. */
function Bootstrap() {
  const { hasShareIntent } = useShareIntentContext()
  useEffect(() => {
    void ensureAlarmChannel()
    return listenForAlarmTaps()
  }, [])
  useEffect(() => {
    if (hasShareIntent) router.push('/shared')
  }, [hasShareIntent])
  return null
}
