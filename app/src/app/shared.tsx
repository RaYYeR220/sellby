import { router } from 'expo-router'
import { useShareIntentContext } from 'expo-share-intent'
import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'

import { ApiError } from '@/api/client'
import { textFromShare } from '@/features/share/read-shared'
import { openFromText } from '@/features/sellby/open-resolution'
import { Hundred } from '@/features/survival/hundred'
import { Button, Card } from '@/ui/kit'
import { color, objectColors, space, type } from '@/ui/theme'

/** Landing route for Android share intents: reads the text or screenshot, then opens the verdict. */
export default function SharedScreen() {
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
          setHint('Nothing readable came through. Try sharing the link or the address.')
          return
        }
        const h = await openFromText(text)
        if (h) setHint(h)
        else router.replace('/')
      } catch (e) {
        setHint(e instanceof ApiError ? (e.hint ?? e.code) : 'Could not read what you shared.')
      }
    })()
  }, [hasShareIntent, shareIntent, resetShareIntent])

  return (
    <View style={{ flex: 1, backgroundColor: color.ground, padding: space(6), justifyContent: 'center', gap: space(6) }}>
      {hint ? (
        <Card style={{ gap: space(3) }}>
          <Text style={type.body}>{hint}</Text>
          <Button label="Paste it instead" kind="secondary" onPress={() => router.replace('/')} />
        </Card>
      ) : (
        <View style={{ alignItems: 'center', gap: space(4) }}>
          <Hundred neighbors={[]} seed="shared" size={200} colors={objectColors} />
          <Text style={type.readout}>Reading what you shared…</Text>
        </View>
      )}
    </View>
  )
}
