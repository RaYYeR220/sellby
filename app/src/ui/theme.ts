// Sellby design tokens (design H1): putty ground, ink, lime for actions and highlights only,
// General Sans display, Figtree with tabular figures wherever a number appears.

export const color = {
  ground: '#e5e2db',
  back1: '#f3f1ec',
  back2: '#ebe8e2',
  card: '#fbfaf7',
  ink: '#1a1916',
  /** H1 muted (#737069) is 3.8:1 on the putty ground; one step darker passes AA (4.6:1 ground, 5.7:1 card). */
  muted: '#66635c',
  hair: '#1a19161a',
  hair2: '#1a191629',
  lime: '#d4f25a',
  onLime: '#1a1916',
  bad: '#1a1916',
  white: '#ffffff',
  /** Pressed feedback: a faint ink wash on rows and icon buttons, a step darker on filled buttons. */
  press: '#1a19160f',
  limePressed: '#c6e44c',
  inkPressed: '#3a3832',
  cardPressed: '#efede8',
  /** Selected tab indicator (ink at 9%). */
  selected: '#1a191617',
  scrim: '#1a191633',
} as const

/** The object's colours. Ink survivors, ink specks, lime only for the one-beat settle halo. */
export const objectColors = {
  dot: color.ink,
  speck: color.ink,
  glow: color.lime,
}

export const radius = { btn: 16, small: 12, card: 24, sheet: 32, pill: 999 } as const

/** One grid for every screen: 24 dp page margins, 18 dp card padding, 12 dp between blocks, 48 dp touch targets. */
export const layout = { page: 24, card: 18, gap: 12, row: 72, hit: 48 } as const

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
  /** Page title on the tabs ("Check a token", "Holdings"). */
  page: { fontFamily: font.display, fontSize: 34, lineHeight: 36, letterSpacing: -1.36, color: color.ink },
  /** The verdict label ("Likely dead"). */
  label: { fontFamily: font.display, fontSize: 35, lineHeight: 35, letterSpacing: -1.4, color: color.ink },
  title: { fontFamily: font.display, fontSize: 28, lineHeight: 30, letterSpacing: -1, color: color.ink },
  lede: { fontFamily: font.uiRegular, fontSize: 15, lineHeight: 22, color: color.muted, ...tnum },
  sect: { fontFamily: font.uiSemi, fontSize: 15, lineHeight: 20, color: color.ink },
  cardTitle: { fontFamily: font.uiSemi, fontSize: 15, lineHeight: 21, color: color.ink, ...tnum },
  cardSub: { fontFamily: font.uiRegular, fontSize: 13, lineHeight: 18, color: color.muted, ...tnum },
  /** Token symbol on rows. */
  tk: { fontFamily: font.uiSemi, fontSize: 16, lineHeight: 19, letterSpacing: -0.16, color: color.ink, ...tnum },
  /** Second line on rows: age, price, time. */
  meta: { fontFamily: font.ui, fontSize: 12.5, lineHeight: 16, color: color.muted, ...tnum },
  /** Right-hand plain-text label on rows ("Likely dead"). */
  rowLabel: { fontFamily: font.uiSemi, fontSize: 14, lineHeight: 18, color: color.ink, ...tnum },
  sellBy: { fontFamily: font.ui, fontSize: 20, lineHeight: 27, letterSpacing: -0.24, color: color.ink, ...tnum },
  body: { fontFamily: font.uiRegular, fontSize: 15, lineHeight: 22, color: color.ink, ...tnum },
  small: { fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.muted, ...tnum },
  num: { fontFamily: font.uiSemi, fontSize: 24, lineHeight: 28, letterSpacing: -0.6, color: color.ink, ...tnum },
  readout: { fontFamily: font.ui, fontSize: 13, lineHeight: 20, color: color.muted, ...tnum },
  button: { fontFamily: font.uiSemi, fontSize: 16, lineHeight: 20, ...tnum },
} as const

export const LABEL_TEXT: Record<string, string> = {
  likely_dead: 'Likely dead',
  coin_flip: 'Coin flip',
  holding_up: 'Holding up',
  established: 'Established',
  unrated: 'Not rated yet',
}

/** The same labels, short enough for the right-hand column of a 412 dp row. */
export function rowLabelText(label: string | null | undefined): string {
  if (!label) return ''
  return label === 'unrated' ? 'Not rated' : (LABEL_TEXT[label] ?? '')
}

export const ATTRIBUTION = 'Data by CoinGecko API'
export const SITE = 'https://getsellby.vercel.app'
export const SCORECARD_URL = `${SITE}/scorecard`
