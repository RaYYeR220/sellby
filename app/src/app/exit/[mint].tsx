import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Linking, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api, ApiError } from '@/api/client'
import { useSellbyWallet } from '@/features/sellby/use-sellby-wallet'
import { Attribution, Button, Card } from '@/ui/kit'
import { color, LABEL_TEXT, space, type } from '@/ui/theme'

/** Opened from an exit alarm: the fresh verdict and a one-tap sell of the whole position. */
export default function ExitScreen() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const insets = useSafeAreaInsets()
  const wallet = useSellbyWallet()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const q = useQuery({ queryKey: ['verdict', mint, undefined], queryFn: () => api.verdict(mint!) })
  const v = q.data?.status === 'ok' ? q.data.verdict : null

  async function sellAll() {
    setBusy(true)
    setNote(null)
    try {
      const { built, signature } = await wallet.swap({ mint: mint!, side: 'sell', fraction: 1 })
      setNote(`Sold. Price impact ${built.priceImpactPct.toFixed(1)}%.`)
      void Linking.openURL(`https://solscan.io/tx/${signature}`)
    } catch (e) {
      setNote(e instanceof ApiError ? (e.hint ?? e.code) : 'The sale was not sent.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.ground }} contentContainerStyle={{ padding: space(4), paddingTop: insets.top + space(6), gap: space(4) }}>
      <Text style={type.label}>{v ? `Exit $${v.symbol}?` : 'Exit check'}</Text>
      {v ? (
        <Card style={{ gap: space(2) }}>
          <Text style={type.title}>{LABEL_TEXT[v.label]}</Text>
          <Text style={type.body}>{v.headline}</Text>
          {v.reasons.slice(0, 3).map((r) => (
            <Text key={r.id} style={type.body}>
              · {r.sentence}
            </Text>
          ))}
          <Text style={type.body}>{v.exit.sentence}</Text>
        </Card>
      ) : (
        <Text style={type.body}>{q.isLoading ? 'Reading CoinGecko…' : 'No fresh data for this token.'}</Text>
      )}
      <Button label="Sell all of it" kind="ink" busy={busy} onPress={() => void sellAll()} />
      <Button label="Keep it" kind="secondary" onPress={() => router.replace('/holdings')} />
      {note ? (
        <Card style={{ backgroundColor: color.lime }}>
          <Text style={type.body}>{note}</Text>
        </Card>
      ) : null}
      <View>
        <Attribution />
      </View>
    </ScrollView>
  )
}
