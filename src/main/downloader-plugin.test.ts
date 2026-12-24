import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { runPlugin } from './plugin-sandbox'
import { builtInWords } from './plugin-words'
import type { Bridge } from './plugin-sandbox'
import type { NowPlaying } from '@shared/now-playing'
import type { PluginStatus } from '@shared/plugin-api'

/*
 * The bundled Downloader — the real file in resources/plugins/downloader — run through the real
 * sandbox against a fake SoundCloud. What it pins: which format it saves, the parts it hands to
 * main and their order, and that every refusal (DRM, previews) reaches the status line.
 * Fetching and writing the file is main's, tested in downloads.test.ts.
 */

const DIR = join(import.meta.dirname, '../../resources/plugins/downloader')
const CODE = readFileSync(join(DIR, 'index.js'), 'utf8')
const MANIFEST = JSON.parse(readFileSync(join(DIR, 'plugin.json'), 'utf8')) as {
  permissions: string[]
}

const TRACK: NowPlaying = {
  title: 'Flickermood',
  artist: 'Forss',
  url: 'https://soundcloud.com/forss/flickermood',
  artwork: '',
  elapsed: 3,
  duration: 213,
  playing: true,
  liked: false
}

const MP3 = {
  url: 'https://api-v2.soundcloud.com/media/soundcloud:tracks:1/a/stream/hls',
  snipped: false,
  format: { protocol: 'hls', mime_type: 'audio/mpeg' }
}
const AAC = {
  url: 'https://api-v2.soundcloud.com/media/soundcloud:tracks:1/b/stream/hls',
  snipped: false,
  format: { protocol: 'hls', mime_type: 'audio/mp4; codecs="mp4a.40.2"' }
}
const ENCRYPTED = {
  url: 'https://api-v2.soundcloud.com/media/soundcloud:tracks:1/c/stream/hls',
  snipped: false,
  format: { protocol: 'ctr-encrypted-hls', mime_type: 'audio/mp4; codecs="mp4a.40.2"' }
}

const MP3_PLAYLIST = 'https://cf-hls-media.sndcdn.com/playlist/x/a.m3u8'
const AAC_PLAYLIST = 'https://playback.media-streaming.soundcloud.cloud/x/aac/playlist.m3u8'

