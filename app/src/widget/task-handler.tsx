import { requestWidgetUpdate, type WidgetTaskHandlerProps } from 'react-native-android-widget'

import { SellbyWidget } from './sellby-widget'
import { readWidgetData } from './widget-data'

export const WIDGET_NAME = 'SellbyLedger'

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(<SellbyWidget data={readWidgetData()} />)
      break
    default:
      break
  }
}

/** Re-render every placed widget from the latest local data (no-op when none is on the home screen). */
export function refreshWidget() {
  void requestWidgetUpdate({ widgetName: WIDGET_NAME, renderWidget: () => <SellbyWidget data={readWidgetData()} /> }).catch(() => {})
}
