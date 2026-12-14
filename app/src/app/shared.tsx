import { router } from 'expo-router'
import { useShareIntentContext } from 'expo-share-intent'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError } from '@/api/client'
import { textFromShare } from '@/features/share/read-shared'
import { openFromText } from '@/features/sellby/open-resolution'
import { Hundred } from '@/features/survival/hundred'
import { Button, Card, TopBar } from '@/ui/kit'
import { color, layout, objectColors, type } from '@/ui/theme'

/** Landing route for Android share intents: reads the text or screenshot, then opens the verdict. */
export default function SharedScreen() {
  const insets = useSafeAreaInsets()
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext()
  const [hint, setHint] = useState<string | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (!hasShareIntent || started.current) return
    started.current = true
    void (async () => {
      try {
        const text = await textFromShare(shareIntent)
        resetShareIntent()
        if (!text) {
          setHint('Nothing readable came through. Try sharing the link or the address instead of the post.')
          return
        }
        // On success the verdict (or the clone picker) replaces this screen; only a hint keeps us here.
        const h = await openFromText(text, { replace: true })
        if (h) setHint(h)
      } catch (e) {
        setHint(e instanceof ApiError ? (e.hint ?? e.code) : 'Could not read what you shared. Check your connection.')
      }
    })()
  }, [hasShareIntent, shareIntent, resetShareIntent])

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <TopBar title="Shared with Sellby" onBack={() => router.replace('/')} />
      <View style={styles.body}>
        {hint ? (
          <>
            <Text style={type.page} accessibilityRole="header">
              Nothing to check
            </Text>
            <Text style={type.lede}>{hint}</Text>
            <Button
              label="Paste it instead"
              kind="secondary"
              onPress={() => router.replace('/')}
              style={{ marginTop: 10 }}
            />
          </>
        ) : (
          <Card style={styles.reading}>
            <Hundred neighbors={[]} seed="shared" size={196} colors={objectColors} />
            <Text style={type.readout}>Reading what you shared…</Text>
          </Card>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  body: { paddingHorizontal: layout.page, paddingTop: 8, gap: 10 },
  reading: { alignItems: 'center', paddingVertical: 32, gap: 16 },
})
