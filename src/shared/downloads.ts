/**
 * What a plugin may ask to save (`bsc.downloads.save`), shaped, and the file name it is saved
 * under. Pure, because both are judgements about what a plugin's process sent.
 *
 * src/main/downloads.ts does the fetching and the writing.
 */

/** The kinds of file a plugin may save, by extension. Audio only, so nothing saved can run. */
export const DOWNLOAD_EXTENSIONS = ['mp3', 'm4a'] as const
export type DownloadExtension = (typeof DOWNLOAD_EXTENSIONS)[number]

export type DownloadRequest = {
  /** The file's name without its extension, as the plugin gave it. Made safe by `safeFileName`. */
  name: string
  extension: DownloadExtension
  /** https addresses, fetched in this order and written one after another into one file. */
  urls: string[]
}

/**
 * The player bar's Download button: there while a plugin offers it (`bsc.downloads.onRequest`),
 * busy while that plugin answers a press.
 */
export type DownloadButtonState = { available: boolean; busy: boolean }

/** An HLS track is a few hundred parts at most (a 10-hour mix in 10-second parts is 3,600). */
export const MAX_DOWNLOAD_PARTS = 5_000

/** `bsc.downloads.save`'s argument, or null when it is not one. Hosts are `callAllowed`'s. */
export function readDownloadRequest(raw: unknown): DownloadRequest | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const { name, extension, urls } = raw as Record<string, unknown>
  if (typeof name !== 'string') return null
  if (!DOWNLOAD_EXTENSIONS.some((e) => e === extension)) return null
  if (!Array.isArray(urls) || urls.length === 0 || urls.length > MAX_DOWNLOAD_PARTS) return null
  if (!urls.every((url) => typeof url === 'string' && url.startsWith('https://'))) return null
  return { name, extension: extension as DownloadExtension, urls: urls as string[] }
}

/** Names Windows keeps for devices, with or without an extension: `CON.mp3` cannot be made. */
const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i

/** Long enough for any title, short enough to stay under Windows' 260-character paths. */
const MAX_NAME_CHARS = 120

/**
 * A file name that is safe on every system we ship to: no characters Windows forbids
 * (`< > : " / \ | ? *`), no control characters, no leading or trailing dots and spaces (Windows
 * drops trailing ones; a leading dot hides the file elsewhere), no device names, so no path
 * either: `../x` comes out as `x`. v0.7.x used the raw title, and a track named "AC/DC: Live"
 * could not be saved at all.
 */
export function safeFileName(name: string, extension: DownloadExtension): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex -- removing them is the point
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, MAX_NAME_CHARS)
    .replace(/^[\s.]+|[\s.]+$/g, '')
  const base = cleaned === '' || RESERVED.test(cleaned) ? `track ${cleaned}`.trim() : cleaned
  return `${base}.${extension}`
}

/** `name.mp3`, then `name (2).mp3`, `name (3).mp3` …: never overwrite a file already there. */
export function numberedFileName(fileName: string, n: number): string {
  if (n < 2) return fileName
  const dot = fileName.lastIndexOf('.')
  return `${fileName.slice(0, dot)} (${n})${fileName.slice(dot)}`
}