function fakeSoundCloud(track: Record<string, unknown>, storage: Map<string, unknown>) {
  const sc = {
    /** The id SoundCloud's scripts carry now, and the ones its API accepts. */
    clientId: 'a'.repeat(32),
    accepted: new Set(['a'.repeat(32)]),
    track,
    playlist: (url: string): string =>
      url === AAC_PLAYLIST
        ? '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:10,\nseg/1.m4s\n#EXTINF:10,\nseg/2.m4s\n#EXT-X-ENDLIST\n'
        : '#EXTM3U\n#EXTINF:10,\n/media/0/1.mp3\n#EXTINF:10,\n/media/1/2.mp3\n#EXT-X-ENDLIST\n',
    fetched: [] as string[],
    saved: [] as { name: string; extension: string; urls: string[] }[],
    shown: [] as string[],
    offered: [] as unknown[],
    /** What the folder picker answers: a folder, or null for Cancel. */
    chosenFolder: null as string | null,
    done: [] as unknown[],
    saveFails: '',
    /** SoundCloud lists MP3 but answers 404 for its stream, as it does for many tracks. */
    mp3Gone: false,
    /** DataDome refuses every request to SoundCloud, as it answers a request it blocks. */
    botCheck: false,
    /** The plugin's `bsc.storage`, kept between runs. */
    storage,
    statuses: [] as (PluginStatus | null)[],
    actions: [] as { id: string; disabled: boolean | undefined }[][]
  }

  const answer = (url: URL): { status: number; body: string } => {
    const json = (value: unknown) => ({ status: 200, body: JSON.stringify(value) })
    if (sc.botCheck && url.hostname.endsWith('soundcloud.com')) {
      return {
        status: 403,
        body: '{"url":"https://geo.captcha-delivery.com/captcha/?initialCid=x&cid=y"}'
      }
    }
    if (url.href === 'https://soundcloud.com/') {
      return {
        status: 200,
        body: '<script crossorigin src="https://a-v2.sndcdn.com/assets/0-a.js"></script><script crossorigin src="https://a-v2.sndcdn.com/assets/1-b.js"></script>'
      }
    }
    if (url.href === 'https://a-v2.sndcdn.com/assets/1-b.js') {
      return { status: 200, body: `x={client_id:"${sc.clientId}",env:"production"}` }
    }
    if (url.host === 'a-v2.sndcdn.com') return { status: 200, body: 'nothing here' }
    if (url.host === 'api-v2.soundcloud.com') {
      if (!sc.accepted.has(url.searchParams.get('client_id') ?? ''))
        return { status: 401, body: '' }
      if (url.pathname === '/resolve') {
        return url.searchParams.get('url') === TRACK.url
          ? json(sc.track)
          : { status: 404, body: '' }
      }
      if (url.searchParams.get('track_authorization') !== 'auth')
        return { status: 403, body: '' }
      if (url.href.startsWith(MP3.url)) {
        return sc.mp3Gone ? { status: 404, body: '' } : json({ url: MP3_PLAYLIST })
      }
      if (url.href.startsWith(AAC.url)) return json({ url: AAC_PLAYLIST })
    }
    if (url.href === MP3_PLAYLIST || url.href === AAC_PLAYLIST) {
      return { status: 200, body: sc.playlist(url.href) }
    }
    return { status: 404, body: '' }
  }

  const bridge: Bridge = {
    call: (method, args) => {
      switch (method) {
        case 'nowPlaying.get':
          return Promise.resolve(TRACK)
        case 'storage.get':
          return Promise.resolve(sc.storage.get(String(args[0])) ?? null)
        case 'storage.set':
          sc.storage.set(String(args[0]), args[1])
          return Promise.resolve(null)
        case 'downloads.save': {
          const request = args[0] as { name: string; extension: string; urls: string[] }
          if (sc.saveFails) return Promise.reject(new Error(sc.saveFails))
          sc.saved.push(request)
          return Promise.resolve({ file: `${request.name}.${request.extension}` })
        }
        case 'downloads.show':
          sc.shown.push(String(args[0]))
          return Promise.resolve(null)
        case 'downloads.folder':
          return Promise.resolve('C:\\Users\\me\\Downloads')
        case 'downloads.chooseFolder':
          return Promise.resolve(sc.chosenFolder)
        case 'downloads.offer':
          sc.offered.push(args[0])
          return Promise.resolve(null)
        case 'downloads.done':
          sc.done.push(args[0])
          return Promise.resolve(null)
        default:
          return Promise.resolve(null)
      }
    },
    status: (status) => sc.statuses.push(status),
    actions: (list) => sc.actions.push(list.map(({ id, disabled }) => ({ id, disabled }))),
    log: () => undefined,
    fetch: (url) => {
      sc.fetched.push(url)
      return Promise.resolve(answer(new URL(url)))
    }
  }
  return { sc, bridge }
}

const track = (transcodings: unknown[], extra: Record<string, unknown> = {}) => ({
  kind: 'track',
  title: 'Flickermood',
  policy: 'ALLOW',
  track_authorization: 'auth',
  media: { transcodings },
  ...extra
})

/** `storage` is what earlier runs kept; a fresh install's is empty. */
async function start(trackJson: Record<string, unknown>, storage = new Map<string, unknown>()) {
  const { sc, bridge } = fakeSoundCloud(trackJson, storage)
  const plugin = await runPlugin(
    {
      id: 'downloader',
      words: builtInWords('downloader'),
      version: '1.0.0',
      code: CODE,
      filename: 'index.js',
      permissions: MANIFEST.permissions,
      settings: {}
    },
    bridge
  )
  /** Press "Download this track" and wait for the line to say how it went. */
  const download = async () => {
    const before = sc.statuses.length
    plugin.action('download')
    await vi.waitFor(() => {
      const lead = sc.statuses.slice(before).at(-1)?.lead
      expect(['Saved', 'Not saved']).toContain(lead)
    })
    return sc.statuses.at(-1)
  }
  return { sc, plugin, download }
}

