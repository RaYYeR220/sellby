import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api, ApiError, getSession } from '@/api/client'
import type { Holding } from '@/api/contract'
import { registerForAlarms } from '@/features/push/push'
import { recentChecks } from '@/features/recent/recent'
import { useSellbyWallet } from '@/features/sellby/use-sellby-wallet'
import { MicroHundred } from '@/features/survival/hundred'
import { fmtClock, fmtPrice, fmtUsd } from '@/ui/format'
import { Button, Card } from '@/ui/kit'
import { ScreenHeader, SectionTitle } from '@/ui/screen'
import { color, font, LABEL_TEXT, objectColors, radius, space, tnum, type } from '@/ui/theme'

function HoldingRow({ h, first, onToggle }: { h: Holding; first: boolean; onToggle: (on: boolean) => void }) {
  const neighbors = useMemo(() => recentChecks().find((r) => r.mint === h.mint)?.neighbors ?? [], [h.mint])
  const meta = [fmtPrice(h.priceUsd), h.valueUsd != null ? `${fmtUsd(h.valueUsd)} held` : null, h.label ? LABEL_TEXT[h.label] : null].filter(Boolean).join(' · ')
  return (
    <View style={[styles.row, !first && styles.rowDivider]}>
      <View style={styles.rowMain}>
        <View style={styles.micro}>
          {neighbors.length ? <MicroHundred neighbors={neighbors} seed={h.mint} colors={objectColors} size={32} /> : <View style={styles.microEmpty} />}
        </View>
        <Pressable style={styles.rowText} onPress={() => router.push({ pathname: '/verdict/[mint]', params: { mint: h.mint } })} accessibilityRole="button" accessibilityHint="Opens the verdict">
          <Text style={styles.sym} numberOfLines={1}>
            ${h.symbol}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        </Pressable>
        <Switch
          value={h.watched}
          onValueChange={onToggle}
          trackColor={{ true: color.ink, false: color.back2 }}
          thumbColor={color.card}
          accessibilityLabel={`Exit alarms for ${h.symbol}`}
        />
      </View>
      {h.lastAlarm ? (
        <View style={styles.alarm}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.alarmTitle}>Exit check · {fmtClock(h.lastAlarm.at)}</Text>
            <Text style={styles.alarmBody} numberOfLines={2}>
              {h.lastAlarm.body}
            </Text>
          </View>
          <Pressable style={styles.exitBtn} onPress={() => router.push({ pathname: '/exit/[mint]', params: { mint: h.mint } })} accessibilityRole="button">
            <Text style={styles.exitText}>Exit now</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  )
}

export default function HoldingsScreen() {
  const insets = useSafeAreaInsets()
  const wallet = useSellbyWallet()
  const qc = useQueryClient()
  const [signedIn, setSignedIn] = useState(Boolean(getSession()))
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const q = useQuery({ queryKey: ['holdings'], queryFn: api.holdings, enabled: signedIn })

  useFocusEffect(
    useCallback(() => {
      setSignedIn(Boolean(getSession()))
    }, []),
  )

  async function connect() {
    setBusy(true)
    setNote(null)
    try {
      const s = await wallet.signIn()
      setSignedIn(true)
      if (s.pro.via === 'sgt') setNote('Seeker Genesis holder: Pro is on, so you can watch everything you hold.')
      await registerForAlarms()
    } catch (e) {
      setNote(e instanceof ApiError ? (e.hint ?? e.code) : 'The wallet did not sign in.')
    } finally {
      setBusy(false)
    }
  }

  async function toggle(mint: string, on: boolean) {
    setNote(null)
    try {
      if (on) {
        await api.watch(mint)
        const r = await registerForAlarms()
        if (r === 'denied') setNote('Notifications are off for Sellby in Android settings, so alarms will only show here.')
      } else await api.unwatch(mint)
      await qc.invalidateQueries({ queryKey: ['holdings'] })
    } catch (e) {
      if (e instanceof ApiError && e.code === 'pro_required') setNote('Free accounts watch 3 tokens. Unlock Pro on the You tab to watch more.')
      else setNote(e instanceof ApiError ? (e.hint ?? e.code) : 'Could not change the watch.')
    }
  }

  const items = q.data?.items ?? []
  const watching = items.filter((i) => i.watched)
  const others = items.filter((i) => !i.watched)

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingHorizontal: space(6), paddingTop: insets.top + space(2), paddingBottom: space(10) }}>
      <ScreenHeader title="Holdings" sub="Sellby watches the pool of everything you hold and sends an exit check the moment one starts draining." />

      {!signedIn ? (
        <Card style={{ gap: space(3) }}>
          <Text style={type.body}>Sign in with your wallet. It costs nothing and moves no funds.</Text>
          <Button label="Connect wallet" kind="ink" busy={busy} onPress={() => void connect()} />
        </Card>
      ) : null}

      {note ? (
        <Card style={{ marginBottom: space(3) }}>
          <Text style={type.body}>{note}</Text>
        </Card>
      ) : null}

      {signedIn && q.isLoading ? <Text style={type.readout}>Reading your wallet from CoinGecko…</Text> : null}
      {signedIn && q.isError ? (
        <Card style={{ gap: space(3) }}>
          <Text style={type.body}>{q.error instanceof ApiError ? (q.error.hint ?? q.error.code) : 'Could not read your wallet.'}</Text>
          <Button label="Try again" kind="secondary" onPress={() => void q.refetch()} />
        </Card>
      ) : null}

      {signedIn && q.isSuccess ? (
        <>
          {q.data.totalUsd != null ? <Text style={[type.readout, { marginBottom: space(2), marginHorizontal: 4 }]}>{fmtUsd(q.data.totalUsd)} on Solana</Text> : null}
          {watching.length ? (
            <>
              <SectionTitle>Watching</SectionTitle>
              <Card style={styles.list}>
                {watching.map((h, i) => (
                  <HoldingRow key={h.mint} h={h} first={i === 0} onToggle={(on) => void toggle(h.mint, on)} />
                ))}
              </Card>
            </>
          ) : null}
          {others.length ? (
            <>
              <SectionTitle>{watching.length ? 'Not watched' : 'Your tokens'}</SectionTitle>
              <Card style={styles.list}>
                {others.map((h, i) => (
                  <HoldingRow key={h.mint} h={h} first={i === 0} onToggle={(on) => void toggle(h.mint, on)} />
                ))}
              </Card>
            </>
          ) : null}
          {!items.length ? <Text style={type.body}>No Solana tokens worth more than $0.50 in this wallet.</Text> : null}
          <View style={styles.foot}>
            <Text style={styles.src}>Data by CoinGecko API</Text>
            <Text style={styles.src}>Free: 3 alarms · Pro: unlimited</Text>
          </View>
        </>
      ) : null}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  list: { paddingVertical: 0, paddingHorizontal: 16 },
  row: { paddingVertical: 14, gap: 10 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hair2 },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  micro: { width: 32, height: 32 },
  microEmpty: { width: 32, height: 32, borderRadius: 8, backgroundColor: color.back2 },
  rowText: { flex: 1, gap: 3 },
  sym: { fontFamily: font.uiSemi, fontSize: 16, lineHeight: 19, color: color.ink },
  meta: { fontFamily: font.ui, fontSize: 12.5, lineHeight: 16, color: color.muted, ...tnum },
  alarm: {
    marginLeft: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: color.back1,
    borderRadius: 14,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 8,
  },
  alarmTitle: { fontFamily: font.uiSemi, fontSize: 13, lineHeight: 17, color: color.ink, ...tnum },
  alarmBody: { fontFamily: font.uiRegular, fontSize: 13, lineHeight: 17, color: color.muted },
  exitBtn: { height: 36, paddingHorizontal: 14, borderRadius: radius.btn - 4, backgroundColor: color.lime, alignItems: 'center', justifyContent: 'center' },
  exitText: { fontFamily: font.uiSemi, fontSize: 14, color: color.onLime },
  foot: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, paddingTop: space(3) },
  src: { fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.muted },
})
