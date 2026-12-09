import { CameraView, useCameraPermissions } from 'expo-camera'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useRef, useState } from 'react'
import { AppState, Linking, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError } from '@/api/client'
import { openFromText } from '@/features/sellby/open-resolution'
import { Button, goBack, Note, TopBar } from '@/ui/kit'
import { color, layout, radius, type } from '@/ui/theme'

export default function ScanScreen() {
  const insets = useSafeAreaInsets()
  const [permission, requestPermission, getPermission] = useCameraPermissions()
  const [hint, setHint] = useState<string | null>(null)
  const handled = useRef(false)

  // Coming back from Android settings: pick up a permission that was just switched on.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void getPermission()
    })
    return () => sub.remove()
  }, [getPermission])

  if (!permission) return <View style={styles.ground} />

  if (!permission.granted) {
    const blocked = !permission.canAskAgain
    return (
      <View style={[styles.ground, { paddingTop: insets.top }]}>
        <TopBar title="Scan QR code" />
        <View style={styles.body}>
          <Text style={type.page} accessibilityRole="header">
            Scan a token’s code
          </Text>
          <Text style={type.lede}>
            {blocked
              ? 'Camera access is off for Sellby. Turn it on in Android settings to scan, or paste the address on the Check tab.'
              : 'Sellby uses the camera only to read the QR code. Nothing is recorded or sent anywhere.'}
          </Text>
          <Button
            label={blocked ? 'Open settings' : 'Allow camera'}
            onPress={() => (blocked ? void Linking.openSettings() : void requestPermission())}
            style={{ marginTop: 10 }}
          />
        </View>
      </View>
    )
  }

  return (
    <View style={styles.camera}>
      <StatusBar style="light" />
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={async ({ data }) => {
          if (handled.current) return
          handled.current = true
          try {
            const h = await openFromText(data.replace(/^solana:/i, ''))
            if (h) {
              setHint(h)
              handled.current = false
            }
          } catch (e) {
            setHint(e instanceof ApiError ? (e.hint ?? e.code) : 'Could not read that code.')
            handled.current = false
          }
        }}
      />
      <View style={styles.frame} pointerEvents="none" />
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
        {hint ? <Note>{hint}</Note> : <Text style={styles.prompt}>Point at a token’s QR code</Text>}
        <Button label="Close" kind="secondary" onPress={goBack} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  ground: { flex: 1, backgroundColor: color.ground },
  body: { paddingHorizontal: layout.page, paddingTop: 8, gap: 10 },
  camera: { flex: 1, backgroundColor: color.ink },
  frame: {
    position: 'absolute',
    alignSelf: 'center',
    top: '28%',
    width: 240,
    height: 240,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: color.lime,
  },
  prompt: { ...type.body, color: color.card, textAlign: 'center' },
  bottom: { position: 'absolute', left: layout.page, right: layout.page, bottom: 0, gap: layout.gap },
})
