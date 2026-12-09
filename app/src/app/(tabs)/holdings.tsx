import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api, ApiError, getSession } from '@/api/client'
import { registerForAlarms } from '@/features/push/push'
import { useSellbyWallet } from '@/features/sellby/use-sellby-wallet'
import { Attribution, Button, Card, Hairline } from '@/ui/kit'
import { color, font, LABEL_TEXT, space, tnum, type } from '@/ui/theme'

export default function HoldingsScreen() {
  const insets = useSafeAreaInsets()
  const wallet = useSellbyWallet()
  const qc = useQueryClient()
  const [signedIn, setSignedIn] = useState(Boolean(getSession()))
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const q = useQuery({ queryKey: ['holdings'], queryFn: api.holdings, enabled: signedIn })

  async function connect() {
    setBusy(true)
    setNote(null)
    try {
      const s = await wallet.signIn()
      setSignedIn(true)
      if (s.pro.via === 'sgt') setNote('Seeker Genesis holder: Pro is on, watch as many tokens as you like.')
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
        if (r === 'denied') setNote('Alarms are off in Android settings, so watched tokens can only be checked here.')
      } else await api.unwatch(mint)
      await qc.invalidateQueries({ queryKey: ['holdings'] })
    } catch (e) {
      if (e instanceof ApiError && e.code === 'pro_required') setNote('Free accounts watch 3 tokens. Unlock Pro in Settings for more.')
      else setNote(e instanceof ApiError ? (e.hint ?? e.code) : 'Could not change the watch.')
    }
  }

  if (!signedIn) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + space(6), padding: space(4) }]}>
        <Card style={{ gap: space(3) }}>
          <Text style={type.title}>Watch what you hold</Text>
          <Text style={type.body}>
            Sign in with your wallet. Sellby reads your Solana tokens from CoinGecko and wakes you up when one of them loses its liquidity, its creator sells, or a sell wall hits.
          </Text>
          <Button label="Connect wallet" kind="ink" busy={busy} onPress={connect} />
          {note ? <Text style={type.body}>{note}</Text> : null}
        </Card>
      </View>
    )
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space(4) }]}>
      <FlatList
        data={q.data?.items ?? []}
        keyExtractor={(h) => h.mint}
        contentContainerStyle={{ padding: space(4) }}
        refreshing={q.isFetching}
        onRefresh={() => void q.refetch()}
        ListHeaderComponent={
          <View style={{ gap: space(3), marginBottom: space(4) }}>
            <Text style={[type.label, { fontSize: 34, lineHeight: 38 }]}>Holdings</Text>
            <Text style={[type.body, tnum, { color: color.muted }]}>
              {q.data?.totalUsd != null ? `$${q.data.totalUsd.toFixed(2)} on Solana` : q.isLoading ? 'Reading your wallet…' : ''}
            </Text>
            {note ? (
              <Card>
                <Text style={type.body}>{note}</Text>
              </Card>
            ) : null}
            {q.isError ? (
              <Card>
                <Text style={type.body}>{q.error instanceof ApiError ? (q.error.hint ?? q.error.code) : 'Could not read your wallet.'}</Text>
              </Card>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={Hairline}
        ListEmptyComponent={q.isSuccess ? <Text style={type.body}>No Solana tokens worth more than $0.50 in this wallet.</Text> : undefined}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: '/verdict/[mint]', params: { mint: item.mint } })}>
              <Text style={[type.body, { fontFamily: font.uiSemi }]}>${item.symbol}</Text>
              <Text style={[type.small, tnum]}>
                {item.valueUsd != null ? `$${item.valueUsd.toFixed(2)}` : '—'}
                {item.label ? ` · ${LABEL_TEXT[item.label]}` : ''}
              </Text>
            </Pressable>
            <View style={{ alignItems: 'center' }}>
              <Switch
                value={item.watched}
                onValueChange={(on) => void toggle(item.mint, on)}
                trackColor={{ true: color.lime, false: color.back2 }}
                thumbColor={color.ink}
                accessibilityLabel={`Exit alarms for ${item.symbol}`}
              />
              <Text style={type.small}>alarm</Text>
            </View>
          </View>
        )}
        ListFooterComponent={<Attribution />}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
})
