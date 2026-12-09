import { CameraView, useCameraPermissions } from 'expo-camera'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError } from '@/api/client'
import { openFromText } from '@/features/sellby/open-resolution'
import { Button, Card } from '@/ui/kit'
import { color, radius, space, type } from '@/ui/theme'

export default function ScanScreen() {
  const insets = useSafeAreaInsets()
  const [permission, requestPermission] = useCameraPermissions()
  const [hint, setHint] = useState<string | null>(null)
  const handled = useRef(false)

  if (!permission) return <View style={styles.screen} />
  if (!permission.granted) {
    return (
      <View style={[styles.screen, { padding: space(6), justifyContent: 'center' }]}>
        <Card style={{ gap: space(3) }}>
          <Text style={type.body}>Sellby needs the camera to read a token's QR code. Nothing is recorded.</Text>
          <Button label="Allow camera" onPress={() => void requestPermission()} />
          <Button label="Back" kind="secondary" onPress={() => router.back()} />
        </Card>
      </View>
    )
  }

  return (
    <View style={styles.screen}>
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
      <View style={[styles.frame]} pointerEvents="none" />
      <View style={[styles.bottom, { paddingBottom: insets.bottom + space(4) }]}>
        {hint ? (
          <Card>
            <Text style={type.body}>{hint}</Text>
          </Card>
        ) : (
          <Text style={[type.body, { color: color.card, textAlign: 'center' }]}>Point at a token's QR code</Text>
        )}
        <Button label="Close" kind="secondary" onPress={() => router.back()} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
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
  bottom: { position: 'absolute', left: space(4), right: space(4), bottom: 0, gap: space(3) },
})
