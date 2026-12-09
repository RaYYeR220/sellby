const { existsSync } = require('node:fs')
const { join } = require('node:path')

// Exit alarms need a Firebase project. Without google-services.json the app still builds and runs; alarms just aren't pushed.
module.exports = ({ config }) => {
  if (!existsSync(join(__dirname, 'google-services.json')) && config.android) {
    delete config.android.googleServicesFile
  }
  return config
}
