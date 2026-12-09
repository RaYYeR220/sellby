import Ionicons from '@expo/vector-icons/Ionicons'
import * as Clipboard from 'expo-clipboard'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError } from '@/api/client'
import { recentChecks, type RecentCheck } from '@/features/recent/recent'
import { looksLikeToken, openFromText } from '@/features/sellby/open-resolution'
import { MicroHundred } from '@/features/survival/hundred'
import { fmtClock } from '@/ui/format'
import { Card } from '@/ui/kit'
import { ScreenHeader, SectionTitle } from '@/ui/screen'
import { color, font, LABEL_TEXT, objectColors, radius, space, type } from '@/ui/theme'

function shorten(s: string) {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > 28 ? `${t.slice(0, 12)}…${t.slice(-8)}` : t
}

export default function CheckScreen() {
  const insets = useSafeAreaInsets()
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
    if (!input.trim()) return
    setBusy(key)
    setHint(null)
    try {
      setHint(await openFromText(input))
    } catch (e) {
      setHint(e instanceof ApiError ? (e.hint ?? e.code) : 'Could not reach Sellby. Check your connection.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: space(6), paddingTop: insets.top + space(2), paddingBottom: space(10), gap: space(3) }}
    >
      <ScreenHeader title="Check a token" sub="Paste an address or a link. Or share a token to Sellby straight from X or Telegram." />

      <View style={styles.inputCard}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Token address or link"
          placeholderTextColor={color.muted}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
          onSubmitEditing={() => void check(text, 'input')}
          returnKeyType="search"
          accessibilityLabel="Token address, link or ticker"
        />
        {text ? (
          <Pressable style={styles.inlineBtn} onPress={() => void check(text, 'input')} disabled={busy === 'input'}>
            <Text style={styles.inlineBtnText}>{busy === 'input' ? 'Checking…' : 'Check'}</Text>
          </Pressable>
        ) : (
          <Pressable style={styles.inlineBtn} onPress={() => void Clipboard.getStringAsync().then((s) => s && setText(s.trim()))}>
            <Text style={styles.inlineBtnText}>Paste</Text>
          </Pressable>
        )}
      </View>

      <Pressable style={styles.scanBtn} onPress={() => router.push('/scan')} accessibilityRole="button">
        <Ionicons name="qr-code-outline" size={18} color={color.ink} />
        <Text style={styles.scanText}>Scan QR code</Text>
      </Pressable>

      {clip && clip !== text ? (
        <Card style={styles.clipCard}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.small}>On your clipboard</Text>
            <Text style={styles.clipValue} numberOfLines={1}>
              {shorten(clip)}
            </Text>
          </View>
          <Pressable style={styles.inkBtn} onPress={() => void check(clip, 'clip')} disabled={busy === 'clip'}>
            <Text style={styles.inkBtnText}>{busy === 'clip' ? '…' : 'Check'}</Text>
          </Pressable>
        </Card>
      ) : null}

      {hint ? (
        <Card>
          <Text style={type.body}>{hint}</Text>
        </Card>
      ) : null}

      {recent.length ? (
        <>
          <SectionTitle>Recent checks</SectionTitle>
          <Card style={{ paddingVertical: 0, paddingHorizontal: 16 }}>
            {recent.map((r, i) => (
              <Pressable
                key={r.mint}
                style={[styles.row, i > 0 && styles.rowDivider]}
                onPress={() => router.push({ pathname: '/verdict/[mint]', params: { mint: r.mint, pool: r.pool } })}
                accessibilityRole="button"
              >
                <MicroHundred neighbors={r.neighbors} seed={r.mint} colors={objectColors} size={32} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.sym} numberOfLines={1}>
                    ${r.symbol || '?'}
                  </Text>
                  <Text style={styles.small}>checked {fmtClock(r.at)}</Text>
                </View>
                <Text style={styles.label}>{LABEL_TEXT[r.label]}</Text>
                <Ionicons name="chevron-forward" size={16} color={color.muted} />
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}

      <Text style={[styles.small, { textAlign: 'center', marginTop: space(2) }]}>Data by CoinGecko API</Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  inputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: color.card,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair,
    paddingLeft: 18,
    paddingRight: 8,
    height: 64,
  },
  input: { flex: 1, fontFamily: font.uiRegular, fontSize: 16, color: color.ink, height: 64 },
  inlineBtn: { height: 44, paddingHorizontal: 16, borderRadius: radius.btn - 2, borderWidth: StyleSheet.hairlineWidth, borderColor: color.hair2, alignItems: 'center', justifyContent: 'center', backgroundColor: color.card },
  inlineBtnText: { fontFamily: font.uiSemi, fontSize: 15, color: color.ink },
  scanBtn: {
    height: 56,
    borderRadius: radius.btn,
    backgroundColor: color.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  scanText: { fontFamily: font.uiSemi, fontSize: 16, color: color.ink },
  clipCard: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  clipValue: { fontFamily: font.ui, fontSize: 15, color: color.ink },
  inkBtn: { height: 40, paddingHorizontal: 16, borderRadius: radius.btn - 4, backgroundColor: color.ink, alignItems: 'center', justifyContent: 'center' },
  inkBtnText: { fontFamily: font.uiSemi, fontSize: 14, color: color.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hair2 },
  sym: { fontFamily: font.uiSemi, fontSize: 16, color: color.ink },
  small: { fontFamily: font.ui, fontSize: 12.5, lineHeight: 16, color: color.muted },
  label: { fontFamily: font.ui, fontSize: 14, color: color.ink },
})
