import { getShareExtensionKey } from 'expo-share-intent'

/** Sends Android share intents (text, links, screenshots) to the share handler instead of an unmatched route. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (path.includes(`dataUrl=${getShareExtensionKey()}`)) return '/shared'
    return path
  } catch {
    return '/'
  }
}
