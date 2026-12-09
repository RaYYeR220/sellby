import * as Clipboard from 'expo-clipboard'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError } from '@/api/client'
import { recentChecks, type RecentCheck } from '@/features/recent/recent'
import { looksLikeToken, openFromText } from '@/features/sellby/open-resolution'
import { MicroHundred } from '@/features/survival/hundred'
import { Attribution, Button, Card, Chip, Hairline } from '@/ui/kit'
import { color, font, LABEL_TEXT, objectColors, radius, space, type } from '@/ui/theme'

export default function CheckScreen() {
  const insets = useSafeAreaInsets()
  const [text, setText] = useState('')
  const [clip, setClip] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const [recent, setRecent] = useState<RecentCheck[]>([])

  useFocusEffect(
    useCallback(() => {
      setRecent(recentChecks())
      void Clipboard.getStringAsync().then((s) => setClip(s && looksLikeToken(s) ? s.trim() : null))
    }, []),
  )

  async function check(input: string) {
    if (!input.trim()) return
    setBusy(true)
    setHint(null)
    try {
      setHint(await openFromText(input))
    } catch (e) {
      setHint(e instanceof ApiError ? (e.hint ?? e.code) : 'Could not reach Sellby. Check your connection.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space(4) }]}>
      <FlatList
        data={recent}
        keyExtractor={(r) => r.mint}
        contentContainerStyle={{ paddingHorizontal: space(4), paddingBottom: space(10) }}
        ListHeaderComponent={
          <View style={{ gap: space(4), marginBottom: space(6) }}>
            <View style={{ paddingHorizontal: space(2), gap: space(1) }}>
              <Text style={[type.label, { fontSize: 34, lineHeight: 38 }]}>Every token has a sell-by date.</Text>
              <Text style={[type.body, { color: color.muted }]}>
                Share a token from X or Telegram, paste it, or scan its QR. Sellby shows how long tokens like it lasted.
              </Text>
            </View>
            <Card style={{ gap: space(3) }}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="Token address, link or $TICKER"
                placeholderTextColor={color.muted}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
                onSubmitEditing={() => void check(text)}
                returnKeyType="search"
              />
              <View style={{ flexDirection: 'row', gap: space(3) }}>
                <Button label="Check" kind="primary" busy={busy} onPress={() => void check(text)} style={{ flex: 1 }} />
                <Button label="Scan QR" kind="secondary" onPress={() => router.push('/scan')} style={{ flex: 1 }} />
              </View>
              {clip ? <Chip label={`From clipboard: ${clip.length > 34 ? `${clip.slice(0, 16)}…${clip.slice(-8)}` : clip}`} onPress={() => void check(clip)} /> : null}
              {hint ? <Text style={[type.body, { color: color.ink }]}>{hint}</Text> : null}
            </Card>
            {recent.length ? <Text style={[type.small, { paddingHorizontal: space(2) }]}>Recent checks</Text> : null}
          </View>
        }
        ItemSeparatorComponent={Hairline}
        renderItem={({ item }) => (
          <Pressable
            style={styles.row}
            onPress={() => router.push({ pathname: '/verdict/[mint]', params: { mint: item.mint, pool: item.pool } })}
          >
            <MicroHundred neighbors={item.neighbors} seed={item.mint} colors={objectColors} size={32} />
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontFamily: font.uiSemi }]}>${item.symbol || '?'}</Text>
              <Text style={type.small}>{new Date(item.at).toLocaleString()}</Text>
            </View>
            <Text style={type.body}>{LABEL_TEXT[item.label]}</Text>
          </Pressable>
        )}
        ListFooterComponent={<Attribution />}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  input: {
    height: 52,
    borderRadius: radius.btn,
    backgroundColor: color.back1,
    paddingHorizontal: space(4),
    fontFamily: font.uiRegular,
    fontSize: 15,
    color: color.ink,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3), paddingHorizontal: space(2) },
})
