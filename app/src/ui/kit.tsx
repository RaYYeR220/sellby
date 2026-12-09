import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { router } from 'expo-router'
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native'

import { ATTRIBUTION, color, font, layout, radius, type } from './theme'

type IconName = ComponentProps<typeof Ionicons>['name']

/**
 * Every tappable thing goes through here, so pressed and keyboard-focus states look the same everywhere:
 * a faint ink wash while pressed (or `pressedStyle`), and a 2 dp ink ring when focused from a keyboard.
 */
export function Tap({
  style,
  pressedStyle,
  onFocus,
  onBlur,
  ...rest
}: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; pressedStyle?: StyleProp<ViewStyle> }) {
  const [focused, setFocused] = useState(false)
  return (
    <Pressable
      {...rest}
      onFocus={(e) => {
        setFocused(true)
        onFocus?.(e)
      }}
      onBlur={(e) => {
        setFocused(false)
        onBlur?.(e)
      }}
      style={({ pressed }) => [style, pressed && (pressedStyle ?? styles.pressed), focused && styles.focus]}
    />
  )
}

type ButtonKind = 'primary' | 'secondary' | 'ink' | 'ghost'

const BUTTON_BG: Record<ButtonKind, [string, string]> = {
  primary: [color.lime, color.limePressed],
  secondary: [color.card, color.cardPressed],
  ink: [color.ink, color.inkPressed],
  ghost: ['transparent', color.press],
}

/** 56 dp action button (H1 .btn). `size="small"` is the 40 dp in-row variant; its touch area still reaches 48 dp. */
export function Button({
  label,
  onPress,
  kind = 'primary',
  size = 'large',
  icon,
  trailingIcon,
  busy = false,
  disabled = false,
  accessibilityLabel,
  style,
}: {
  label: string
  onPress: () => void
  kind?: ButtonKind
  size?: 'large' | 'small'
  icon?: IconName
  trailingIcon?: IconName
  busy?: boolean
  disabled?: boolean
  accessibilityLabel?: string
  style?: StyleProp<ViewStyle>
}) {
  const [bg, bgPressed] = BUTTON_BG[kind]
  const fg = kind === 'ink' ? color.card : color.ink
  const small = size === 'small'
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      hitSlop={small ? 4 : undefined}
      onPress={() => {
        void Haptics.selectionAsync()
        onPress()
      }}
      style={[
        small ? styles.btnSmall : styles.btn,
        { backgroundColor: bg, opacity: disabled ? 0.45 : 1 },
        kind === 'secondary' && styles.btnOutline,
        style,
      ]}
      pressedStyle={{ backgroundColor: bgPressed }}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
          <Text style={[type.button, small && styles.btnSmallText, { color: fg }]} numberOfLines={1}>
            {label}
          </Text>
          {trailingIcon ? <Ionicons name={trailingIcon} size={16} color={fg} /> : null}
        </>
      )}
    </Tap>
  )
}

/** 48 dp square icon button (H1 .ib): back, share, close. */
export function IconButton({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Tap accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} style={styles.iconBtn}>
      <Ionicons name={icon} size={22} color={disabled ? color.muted : color.ink} />
    </Tap>
  )
}

/** Back from a pushed screen, or home when the screen was opened straight from a link or a notification. */
export function goBack() {
  if (router.canGoBack()) router.back()
  else router.replace('/')
}

/** 56 dp bar for pushed screens: back · centred title · optional action (H1 .topbar). */
export function TopBar({ title, right, onBack = goBack }: { title?: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <View style={styles.topBar}>
      <IconButton icon="chevron-back" label="Back" onPress={onBack} />
      <Text style={styles.topTitle} numberOfLines={1} accessibilityRole="header">
        {title ?? ''}
      </Text>
      <View style={styles.topRight}>{right}</View>
    </View>
  )
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>
}

/** A card of rows separated by hairlines (H1 .list). Rows are full-bleed so their pressed wash reaches the edges. */
export function ListCard({ children }: { children: ReactNode }) {
  return <View style={[styles.card, styles.list]}>{children}</View>
}

/** 72 dp list row: leading mark · text · trailing. Pass `onPress` to make it tappable. */
export function ListRow({
  first,
  onPress,
  accessibilityLabel,
  children,
  style,
}: {
  first?: boolean
  onPress?: () => void
  accessibilityLabel?: string
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const s = [styles.row, !first && styles.rowDivider, style]
  if (!onPress) return <View style={s}>{children}</View>
  return (
    <Tap style={s} onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      {children}
    </Tap>
  )
}

export function Hairline() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: color.hair2 }} />
}

/** A plain message in a card: hints, errors, empty states. One optional action under it. */
export function Note({
  children,
  action,
  style,
}: {
  children: ReactNode
  action?: { label: string; onPress: () => void; kind?: ButtonKind }
  style?: StyleProp<ViewStyle>
}) {
  return (
    <Card style={[{ gap: 14 }, style]}>
      {typeof children === 'string' ? <Text style={type.body}>{children}</Text> : children}
      {action ? <Button label={action.label} kind={action.kind ?? 'secondary'} onPress={action.onPress} /> : null}
    </Card>
  )
}

