import * as Haptics from 'expo-haptics'
import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'

import { color, font, radius, space, type } from './theme'

export function Button({
  label,
  onPress,
  kind = 'primary',
  busy = false,
  disabled = false,
  style,
}: {
  label: string
  onPress: () => void
  kind?: 'primary' | 'secondary' | 'ink' | 'ghost'
  busy?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const bg = kind === 'primary' ? color.lime : kind === 'ink' ? color.ink : kind === 'secondary' ? color.card : 'transparent'
  const fg = kind === 'ink' ? color.card : color.ink
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={() => {
        void Haptics.selectionAsync()
        onPress()
      }}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        kind === 'secondary' && styles.btnOutline,
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[type.button, { color: fg }]}>{label}</Text>}
    </Pressable>
  )
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>
}

export function Hairline() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: color.hair2 }} />
}

export function Chip({ label, onPress }: { label: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.chip} accessibilityRole={onPress ? 'button' : 'text'}>
      <Text style={[type.small, { color: color.ink, fontFamily: font.ui }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  )
}

export function Attribution({ extra }: { extra?: string }) {
  return (
    <Text style={[type.small, { textAlign: 'center', marginTop: space(4) }]}>
      Data by CoinGecko API{extra ? ` · ${extra}` : ''}
    </Text>
  )
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card style={{ gap: space(3) }}>
      <Text style={type.body}>{message}</Text>
      {onRetry ? <Button label="Try again" kind="secondary" onPress={onRetry} /> : null}
    </Card>
  )
}

const styles = StyleSheet.create({
  btn: {
    height: 52,
    borderRadius: radius.btn,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(5),
  },
  btnOutline: { borderWidth: StyleSheet.hairlineWidth, borderColor: color.hair2 },
  card: {
    backgroundColor: color.card,
    borderRadius: radius.card,
    padding: space(5),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair,
  },
  chip: {
    alignSelf: 'flex-start',
    backgroundColor: color.back1,
    borderRadius: radius.pill,
    paddingHorizontal: space(3),
    paddingVertical: space(1.5),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair,
  },
})
