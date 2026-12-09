import { Canvas, Picture, Skia, createPicture, useClock } from '@shopify/react-native-skia'
import { useEffect, useMemo, useState } from 'react'
import { AccessibilityInfo, Pressable, Text, View, type GestureResponderEvent } from 'react-native'
import { useDerivedValue, useSharedValue } from 'react-native-reanimated'

import { ariaLabel, cohort, LANDMARKS, PLAY_MS, readout, tau, type Dot, type Neighbor } from './survival'

export interface HundredColors {
  dot: string
  speck: string
  glow: string
}

const DEATH_MS = 260

function easeOut(x: number) {
  'worklet'
  // cubic-bezier(.16,1,.3,1) approximated by a fast exponential-out
  if (x <= 0) return 0
  if (x >= 1) return 1
  return 1 - Math.pow(2, -10 * x)
}

/**
 * The 100 nearest past tokens at this age. Each dot dies (shrinks to a speck) at the moment its token died,
 * on a 2.8 s log-compressed clock; survivors stay and breathe. Dot size = that token's liquidity.
 */
export function Hundred({
  neighbors,
  seed,
  size,
  colors,
  frozen = false,
  onReadout,
  onLongPressDot,
}: {
  neighbors: Neighbor[]
  seed: string
  size: number
  colors: HundredColors
  frozen?: boolean
  onReadout?: (text: string) => void
  onLongPressDot?: (dot: Dot) => void
}) {
  const dots = useMemo(() => cohort(neighbors, seed), [neighbors, seed])
  const clock = useClock()
  const start = useSharedValue(0)
  const [reduced, setReduced] = useState(false)
  const [replay, setReplay] = useState(0)

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced)
  }, [])

  useEffect(() => {
    start.value = clock.value
    if (!onReadout || dots.length === 0) return
    if (frozen || reduced) {
      onReadout(readout(dots, LANDMARKS[4]![0], LANDMARKS[4]![1]))
      return
    }
    const timers = LANDMARKS.map(([sec, label]) => setTimeout(() => onReadout(readout(dots, sec, label)), tau(sec) * PLAY_MS))
    return () => timers.forEach(clearTimeout)
    // replay restarts the clock
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dots, frozen, reduced, replay])

  const dotColor = useMemo(() => Skia.Color(colors.dot), [colors.dot])
  const speckColor = useMemo(() => Skia.Color(colors.speck), [colors.speck])
  const glowColor = useMemo(() => Skia.Color(colors.glow), [colors.glow])

  const picture = useDerivedValue(() => {
    const P = size / 10
    const k = P / 36.4
    const still = frozen || reduced
    const elapsed = still ? 1e9 : clock.value - start.value
    const post = elapsed - PLAY_MS
    return createPicture((canvas) => {
      const paint = Skia.Paint()
      paint.setAntiAlias(true)
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i]!
        const x = P * ((d.seat % 10) + 0.5)
        const y = P * (Math.floor(d.seat / 10) + 0.5)
        const R = P * (0.1 + 0.36 * d.size)
        const alive = d.tau === Infinity
        const dt = alive ? -1 : elapsed - d.tau * PLAY_MS
        if (alive || dt < 0) {
          let breath = 1
          if (alive && post > 500 && !still) {
            const amp = Math.min(1, (post - 500) / 1500)
            breath = 1 - 0.18 * amp * (0.5 - 0.5 * Math.cos(6.2832 * ((post - 500) / 4800 + d.phase)))
          }
          if (alive && post >= 0 && post < 500 && !still) {
            paint.setColor(glowColor)
            paint.setAlphaf(0.35 * Math.sin((Math.PI * post) / 500))
            canvas.drawCircle(x, y, R * 1.35, paint)
          }
          paint.setColor(dotColor)
          paint.setAlphaf(breath)
          canvas.drawCircle(x, y, R, paint)
          continue
        }
        const p = easeOut(Math.min(1, dt / DEATH_MS))
        const r = R + (1.1 * k - R) * p
        if (p < 1) {
          paint.setColor(dotColor)
          paint.setAlphaf(1 - p)
          canvas.drawCircle(x, y, r, paint)
        }
        paint.setColor(speckColor)
        paint.setAlphaf(0.42 * p)
        canvas.drawCircle(x, y, Math.max(r, 1.1 * k), paint)
      }
    })
  })

  function hit(e: GestureResponderEvent) {
    const P = size / 10
    const col = Math.max(0, Math.min(9, Math.floor(e.nativeEvent.locationX / P)))
    const row = Math.max(0, Math.min(9, Math.floor(e.nativeEvent.locationY / P)))
    const d = dots.find((x) => x.seat === row * 10 + col)
    if (d) onLongPressDot?.(d)
  }

  if (dots.length === 0) {
    return <View style={{ width: size, height: size }} accessibilityLabel="No similar tokens yet" />
  }

  return (
    <Pressable
      accessibilityRole="image"
      accessibilityLabel={ariaLabel(dots)}
      accessibilityHint="Tap to replay. Long-press a dot to see that token."
      disabled={frozen}
      onPress={() => setReplay((n) => n + 1)}
      onLongPress={hit}
      delayLongPress={350}
    >
      <Canvas style={{ width: size, height: size }}>
        <Picture picture={picture} />
      </Canvas>
    </Pressable>
  )
}

/** The frozen end state at list-row size (28–32 dp). */
export function MicroHundred({ neighbors, seed, colors, size = 30 }: { neighbors: Neighbor[]; seed: string; colors: HundredColors; size?: number }) {
  return <Hundred neighbors={neighbors} seed={seed} size={size} colors={colors} frozen />
}

export function ReadoutText({ text, color }: { text: string; color: string }) {
  return <Text style={{ fontFamily: 'Figtree_500Medium', fontVariant: ['tabular-nums'], fontSize: 13, color }}>{text}</Text>
}
