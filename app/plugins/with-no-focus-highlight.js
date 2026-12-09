// Android draws a grey square over any focused view when it leaves touch mode (a hardware key, a
// keyboard, `adb input`). Sellby draws its own focus ring (src/ui/kit.tsx, Tap), so switch the
// platform one off for the whole app theme.
const { AndroidConfig, withAndroidStyles } = require('expo/config-plugins')

module.exports = function withNoFocusHighlight(config) {
  return withAndroidStyles(config, (c) => {
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'android:defaultFocusHighlightEnabled',
      value: 'false',
    })
    return c
  })
}
