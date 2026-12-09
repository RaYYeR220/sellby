import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { api, ApiError, getSession } from '@/api/client'
import type { Holding, SessionResponse } from '@/api/contract'
import { registerForAlarms } from '@/features/push/push'
import { recentChecks } from '@/features/recent/recent'
import { fmtPrice, fmtUsd, fmtWhen } from '@/ui/format'
import { Button, ErrorNote, Foot, ListCard, LoadingNote, Note, Tap, Toggle } from '@/ui/kit'
import { SectionTitle, TabScreen } from '@/ui/screen'
import { SignInCard } from '@/ui/sign-in-card'
import { TokenMark } from '@/ui/token-mark'
import { color, layout, rowLabelText, type } from '@/ui/theme'

/** H1 holdings row: mark · symbol and value · plain-text label · watch switch; an exit check sits under it, no box. */
function HoldingRow({
  h,
  first,
  watched,
  onToggle,
}: {
  h: Holding
  first: boolean
  watched: boolean
  onToggle: (on: boolean) => void
}) {
  const neighbors = useMemo(() => recentChecks().find((r) => r.mint === h.mint)?.neighbors ?? [], [h.mint])
  const meta = h.valueUsd != null ? `${fmtUsd(h.valueUsd)} held` : fmtPrice(h.priceUsd)
  const label = rowLabelText(h.label)
  return (
    <View style={!first && styles.divider}>
      <Tap
        style={styles.row}
        onPress={() => router.push({ pathname: '/verdict/[mint]', params: { mint: h.mint } })}
        accessibilityRole="button"
        accessibilityLabel={`$${h.symbol}, ${meta}${label ? `, ${label}` : ''}`}
        accessibilityHint="Opens the verdict"
      >
        <TokenMark symbol={h.symbol} seed={h.mint} neighbors={neighbors} />
        <View style={styles.text}>
          <Text style={type.tk} numberOfLines={1}>
            ${h.symbol}
          </Text>
          <Text style={type.meta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
        {label ? <Text style={type.rowLabel}>{label}</Text> : null}
        <Toggle value={watched} onChange={onToggle} label={`Exit alarms for $${h.symbol}`} />
      </Tap>
      {h.lastAlarm ? (
        <View style={styles.alarm}>
          <Text style={[type.meta, { flex: 1 }]} numberOfLines={1}>
            Exit check sent {fmtWhen(h.lastAlarm.at)}
          </Text>
          <Button
            label="Exit now"
            size="small"
            onPress={() => router.push({ pathname: '/exit/[mint]', params: { mint: h.mint } })}
          />
        </View>
      ) : null}
    </View>
  )
}

export default function HoldingsScreen() {
  const qc = useQueryClient()
  const [signedIn, setSignedIn] = useState(Boolean(getSession()))
  const [note, setNote] = useState<string | null>(null)
  /** Switches flip at once; the server's answer replaces this when the list refetches. */
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const q = useQuery({ queryKey: ['holdings'], queryFn: api.holdings, enabled: signedIn })

  useFocusEffect(
    useCallback(() => {
      setSignedIn(Boolean(getSession()))
    }, []),
  )

  async function onSignedIn(s: SessionResponse) {
    setSignedIn(true)
    setNote(s.pro.via === 'sgt' ? 'Seeker Genesis holder: Pro is on, so you can watch everything you hold.' : null)
    await registerForAlarms()
  }

  async function toggle(mint: string, on: boolean) {
    setNote(null)
    setPending((p) => ({ ...p, [mint]: on }))
    try {
      if (on) {
        await api.watch(mint)
        const r = await registerForAlarms()
        if (r === 'denied')
          setNote('Notifications are off for Sellby in Android settings, so alarms will only show here.')
      } else await api.unwatch(mint)
      await qc.invalidateQueries({ queryKey: ['holdings'] })
    } catch (e) {
      if (e instanceof ApiError && e.code === 'pro_required')
        setNote('Free accounts watch 3 tokens. Unlock Pro on the You tab to watch more.')
      else setNote(e instanceof ApiError ? (e.hint ?? e.code) : 'Could not change the alarm. Try again.')
    } finally {
      setPending(({ [mint]: _, ...rest }) => rest)
    }
  }

  const items = q.data?.items ?? []
  const isWatched = (h: Holding) => pending[h.mint] ?? h.watched
  const watching = items.filter((h) => h.watched)
  const others = items.filter((h) => !h.watched)

  const list = (rows: Holding[]) => (
    <ListCard>
      {rows.map((h, i) => (
        <HoldingRow
          key={h.mint}
          h={h}
          first={i === 0}
          watched={isWatched(h)}
          onToggle={(on) => void toggle(h.mint, on)}
        />
      ))}
    </ListCard>
  )

  return (
    <TabScreen
      title="Holdings"
      sub="Sellby watches the pool of everything you hold and sends an exit check the moment one starts draining."
    >
      {!signedIn ? (
        <SignInCard
          text="Sign in to see what this wallet holds and switch on exit alarms."
          onSignedIn={(s) => void onSignedIn(s)}
        />
      ) : null}

      {note ? <Note>{note}</Note> : null}

      {signedIn && q.isLoading ? <LoadingNote text="Reading your wallet…" /> : null}
      {signedIn && q.isError ? (
        <ErrorNote
          message={q.error instanceof ApiError ? (q.error.hint ?? q.error.code) : 'Could not read your wallet.'}
          onRetry={() => void q.refetch()}
        />
      ) : null}

      {signedIn && q.isSuccess ? (
        <>
          {watching.length ? (
            <>
              <SectionTitle>Watching</SectionTitle>
              {list(watching)}
            </>
          ) : null}
          {others.length ? (
            <>
              <SectionTitle>{watching.length ? 'Not watched' : 'Your tokens'}</SectionTitle>
              <Text style={[type.small, styles.caption]}>
                Switch one on to get an exit check when its pool starts draining. Free accounts watch 3.
              </Text>
              {list(others)}
            </>
          ) : null}
          {!items.length ? <Note>No Solana tokens worth more than $0.50 in this wallet.</Note> : null}
          <View style={{ marginTop: 2 }}>
            <Foot right={q.data.totalUsd != null ? `${fmtUsd(q.data.totalUsd)} in this wallet` : undefined} />
          </View>
        </>
      ) : null}
    </TabScreen>
  )
}

const styles = StyleSheet.create({
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hair2 },
  row: {
    minHeight: layout.row,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: layout.card,
    paddingVertical: 12,
  },
  text: { flex: 1, gap: 4, minWidth: 0 },
  alarm: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: -4,
    marginBottom: 16,
    marginLeft: layout.card + 32 + 14,
    marginRight: layout.card,
  },
  caption: { marginTop: -4, marginHorizontal: 4 },
})
