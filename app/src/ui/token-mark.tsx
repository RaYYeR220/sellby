import { Image } from 'expo-image'
import { StyleSheet, Text, View } from 'react-native'

import type { Neighbor } from '@/features/survival/survival'
import { MicroHundred } from '@/features/survival/hundred'

import { color, font, objectColors } from './theme'

/**
 * The 32 dp mark that leads every token row: the frozen dots when we have a verdict with neighbours,
 * otherwise the token's picture, otherwise its first letter on a hairline disc (H1 .av).
 */
export function TokenMark({
  symbol,
  seed,
  neighbors,
  imageUrl,
  size = 32,
}: {
  symbol: string | null | undefined
  seed: string
  neighbors?: Neighbor[] | null
  imageUrl?: string | null
  size?: number
}) {
  if (neighbors && neighbors.length)
    return <MicroHundred neighbors={neighbors} seed={seed} colors={objectColors} size={size} />
  const letter = (symbol ?? '').replace(/^\$/, '').charAt(0).toUpperCase() || '?'
  return (
    <View
      style={[styles.av, { width: size, height: size, borderRadius: size / 2 }]}
      importantForAccessibility="no-hide-descendants"
    >
      <Text style={styles.letter}>{letter}</Text>
      {imageUrl ? <Image source={{ uri: imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  av: { backgroundColor: color.hair, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letter: { fontFamily: font.uiSemi, fontSize: 13, color: color.muted },
})
