import { Canvas, Picture, Skia, createPicture, useClock } from '@shopify/react-native-skia'
import { useEffect, useMemo, useState } from 'react'
import { AccessibilityInfo, Pressable, View, type GestureResponderEvent } from 'react-native'
import { useDerivedValue, useSharedValue } from 'react-native-reanimated'

import { ariaLabel, cohort, LANDMARKS, PLAY_MS, readout, tau, type Dot, type Neighbor } from './survival'

export interface HundredColors {
  dot: string
  speck: string
  glow: string
}

/** Data lands on the neutral grid along a diagonal, then the 2.8 s clock starts (H1: G0). */
const LAND_MS = 300
const DEATH_MS = 260
const SETTLE_MS = 600
/** The neutral frame: 100 faint discs at 0.3 of a cell, ink at 8.5% (H1 loading marks). */
const NEUTRAL_A = 0.085
const SPECK_A = 0.42

function easeOut(x: number) {
  'worklet'
  // cubic-bezier(.16,1,.3,1) approximated by a fast exponential-out
  if (x <= 0) return 0
  if (x >= 1) return 1
  return 1 - Math.pow(2, -10 * x)
}

/**
 * The 100 nearest past tokens at this age. Each dot dies (shrinks to a speck) at the moment its token died,
 * on a 2.8 s log-compressed clock; survivors get a one-beat lime halo when they settle, then breathe.
 * Dot size = that token's liquidity. With no neighbours it draws the neutral grid, pulsing, as the loading state.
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
    const timers = LANDMARKS.map(([sec, label]) =>
      setTimeout(() => onReadout(readout(dots, sec, label)), LAND_MS + tau(sec) * PLAY_MS),
    )
    return () => timers.forEach(clearTimeout)
    // replay restarts the clock
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dots, frozen, reduced, replay])

  const dotColor = useMemo(() => Skia.Color(colors.dot), [colors.dot])
  const speckColor = useMemo(() => Skia.Color(colors.speck), [colors.speck])
  const glowColor = useMemo(() => Skia.Color(colors.glow), [colors.glow])

  const picture = useDerivedValue(() => {
    const P = size / 10
    const micro = size < 64
    const still = frozen || reduced
    const elapsed = still ? 1e9 : clock.value - start.value
    const t = elapsed - LAND_MS
    const post = t - PLAY_MS
    const speck = micro ? Math.max(0.42, P * 0.1) : Math.max(0.8, P * 0.06)
    const speckA = micro ? 0.26 : SPECK_A
    const R0 = P * 0.3
    return createPicture((canvas) => {
      const paint = Skia.Paint()
      paint.setAntiAlias(true)
      const disc = (c: typeof dotColor, a: number, x: number, y: number, r: number) => {
        if (a <= 0.002 || r <= 0) return
        paint.setColor(c)
        paint.setAlphaf(a)
        canvas.drawCircle(x, y, r, paint)
      }

      // loading: the neutral grid, a slow diagonal pulse running across it
      if (dots.length === 0) {
        for (let seat = 0; seat < 100; seat++) {
          const col = seat % 10
          const row = Math.floor(seat / 10)
          const wave = still ? 0.5 : 0.5 + 0.5 * Math.sin(6.2832 * (elapsed / 1600 - (col + row) / 18))
          disc(dotColor, NEUTRAL_A * (0.6 + 0.9 * wave), P * (col + 0.5), P * (row + 0.5), R0)
        }
        return
      }

      const radius = (d: Dot) => (micro ? P * (0.17 + 0.31 * d.size) : P * (0.1 + 0.36 * d.size))

      // the settle beat: one lime layer under every survivor, once
      if (!still && post >= 0 && post < SETTLE_MS) {
        const g = Math.sin((Math.PI * post) / SETTLE_MS)
        for (let i = 0; i < dots.length; i++) {
          const d = dots[i]!
          if (d.tau !== Infinity) continue
          disc(glowColor, 0.7 * g, P * ((d.seat % 10) + 0.5), P * (Math.floor(d.seat / 10) + 0.5), radius(d) + P * 0.11)
        }
      }

      for (let i = 0; i < dots.length; i++) {
        const d = dots[i]!
        const col = d.seat % 10
        const row = Math.floor(d.seat / 10)
        const x = P * (col + 0.5)
        const y = P * (row + 0.5)
        const f = still ? 1 : easeOut((elapsed - (90 + (col + row) * 12)) / 170)
        if (f < 1) disc(dotColor, NEUTRAL_A * (1 - f), x, y, R0)
        if (f <= 0) continue
        const R = radius(d)
        const alive = d.tau === Infinity
        if (alive || t < d.tau * PLAY_MS) {
          let a = f
          if (alive && post > 500 && !still) {
            const amp = Math.min(1, (post - 500) / 1500)
            a *= 1 - 0.18 * amp * (0.5 - 0.5 * Math.cos(6.2832 * ((post - 500) / 4800 + d.phase)))
          }
          disc(dotColor, a, x, y, R)
          continue
        }
        // death: the dot shrinks to a speck, crossfading to the speck ink
        const p = still ? 1 : easeOut((t - d.tau * PLAY_MS) / DEATH_MS)
        const r = R + (speck - R) * p
        if (p < 1) disc(dotColor, f * (1 - p), x, y, r)
        disc(speckColor, speckA * p * f, x, y, r)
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

  const canvas = (
    <Canvas style={{ width: size, height: size }}>
      <Picture picture={picture} />
    </Canvas>
  )

  if (dots.length === 0) {
    return (
      <View style={{ width: size, height: size }} accessible accessibilityLabel="Loading">
        {canvas}
      </View>
    )
  }

  if (frozen || !onLongPressDot) {
    return (
      <View
        style={{ width: size, height: size }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={ariaLabel(dots)}
      >
        {canvas}
      </View>
    )
  }

  return (
    <Pressable
      accessibilityRole="image"
      accessibilityLabel={ariaLabel(dots)}
      accessibilityHint="Tap to replay. Long-press a dot to see that token."
      onPress={() => setReplay((n) => n + 1)}
      onLongPress={hit}
      delayLongPress={350}
    >
      {canvas}
    </Pressable>
  )
}

/** The frozen end state at list-row size (32 dp): survivors lifted so they still read, the dead as faint specks. */
export function MicroHundred({
  neighbors,
  seed,
  colors,
  size = 32,
}: {
  neighbors: Neighbor[]
  seed: string
  colors: HundredColors
  size?: number
}) {
  return <Hundred neighbors={neighbors} seed={seed} size={size} colors={colors} frozen />
}
