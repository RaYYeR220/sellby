import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { router } from 'expo-router'
import { Platform } from 'react-native'

import { api, getSession, storage } from '@/api/client'
import { refreshWidget } from '@/widget/task-handler'
import { rememberAlarm } from '@/widget/widget-data'

export const ALARM_CHANNEL = 'alarms'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

export async function ensureAlarmChannel() {
  if (Platform.OS !== 'android') return
  await Notifications.setNotificationChannelAsync(ALARM_CHANNEL, {
    name: 'Exit alarms',
    description: 'Liquidity pulled, creator selling, sell walls and crashes on tokens you watch.',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 180, 120, 180],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  })
}

/** Asks for permission once, then registers this device's FCM token with the signed-in wallet. */
export async function registerForAlarms(): Promise<'granted' | 'denied' | 'no_session' | 'emulator_ok'> {
  if (!getSession()) return 'no_session'
  await ensureAlarmChannel()
  const current = await Notifications.getPermissionsAsync()
  const status = current.granted ? current : await Notifications.requestPermissionsAsync()
  if (!status.granted) return 'denied'
  const token = await Notifications.getDevicePushTokenAsync()
  const value = String(token.data)
  if (storage.getString('fcmToken') !== value) {
    await api.device(value)
    storage.set('fcmToken', value)
  }
  return Device.isDevice ? 'granted' : 'emulator_ok'
}

/** Routes a tapped alarm to the exit screen. Returns an unsubscribe function. */
export function listenForAlarmTaps(): () => void {
  const open = (data: Record<string, unknown> | undefined) => {
    const mint = typeof data?.mint === 'string' ? data.mint : null
    if (mint) router.push({ pathname: '/exit/[mint]', params: { mint } })
  }
  void Notifications.getLastNotificationResponseAsync().then((r) => r && open(r.notification.request.content.data))
  const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data))
  const received = Notifications.addNotificationReceivedListener((n) => {
    rememberAlarm(n.request.content.title ?? 'Exit check', n.request.content.body ?? '')
    refreshWidget()
  })
  return () => {
    sub.remove()
    received.remove()
  }
}
