// Sellby design tokens: putty / ink / lime surfaces, General Sans display, Figtree for every number.

export const color = {
  ground: '#e5e2db',
  back1: '#f3f1ec',
  back2: '#ebe8e2',
  card: '#fbfaf7',
  ink: '#1a1916',
  muted: '#737069',
  hair: '#1a19161a',
  hair2: '#1a191629',
  lime: '#d4f25a',
  onLime: '#1a1916',
  bad: '#1a1916',
  white: '#ffffff',
} as const

/** The object's colours. `dot` is the one accent the survival dots carry. */
export const objectColors = {
  dot: color.ink,
  speck: color.ink,
  glow: color.lime,
}

export const radius = { btn: 16, card: 24, sheet: 32, pill: 999 } as const

export const font = {
  display: 'GeneralSans-Medium',
  displaySemi: 'GeneralSans-Semibold',
  displayRegular: 'GeneralSans-Regular',
  ui: 'Figtree_500Medium',
  uiRegular: 'Figtree_400Regular',
  uiSemi: 'Figtree_600SemiBold',
} as const

export const space = (n: number) => n * 4

/** Tabular numbers for everything that ticks or lines up. */
export const tnum = { fontVariant: ['tabular-nums' as const] }

export const type = {
  label: { fontFamily: font.display, fontSize: 40, lineHeight: 44, letterSpacing: -1.6, color: color.ink },
  title: { fontFamily: font.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.6, color: color.ink },
  sellBy: { fontFamily: font.displayRegular, fontSize: 19, lineHeight: 26, color: color.ink },
  body: { fontFamily: font.uiRegular, fontSize: 15, lineHeight: 22, color: color.ink },
  small: { fontFamily: font.uiRegular, fontSize: 12, lineHeight: 16, color: color.muted },
  num: { fontFamily: font.uiSemi, fontSize: 22, lineHeight: 26, color: color.ink, ...tnum },
  readout: { fontFamily: font.ui, fontSize: 13, lineHeight: 18, color: color.muted, ...tnum },
  button: { fontFamily: font.uiSemi, fontSize: 16, lineHeight: 20 },
} as const

export const LABEL_TEXT: Record<string, string> = {
  likely_dead: 'Likely dead',
  coin_flip: 'Coin flip',
  holding_up: 'Holding up',
  established: 'Established',
  unrated: 'Not rated yet',
}

export const ATTRIBUTION = 'Data by CoinGecko API'
