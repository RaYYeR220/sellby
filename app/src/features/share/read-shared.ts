import TextRecognition from '@react-native-ml-kit/text-recognition'

export interface SharedPayload {
  text?: string | null
  webUrl?: string | null
  files?: Array<{ path: string; mimeType?: string | null }> | null
}

/** Turns whatever was shared into text the server can resolve. Screenshots are read on the device. */
export async function textFromShare(p: SharedPayload): Promise<string> {
  const parts: string[] = []
  if (p.webUrl) parts.push(p.webUrl)
  if (p.text) parts.push(p.text)
  for (const f of p.files ?? []) {
    if (f.mimeType && !f.mimeType.startsWith('image/')) continue
    const uri = f.path.startsWith('file://') || f.path.startsWith('content://') ? f.path : `file://${f.path}`
    const result = await TextRecognition.recognize(uri)
    parts.push(result.text)
  }
  return parts.join('\n').trim()
}
