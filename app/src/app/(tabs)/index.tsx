import Ionicons from '@expo/vector-icons/Ionicons'
import * as Clipboard from 'expo-clipboard'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native'

import { ApiError } from '@/api/client'
import { recentChecks, type RecentCheck } from '@/features/recent/recent'
import { looksLikeToken, openFromText } from '@/features/sellby/open-resolution'
import { fmtWhen } from '@/ui/format'
import { Button, Foot, ListCard, ListRow, Note, Tap } from '@/ui/kit'
import { SectionTitle, TabScreen } from '@/ui/screen'
import { TokenMark } from '@/ui/token-mark'
import { color, font, LABEL_TEXT, layout, radius, rowLabelText, type } from '@/ui/theme'

function shorten(s: string) {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > 28 ? `${t.slice(0, 12)}…${t.slice(-8)}` : t
}

export default function CheckScreen() {
  const [text, setText] = useState('')
  const [clip, setClip] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [recent, setRecent] = useState<RecentCheck[]>([])

  useFocusEffect(
    useCallback(() => {
      setRecent(recentChecks())
      void Clipboard.getStringAsync().then((s) => setClip(s && looksLikeToken(s) ? s.trim() : null))
    }, []),
  )

  async function check(input: string, key: string) {
    if (!input.trim() || busy) return
    setBusy(key)
    setHint(null)
    try {
      const h = await openFromText(input)
      setHint(h)
      if (!h && key === 'input') setText('')
    } catch (e) {
      setHint(e instanceof ApiError ? (e.hint ?? e.code) : 'Could not reach Sellby. Check your connection.')
    } finally {
      setBusy(null)
    }
  }

  async function paste() {
    const s = (await Clipboard.getStringAsync()).trim()
    if (s) {
      setText(s)
      setHint(null)
    } else setHint('Your clipboard is empty. Copy a token address or a link first.')
  }

  return (
    <TabScreen
      title="Check a token"
      sub="Paste an address or a link. Or share a token to Sellby straight from X or Telegram."
    >
      <View style={styles.field}>
        <TextInput
          value={text}
          onChangeText={(t) => {
            setText(t)
            if (hint) setHint(null)
          }}
          placeholder="Token address or link"
          placeholderTextColor={color.muted}
          cursorColor={color.ink}
          selectionColor={color.lime}
          selectionHandleColor={color.ink}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
          onSubmitEditing={() => void check(text, 'input')}
          returnKeyType="search"
          accessibilityLabel="Token address, link or ticker"
        />
        <Tap
          style={styles.fieldBtn}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={text ? 'Check' : 'Paste'}
          disabled={busy === 'input'}
          onPress={() => (text ? void check(text, 'input') : void paste())}
        >
          {busy === 'input' ? (
            <ActivityIndicator color={color.ink} size="small" />
          ) : (
            <Text style={styles.fieldBtnText}>{text ? 'Check' : 'Paste'}</Text>
          )}
        </Tap>
      </View>

      {hint ? <Note>{hint}</Note> : null}

      <Button label="Scan QR code" kind="secondary" icon="qr-code-outline" onPress={() => router.push('/scan')} />

      {clip && clip !== text ? (
        <Tap
          style={styles.clip}
          onPress={() => void check(clip, 'clip')}
          accessibilityRole="button"
          accessibilityLabel={`Check what's on your clipboard: ${shorten(clip)}`}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.small}>On your clipboard</Text>
            <Text style={styles.clipValue} numberOfLines={1}>
              {shorten(clip)}
            </Text>
          </View>
          <View style={styles.clipGo}>
            {busy === 'clip' ? (
              <ActivityIndicator color={color.card} size="small" />
            ) : (
              <Text style={styles.clipGoText}>Check</Text>
            )}
          </View>
        </Tap>
      ) : null}

      {recent.length ? (
        <>
          <SectionTitle>Recent checks</SectionTitle>
          <ListCard>
            {recent.map((r, i) => (
              <ListRow
                key={r.mint}
                first={i === 0}
                onPress={() => router.push({ pathname: '/verdict/[mint]', params: { mint: r.mint, pool: r.pool } })}
                accessibilityLabel={`$${r.symbol || '?'}, ${LABEL_TEXT[r.label]}, checked ${fmtWhen(r.at)}`}
              >
                <TokenMark symbol={r.symbol} seed={r.mint} neighbors={r.neighbors} />
                <View style={styles.rowText}>
                  <Text style={type.tk} numberOfLines={1}>
                    ${r.symbol || '?'}
                  </Text>
                  <Text style={type.meta} numberOfLines={1}>
                    checked {fmtWhen(r.at)}
                  </Text>
                </View>
                <Text style={type.rowLabel}>{rowLabelText(r.label)}</Text>
                <Ionicons name="chevron-forward" size={16} color={color.muted} />
              </ListRow>
            ))}
          </ListCard>
        </>
      ) : null}

      <View style={{ marginTop: 2 }}>
        <Foot />
      </View>
    </TabScreen>
  )
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: color.card,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair,
    paddingLeft: layout.card,
    paddingRight: 8,
    height: 60,
  },
  input: { flex: 1, fontFamily: font.uiRegular, fontSize: 16, color: color.ink, height: 60, paddingVertical: 0 },
  fieldBtn: {
    height: 44,
    minWidth: 76,
    paddingHorizontal: 16,
    borderRadius: radius.small,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldBtnText: { fontFamily: font.uiSemi, fontSize: 15, color: color.ink },
  clip: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingLeft: 16,
    paddingRight: 8,
    borderRadius: radius.btn,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair2,
  },
  clipValue: { fontFamily: font.uiSemi, fontSize: 15, lineHeight: 20, color: color.ink },
  clipGo: {
    height: 40,
    minWidth: 72,
    paddingHorizontal: 14,
    borderRadius: radius.small,
    backgroundColor: color.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clipGoText: { fontFamily: font.uiSemi, fontSize: 14, color: color.card },
  rowText: { flex: 1, gap: 4, minWidth: 0 },
})