describe('the Downloader plugin', () => {
  it('saves MP3 when SoundCloud offers it, every part in order, and can show the file', async () => {
    const { sc, plugin, download } = await start(track([AAC, MP3]))
    expect(sc.actions.at(-1)).toEqual([
      { id: 'download', disabled: false },
      { id: 'folder', disabled: undefined }
    ])

    expect(await download()).toEqual({
      lead: 'Saved',
      detail: '“Forss - Flickermood.mp3” is in C:\\Users\\me\\Downloads.'
    })
    expect(sc.saved).toEqual([
      {
        name: 'Forss - Flickermood',
        extension: 'mp3',
        urls: [
          'https://cf-hls-media.sndcdn.com/media/0/1.mp3',
          'https://cf-hls-media.sndcdn.com/media/1/2.mp3'
        ]
      }
    ])
    expect(sc.actions.at(-1)).toEqual([
      { id: 'download', disabled: false },
      { id: 'show', disabled: undefined },
      { id: 'folder', disabled: undefined }
    ])
    plugin.action('show')
    await vi.waitFor(() => expect(sc.shown).toEqual(['Forss - Flickermood.mp3']))
  })

  it('saves AAC as .m4a, its init section first, when there is no MP3', async () => {
    const { sc, download } = await start(track([AAC]))
    expect((await download())?.lead).toBe('Saved')
    expect(sc.saved[0]).toEqual({
      name: 'Forss - Flickermood',
      extension: 'm4a',
      urls: [
        'https://playback.media-streaming.soundcloud.cloud/x/aac/init.mp4',
        'https://playback.media-streaming.soundcloud.cloud/x/aac/seg/1.m4s',
        'https://playback.media-streaming.soundcloud.cloud/x/aac/seg/2.m4s'
      ]
    })
  })

  it('offers the player bar’s Download button, and tells the app how a press went', async () => {
    const { sc, plugin } = await start(track([MP3]))
    expect(sc.offered).toEqual([true])

    plugin.download()
    await vi.waitFor(() => expect(sc.done).toEqual(['']))
    expect(sc.saved).toHaveLength(1)

    sc.track = track([ENCRYPTED])
    plugin.download()
    await vi.waitFor(() =>
      expect(sc.done).toEqual([
        '',
        'This track is protected by DRM (Widevine), so it can’t be saved.'
      ])
    )
  })

  it('changes the folder only when the user picks one', async () => {
    const { sc, plugin } = await start(track([MP3]))
    const before = sc.statuses.length
    plugin.action('folder')
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(sc.statuses.slice(before)).toEqual([]) // Cancel changes nothing

    sc.chosenFolder = 'D:\\Music'
    plugin.action('folder')
    await vi.waitFor(() =>
      expect(sc.statuses.at(-1)).toEqual({
        lead: 'Folder changed',
        detail: 'Files now go to D:\\Music.'
      })
    )
  })

  it('saves AAC when SoundCloud lists MP3 but will not serve it', async () => {
    const { sc, download } = await start(track([MP3, AAC]))
    sc.mp3Gone = true
    expect((await download())?.lead).toBe('Saved')
    expect(sc.saved[0]).toMatchObject({ extension: 'm4a' })

    const onlyMp3 = await start(track([MP3]))
    onlyMp3.sc.mp3Gone = true
    expect((await onlyMp3.download())?.problem).toBe(
      'SoundCloud answered 404 for every format of this track the Downloader can save.'
    )
  })

  it('says a DRM-protected track cannot be saved, and saves nothing', async () => {
    const { sc, download } = await start(track([ENCRYPTED]))
    expect(await download()).toMatchObject({
      lead: 'Not saved',
      problem: 'This track is protected by DRM (Widevine), so it can’t be saved.'
    })
    expect(sc.saved).toEqual([])
  })

  it('refuses a playlist whose parts are encrypted', async () => {
    const { sc, download } = await start(track([MP3]))
    sc.playlist = () =>
      '#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://x"\n#EXTINF:10,\n/media/0/1.mp3\n'
    expect((await download())?.problem).toContain('DRM')
    expect(sc.saved).toEqual([])
  })

  it('says when SoundCloud plays only a preview, or nothing, in this country', async () => {
    const preview = await start(track([{ ...MP3, snipped: true }], { policy: 'SNIP' }))
    expect((await preview.download())?.problem).toBe(
      'SoundCloud only plays you a 30-second preview of this track (Go+).'
    )
    const blocked = await start(track([MP3], { policy: 'BLOCK' }))
    expect((await blocked.download())?.problem).toBe(
      'SoundCloud doesn’t play this track in your country.'
    )
    expect([...preview.sc.saved, ...blocked.sc.saved]).toEqual([])
  })

  it('reads a new client id when SoundCloud stops accepting the old one', async () => {
    const { sc, download } = await start(track([MP3]))
    expect((await download())?.lead).toBe('Saved')
    const homePageReads = sc.fetched.filter((u) => u === 'https://soundcloud.com/').length

    sc.clientId = 'b'.repeat(32)
    sc.accepted = new Set([sc.clientId])
    expect((await download())?.lead).toBe('Saved')
    expect(sc.fetched.filter((u) => u === 'https://soundcloud.com/')).toHaveLength(
      homePageReads + 1
    )
  })

  it('keeps the client id between runs, so a new run does not read SoundCloud’s home page', async () => {
    const first = await start(track([MP3]))
    expect((await first.download())?.lead).toBe('Saved')
    expect(first.sc.storage.get('clientId')).toBe('a'.repeat(32))

    const next = await start(track([MP3]), first.sc.storage)
    expect((await next.download())?.lead).toBe('Saved')
    expect(next.sc.fetched.filter((u) => !u.includes('api-v2') && !u.includes('m3u8'))).toEqual(
      []
    )
  })

  it('stops asking SoundCloud once its bot check refuses, and says how to stop it', async () => {
    const { sc, download } = await start(track([MP3]))
    sc.botCheck = true
    const refused = await download()
    expect(refused).toMatchObject({ lead: 'Not saved' })
    expect(refused?.problem).toContain('turn the Downloader off')
    // One request, then nothing: no second client id read, no retry.
    expect(sc.fetched).toEqual(['https://soundcloud.com/'])

    sc.botCheck = false
    expect((await download())?.problem).toContain('turn the Downloader off')
    expect(sc.fetched).toHaveLength(1)
  })

  it('does not retry with a new client id when the bot check refuses a kept one', async () => {
    const { sc, download } = await start(track([MP3]), new Map([['clientId', 'a'.repeat(32)]]))
    sc.botCheck = true
    expect((await download())?.problem).toContain('bot check')
    expect(sc.fetched).toHaveLength(1)
    expect(sc.fetched[0]).toContain('/resolve')
  })

  it('says why when main could not write the file', async () => {
    const { sc, download } = await start(track([MP3]))
    sc.saveFails = 'the server answered 403 for part 2 of 2'
    expect(await download()).toMatchObject({
      lead: 'Not saved',
      problem: 'the server answered 403 for part 2 of 2'
    })
  })

  it('asks only hosts its plugin.json lists', async () => {
    const { sc, download } = await start(track([MP3]))
    sc.playlist = () => '#EXTM3U\n#EXTINF:10,\nhttps://elsewhere.example/1.mp3\n'
    expect((await download())?.problem).toBe(
      'A download from elsewhere.example needs the "network:elsewhere.example" permission in plugin.json'
    )
    expect(sc.saved).toEqual([])
  })
})
