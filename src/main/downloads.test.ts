import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { saveDownload } from './downloads'
import type { FetchPart } from './downloads'

/*
 * Saving a plugin's download: real files in a temporary folder, a fake network.
 */

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'bsc-downloads-'))
})
afterEach(() => {
  rmSync(folder, { recursive: true, force: true })
})

/** Answers each address with its own path as text, or with a status for the ones listed. */
function fakeNetwork(failing: Record<string, number> = {}) {
  const asked: string[] = []
  const credentials: string[] = []
  const fetchPart: FetchPart = (url, init) => {
    asked.push(url)
    credentials.push(init.credentials)
    const status = failing[url]
    return Promise.resolve(
      status ? new Response('', { status }) : new Response(`[${new URL(url).pathname}]`)
    )
  }
  return { asked, credentials, fetchPart }
}

const parts = [
  'https://cdn.example/init.mp4',
  'https://cdn.example/1.m4s',
  'https://cdn.example/2.m4s'
]

describe('saveDownload', () => {
  it('writes every part, in order, into one file with a safe name', async () => {
    const network = fakeNetwork()
    const file = await saveDownload(
      folder,
      { name: 'AC/DC: Thunder?', extension: 'm4a', urls: parts },
      network.fetchPart
    )
    expect(file).toBe('AC DC Thunder.m4a')
    expect(network.asked).toEqual(parts)
    expect(readFileSync(join(folder, file), 'utf8')).toBe('[/init.mp4][/1.m4s][/2.m4s]')
    expect(readdirSync(folder)).toEqual([file])
  })

  it('fetches every part without cookies', async () => {
    // Main's net.fetch is the content view's session: its SoundCloud cookies must not go along.
    const network = fakeNetwork()
    await saveDownload(folder, { name: 'x', extension: 'mp3', urls: parts }, network.fetchPart)
    expect(network.credentials).toEqual(['omit', 'omit', 'omit'])
  })

  it('never overwrites a file already there', async () => {
    writeFileSync(join(folder, 'x.mp3'), 'mine')
    writeFileSync(join(folder, 'x (2).mp3'), 'mine too')
    const file = await saveDownload(
      folder,
      { name: 'x', extension: 'mp3', urls: parts },
      fakeNetwork().fetchPart
    )
    expect(file).toBe('x (3).mp3')
    expect(readFileSync(join(folder, 'x.mp3'), 'utf8')).toBe('mine')
  })

  it('leaves nothing behind when a part fails, and says which', async () => {
    const network = fakeNetwork({ 'https://cdn.example/1.m4s': 403 })
    await expect(
      saveDownload(folder, { name: 'x', extension: 'mp3', urls: parts }, network.fetchPart)
    ).rejects.toThrow('the server answered 403 for part 2 of 3')
    expect(readdirSync(folder)).toEqual([])
  })

  it('leaves nothing behind when the network fails', async () => {
    const fetchPart: FetchPart = () => Promise.reject(new Error('net::ERR_CONNECTION_RESET'))
    await expect(
      saveDownload(folder, { name: 'x', extension: 'mp3', urls: parts }, fetchPart)
    ).rejects.toThrow('ERR_CONNECTION_RESET')
    expect(readdirSync(folder)).toEqual([])
  })
})