/** Waiting on the network: a spinner and one plain line, in a card. */
export function LoadingNote({ text }: { text: string }) {
  return (
    <Card style={styles.loading}>
      <ActivityIndicator color={color.ink} size="small" />
      <Text style={[type.readout, { flex: 1 }]}>{text}</Text>
    </Card>
  )
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <Note action={onRetry ? { label: 'Try again', onPress: onRetry } : undefined}>{message}</Note>
}

/** The small muted line under a block: attribution on the left, a note or a link on the right (H1 .minor). */
export function Foot({ left = ATTRIBUTION, right, onRightPress }: { left?: string; right?: string; onRightPress?: () => void }) {
  return (
    <View style={styles.foot}>
      <Text style={type.small}>{left}</Text>
      {right ? (
        onRightPress ? (
          <Tap onPress={onRightPress} accessibilityRole="link" hitSlop={14} style={styles.footLink}>
            <Text style={type.small}>{right}</Text>
          </Tap>
        ) : (
          <Text style={type.small}>{right}</Text>
        )
      ) : null}
    </View>
  )
}

export function Attribution({ extra }: { extra?: string }) {
  return <Foot left={ATTRIBUTION} right={extra} />
}

/** H1 watch switch: 52×32 ink track when on, a hairline ring with a small grey knob when off. */
export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <Tap
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => {
        void Haptics.selectionAsync()
        onChange(!value)
      }}
      style={[styles.sw, value ? styles.swOn : styles.swOff, disabled && { opacity: 0.45 }]}
      pressedStyle={{ opacity: 0.8 }}
    >
      <View style={value ? styles.knobOn : styles.knobOff} />
    </Tap>
  )
}

/** Ink snackbar (H1 .snack): one line of what happened, one optional link. Goes away by itself. */
export function Snack({
  text,
  link,
  bottom,
  onDone,
}: {
  text: string
  link?: { label: string; go: () => void }
  bottom: number
  onDone: () => void
}) {
  useEffect(() => {
    const t = setTimeout(onDone, link ? 6000 : 4000)
    return () => clearTimeout(t)
  }, [text, link, onDone])
  return (
    <View style={[styles.snack, { bottom }]} accessibilityLiveRegion="polite">
      <Text style={styles.snackText} numberOfLines={2}>
        {text}
      </Text>
      {link ? (
        <Tap onPress={link.go} accessibilityRole="link" hitSlop={10} pressedStyle={{ opacity: 0.7 }}>
          <Text style={styles.snackLink}>{link.label}</Text>
        </Tap>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  pressed: { backgroundColor: color.press },
  focus: { outlineWidth: 2, outlineColor: color.ink, outlineStyle: 'solid', outlineOffset: 2 },
  btn: {
    height: 56,
    borderRadius: radius.btn,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 22,
  },
  btnSmall: {
    height: 40,
    borderRadius: radius.small,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 16,
  },
  btnSmallText: { fontSize: 14, lineHeight: 18 },
  btnOutline: { borderWidth: StyleSheet.hairlineWidth, borderColor: color.hair2 },
  iconBtn: { width: layout.hit, height: layout.hit, alignItems: 'center', justifyContent: 'center', borderRadius: radius.btn },
  topBar: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  topTitle: { flex: 1, textAlign: 'center', fontFamily: font.uiSemi, fontSize: 16, color: color.ink },
  topRight: { width: layout.hit, height: layout.hit },
  card: {
    backgroundColor: color.card,
    borderRadius: radius.card,
    padding: layout.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair,
  },
  list: { padding: 0, paddingVertical: 2, overflow: 'hidden' },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { minHeight: layout.row, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: layout.card, paddingVertical: 12 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hair2 },
  foot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingHorizontal: 4, minHeight: 20 },
  footLink: { borderRadius: 8 },
  sw: { width: 52, height: 32, borderRadius: 16, justifyContent: 'center' },
  swOn: { backgroundColor: color.ink },
  swOff: { backgroundColor: 'transparent', borderWidth: 2, borderColor: color.hair2 },
  knobOn: { position: 'absolute', right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: color.card },
  knobOff: { position: 'absolute', left: 6, width: 16, height: 16, borderRadius: 8, backgroundColor: '#1a191673' },
  snack: {
    position: 'absolute',
    left: layout.page,
    right: layout.page,
    minHeight: 52,
    borderRadius: radius.btn,
    backgroundColor: color.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 18,
    paddingRight: 16,
    paddingVertical: 8,
    gap: 12,
  },
  snackText: { flex: 1, fontFamily: font.ui, fontSize: 14, lineHeight: 18, color: color.ground },
  snackLink: { fontFamily: font.uiSemi, fontSize: 14, lineHeight: 18, color: color.ground, textDecorationLine: 'underline' },
})
