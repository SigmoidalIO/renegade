import type { FileUIPart } from 'ai'

/** Read a File into an AI SDK FileUIPart (data URL) for sending as an attachment. */
export function fileToFilePart(file: File): Promise<FileUIPart> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () =>
      resolve({
        type: 'file',
        mediaType: file.type || 'application/octet-stream',
        filename: file.name,
        url: reader.result as string,
      })
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/** UUID that works whether or not the renderer is a secure context (file://). */
export function uuid(): string {
  const c = globalThis.crypto
  if (c && 'randomUUID' in c) {
    try {
      return c.randomUUID()
    } catch {
      /* fall through */
    }
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0
    const v = ch === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}
