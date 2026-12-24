import { existsSync } from 'node:fs'
import { mkdir, open, rename, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { t } from '@shared/language'
import { numberedFileName, safeFileName } from '@shared/downloads'
import type { DownloadRequest } from '@shared/downloads'

/**
 * Saving what a plugin asked for (`bsc.downloads.save`) into a folder: every part fetched in
 * order and written one after another into one file. No Electron here, so it is tested directly;
 * plugins.ts hands it the Downloads folder and Electron's `net.fetch`.
 *
 * In main, never in a renderer: v0.7.x fetched from its page with axios, and Chromium refused
 * every request there by CORS without a word.
 *
 * Nothing half-written is ever left under the real name: the parts go into a `.part` file, which
 * is renamed only once the last part is on disk, and removed if any part fails. So when the
 * plugin hears the file's name, the file is complete.
 */

export type FetchPart = (
  url: string,
  init: { signal: AbortSignal; credentials: 'omit' }
) => Promise<Response>

/** One part may take this long; HLS parts are a few hundred kilobytes. */
const PART_TIMEOUT_MS = 60_000
/** No track comes near it, and a plugin cannot fill the disk. */
const MAX_BYTES = 1_000_000_000

/** Resolves with the name the file was saved under, inside `folder`. */
export async function saveDownload(
  folder: string,
  request: DownloadRequest,
  fetchPart: FetchPart
): Promise<string> {
  await mkdir(folder, { recursive: true })
  const fileName = safeFileName(request.name, request.extension)
  const partial = join(folder, `${fileName}.${randomUUID().slice(0, 8)}.part`)
  const file = await open(partial, 'wx')
  let bytes = 0
  try {
    for (const [index, url] of request.urls.entries()) {
      // No cookies. Main's `net.fetch` is the content view's session (CLAUDE.md §10), so without
      // this every part would carry whatever cookies that session holds for its host (measured
      // 2026-12-18: they went along). The audio needs none of them.
      const response = await fetchPart(url, {
        signal: AbortSignal.timeout(PART_TIMEOUT_MS),
        credentials: 'omit'
      })
      if (!response.ok) {
        throw new Error(
          t('pluginsPage.download.refusedPart', {
            status: response.status,
            part: index + 1,
            parts: request.urls.length
          })
        )
      }
      const body = new Uint8Array(await response.arrayBuffer())
      bytes += body.byteLength
      if (bytes > MAX_BYTES) throw new Error(t('pluginsPage.download.tooLarge'))
      await file.write(body)
    }
    await file.close()
  } catch (error) {
    await file.close().catch(() => undefined)
    await rm(partial, { force: true })
    throw error
  }

  for (let n = 1; ; n++) {
    const candidate = numberedFileName(fileName, n)
    if (!existsSync(join(folder, candidate))) {
      await rename(partial, join(folder, candidate))
      return candidate
    }
  }
}
