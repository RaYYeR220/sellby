import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget'

import type { WidgetData } from './widget-data'

const C = { card: '#fbfaf7', ink: '#1a1916', muted: '#737069', back: '#ebe8e2' } as const

function usd(v: number | null) {
  if (v === null) return '—'
  return v >= 100 ? `$${Math.round(v).toLocaleString('en-US')}` : `$${v.toFixed(2)}`
}

function clock(iso: string) {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 4×2 home-screen widget: the last checked token's dots, what passing saved, and the latest exit alarm. */
export function SellbyWidget({ data }: { data: WidgetData }) {
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{ height: 'match_parent', width: 'match_parent', backgroundColor: C.card, borderRadius: 24, padding: 14, flexDirection: 'row', flexGap: 14 }}
    >
      <FlexWidget style={{ flexDirection: 'column', justifyContent: 'space-between', height: 'match_parent' }}>
        {data.lastCheck?.dotsSvg ? (
          <SvgWidget svg={data.lastCheck.dotsSvg} style={{ height: 104, width: 104 }} />
        ) : (
          <FlexWidget style={{ height: 104, width: 104, backgroundColor: C.back, borderRadius: 16 }} />
        )}
        <TextWidget
          text={data.lastCheck ? `$${data.lastCheck.symbol} · ${data.lastCheck.label}` : 'Share a token to Sellby'}
          style={{ fontSize: 11, color: C.muted }}
          maxLines={1}
          truncate="END"
        />
      </FlexWidget>
      <FlexWidget style={{ flex: 1, flexDirection: 'column', justifyContent: 'space-between', height: 'match_parent' }}>
        <TextWidget text="Sellby" style={{ fontSize: 14, fontWeight: '600', color: C.ink }} />
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget text="Losses avoided by passing" style={{ fontSize: 11, color: C.muted }} />
          <TextWidget text={usd(data.avoidedUsd)} style={{ fontSize: 26, fontWeight: '600', color: C.ink }} />
        </FlexWidget>
        {data.lastAlarm ? (
          <FlexWidget style={{ flexDirection: 'column' }}>
            <TextWidget text={`Last alarm · ${clock(data.lastAlarm.at)}`} style={{ fontSize: 11, color: C.muted }} />
            <TextWidget text={data.lastAlarm.title} style={{ fontSize: 13, fontWeight: '600', color: C.ink }} maxLines={1} truncate="END" />
          </FlexWidget>
        ) : (
          <TextWidget text={`${data.passes} passes signed`} style={{ fontSize: 12, color: C.muted }} />
        )}
        <TextWidget text="Data by CoinGecko API" style={{ fontSize: 10, color: C.muted }} />
      </FlexWidget>
    </FlexWidget>
  )
}
