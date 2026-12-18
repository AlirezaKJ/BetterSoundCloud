// @ts-check
/**
 * The Downloader, as a BetterSoundCloud plugin: saves the track that is playing into the
 * Downloads folder.
 *
 * A plugin and not core (docs/TODO.md, "Build DownloaderService as a bundled plugin"): it rides
 * SoundCloud's unofficial API, which can change under it, and when it breaks only this plugin
 * says so; the app carries on.
 *
 * HOW. The same requests SoundCloud's own page makes to play a track:
 *   1. a `client_id`, read from SoundCloud's scripts (as the `soundcloud-downloader` package does);
 *   2. `/resolve` turns the track's page into its description and its transcodings;
 *   3. the transcoding we can save: MP3 over HLS, else AAC over HLS (fragmented MP4, saved as
 *      .m4a), else the old progressive MP3; its address comes from one more request;
 *   4. the HLS playlist lists the parts, and `bsc.downloads.save` has main fetch them in order
 *      into one file. Concatenated, MP3 parts are an MP3 and an MP4's init and fragments a
 *      fragmented MP4, so nothing needs re-encoding.
 * Every request goes through `bsc.fetch` (the app's network stack, in this plugin's process)
 * and main: never SoundCloud's page, where v0.7.x's requests were all refused by CORS.
 *
 * THE BOT CHECK. Steps 1 to 3 are not how SoundCloud's own page asks: no cookies, and a client id
 * read from its scripts. That bends the app's "parity, not evasion" rule, which the maintainer
 * accepted for this plugin on the condition that it is a switch: off by default, and nothing is
 * sent until a press. To ask as little as possible, the client id is kept between runs, and once
 * the bot check refuses a request this run asks nothing more. The planned replacement asks the
 * API nothing at all, reusing the playlist SoundCloud's own player already fetched (docs/TODO.md).
 *
 * WHAT IT REFUSES, AND SAYS SO. A track protected by DRM (Widevine: only encrypted transcodings,
 * or a playlist with a key), a 30-second preview (a Go+ track for someone without Go+), and a
 * track SoundCloud blocks in the listener's country. Every failure lands on the status line;
 * "Saved" comes only once main has written the whole file.
 */

/** @typedef {import('../../../src/shared/plugin-api').PluginApi} PluginApi */
/** @typedef {import('../../../src/shared/now-playing').NowPlaying} NowPlaying */
/** @typedef {{ url: string, protocol: 'hls' | 'progressive', extension: 'mp3' | 'm4a' }} Choice */

const SITE = 'https://soundcloud.com/'
const API = 'https://api-v2.soundcloud.com'
/** The shape of SoundCloud's web client id. */
const CLIENT_ID = /^[A-Za-z0-9]{32}$/

/** @type {PluginApi | null} */
let api = null
/** @type {NowPlaying | null} */
let current = null
let busy = false
/** The last file saved, for "Show in folder". */
let lastFile = ''
/** Where files go, as main says: the folder the user chose, else Downloads. */
let folder = ''
/**
 * Read from SoundCloud's scripts, and again only when SoundCloud stops accepting it. Kept between
 * runs (`bsc.storage`): reading it means loading SoundCloud's home page without its cookies,
 * the request least like SoundCloud's own page, so it should happen rarely, not once per launch.
 */
let clientId = ''
/**
 * Set once SoundCloud's bot check (DataDome) has refused one of our requests. From then on this
 * run asks SoundCloud nothing more, since more requests would only add to what the bot check
 * holds against the listener's IP and their sign-in; turning the plugin off and on tries again.
 */
let botChecked = false

/** What the listener reads when the bot check refuses us: what happened, and the way out. */
const BOT_CHECK =
  'SoundCloud’s bot check refused the Downloader. If SoundCloud starts blocking your sign-in, likes or follows, turn the Downloader off.'

module.exports = {
  /** @param {PluginApi} bsc */
  async activate(bsc) {
    api = bsc
    bsc.nowPlaying.onChange((track) => {
      const changed = (track?.url ?? '') !== (current?.url ?? '')
      current = track
      if (changed) showActions()
    })
    bsc.actions.onPress((id) => {
      // The status line already says how it went.
      if (id === 'download') download().catch(() => undefined)
      if (id === 'folder') void changeFolder(bsc)
      if (id === 'show' && lastFile) {
        bsc.downloads.show(lastFile).catch((/** @type {unknown} */ error) => {
          bsc.warn('could not show the file:', error)
        })
      }
    })
    // The player bar's Download button: the app says "Saved", or this rejection's message.
    bsc.downloads.onRequest(() => download())
    current = await bsc.nowPlaying.get()
    folder = await bsc.downloads.folder()
    const kept = await bsc.storage.get('clientId')
    if (typeof kept === 'string' && CLIENT_ID.test(kept)) clientId = kept
    bsc.status.set({
      lead: 'Ready',
      detail: `Press the download button in the play bar, or “Download this track” here. Files go to ${folder}.`
    })
    showActions()
  }
}

/**
 * The user picks another folder in the system's picker; main keeps it.
 * @param {PluginApi} bsc
 */
async function changeFolder(bsc) {
  try {
    const chosen = await bsc.downloads.chooseFolder()
    if (!chosen) return
    folder = chosen
    bsc.status.set({ lead: 'Folder changed', detail: `Files now go to ${folder}.` })
  } catch (error) {
    bsc.status.set({ lead: 'Folder not changed', problem: message(error) })
  }
}

function showActions() {
  if (!api) return
  /** @type {{ id: string, label: string, disabled?: boolean }[]} */
  const actions = [
    {
      id: 'download',
      label: busy ? 'Downloading…' : 'Download this track',
      disabled: busy || !current?.url
    }
  ]
  if (lastFile) actions.push({ id: 'show', label: 'Show in folder' })
  actions.push({ id: 'folder', label: 'Change folder…' })
  api.actions.set(actions)
}

/** Rejects with what went wrong, after the status line says it too. */
async function download() {
  const track = current
  if (!api || busy) return
  if (!track?.url) throw new Error('Nothing is playing.')
  busy = true
  showActions()
  const name = fileName(track)
  api.status.set({ lead: 'Downloading', detail: `“${name}”` })
  try {
    const { file } = await save(api, track, name)
    lastFile = file
    api.status.set({ lead: 'Saved', detail: `“${file}” is in ${folder}.` })
  } catch (error) {
    api.status.set({ lead: 'Not saved', detail: `“${name}”`, problem: message(error) })
    api.warn('download failed:', error)
    throw error
  } finally {
    busy = false
    showActions()
  }
}

/**
 * @param {PluginApi} bsc
 * @param {NowPlaying} track
 * @param {string} name
 */
async function save(bsc, track, name) {
  if (botChecked) throw new Error(BOT_CHECK)
  const found = await apiGet(bsc, `${API}/resolve`, { url: track.url })
  if (found === null) {
    throw new Error('SoundCloud can’t find this track. It may be private or removed.')
  }
  const info = record(found)
  if (info['kind'] !== 'track')
    throw new Error('SoundCloud doesn’t describe this page as a track.')
  if (info['policy'] === 'BLOCK') {
    throw new Error('SoundCloud doesn’t play this track in your country.')
  }
  if (info['policy'] === 'SNIP') {
    throw new Error('SoundCloud only plays you a 30-second preview of this track (Go+).')
  }

  const media = record(info['media'])
  const transcodings = Array.isArray(media['transcodings']) ? media['transcodings'] : []
  const choices = transcodingChoices(transcodings)
  if (choices.length === 0) {
    throw new Error(
      isProtected(transcodings)
        ? 'This track is protected by DRM (Widevine), so it can’t be saved.'
        : 'SoundCloud offers this track in no format the Downloader can save.'
    )
  }

  // SoundCloud still lists MP3 for many tracks whose MP3 stream it no longer serves (404), so a
  // format it will not hand out is skipped for the next one.
  const authorization = info['track_authorization']
  const params = typeof authorization === 'string' ? { track_authorization: authorization } : {}
  for (const choice of choices) {
    const stream = await apiGet(bsc, choice.url, params)
    if (stream === null) continue
    const streamUrl = record(stream)['url']
    if (typeof streamUrl !== 'string') {
      throw new Error('SoundCloud gave no address for the audio.')
    }
    return saveStream(bsc, name, choice, streamUrl)
  }
  throw new Error(
    'SoundCloud answered 404 for every format of this track the Downloader can save.'
  )
}

/**
 * @param {PluginApi} bsc
 * @param {string} name
 * @param {Choice} choice
 * @param {string} streamUrl
 */
async function saveStream(bsc, name, choice, streamUrl) {
  let urls = [streamUrl]
  if (choice.protocol === 'hls') {
    const response = await bsc.fetch(streamUrl)
    if (!response.ok)
      throw new Error(`SoundCloud answered ${response.status} for the playlist.`)
    urls = playlistParts(await response.text(), streamUrl)
  }
  return bsc.downloads.save({ name, extension: choice.extension, urls })
}

/**
 * The transcodings we can save, best first: MP3 over HLS (what people expect of a download),
 * then AAC over HLS, then progressive MP3. Never a preview (`snipped`), never an encrypted one.
 * @param {unknown[]} list
 * @returns {Choice[]}
 */
function transcodingChoices(list) {
  /** @type {Choice[]} */
  const found = []
  for (const item of list) {
    const transcoding = record(item)
    const format = record(transcoding['format'])
    const url = transcoding['url']
    const protocol = format['protocol']
    const mime = typeof format['mime_type'] === 'string' ? format['mime_type'] : ''
    if (typeof url !== 'string' || transcoding['snipped'] === true) continue
    if (protocol !== 'hls' && protocol !== 'progressive') continue
    if (mime === 'audio/mpeg' || mime === 'audio/mpegurl') {
      found.push({ url, protocol, extension: 'mp3' })
    } else if (protocol === 'hls' && mime.startsWith('audio/mp4')) {
      found.push({ url, protocol, extension: 'm4a' })
    }
  }
  /** @param {Choice} c */
  const rank = (c) => (c.extension === 'mp3' ? 0 : 1) + (c.protocol === 'hls' ? 0 : 2)
  return found.sort((a, b) => rank(a) - rank(b))
}

/** @param {unknown[]} list */
function isProtected(list) {
  return list.some((item) => {
    const protocol = record(record(item)['format'])['protocol']
    return typeof protocol === 'string' && protocol.includes('encrypted')
  })
}

/**
 * The parts of an HLS playlist, in order: the init section (`#EXT-X-MAP`, for MP4) first, then
 * every segment, each made absolute against the playlist's own address. A key other than NONE
 * means the parts are encrypted, so nothing saved would play.
 * @param {string} text
 * @param {string} base
 */
function playlistParts(text, base) {
  /** @type {string[]} */
  const parts = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('#EXT-X-KEY') && !/METHOD=NONE/.test(line)) {
      throw new Error('This track is protected by DRM (Widevine), so it can’t be saved.')
    }
    if (line.startsWith('#EXT-X-MAP')) {
      const uri = /URI="([^"]+)"/.exec(line)?.[1]
      if (uri) parts.push(new URL(uri, base).href)
    } else if (line && !line.startsWith('#')) {
      parts.push(new URL(line, base).href)
    }
  }
  if (parts.length === 0) throw new Error('SoundCloud’s playlist for this track is empty.')
  return parts
}

/**
 * A GET to SoundCloud's API with our client id, read as JSON, or null for a 404. A 401 or 403
 * with an id we read earlier means SoundCloud has moved on to a new one: read it again and try
 * once more. Never when the bot check refused us, which a retry would only provoke further.
 * @param {PluginApi} bsc
 * @param {string} address
 * @param {Record<string, string>} params
 * @returns {Promise<unknown>}
 */
async function apiGet(bsc, address, params) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const fresh = !clientId
    if (fresh) {
      clientId = await findClientId(bsc)
      await bsc.storage.set('clientId', clientId).catch((/** @type {unknown} */ error) => {
        bsc.warn('could not keep the client id:', error)
      })
    }
    const url = new URL(address)
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
    url.searchParams.set('client_id', clientId)
    const response = await bsc.fetch(url.href)
    if (response.ok) return response.json()
    await refuseIfBotCheck(response)
    if ((response.status === 401 || response.status === 403) && !fresh) {
      clientId = ''
      continue
    }
    if (response.status === 404) return null
    throw new Error(`SoundCloud answered ${response.status} to ${url.pathname}.`)
  }
  throw new Error('SoundCloud refused the Downloader’s requests.')
}

/**
 * SoundCloud's web client id, from the scripts its home page loads. The id sits in one of the
 * last ones, so they are read from the end.
 * @param {PluginApi} bsc
 */
async function findClientId(bsc) {
  const page = await bsc.fetch(SITE)
  if (!page.ok) {
    await refuseIfBotCheck(page)
    throw new Error(`SoundCloud answered ${page.status}.`)
  }
  const html = await page.text()
  const scripts = [
    ...html.matchAll(/<script[^>]+src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g)
  ].map((m) => m[1] ?? '')
  for (const src of scripts.reverse()) {
    const script = await bsc.fetch(src)
    if (!script.ok) continue
    const id = /client_id\s*:\s*"([A-Za-z0-9]{32})"/.exec(await script.text())?.[1]
    if (id) return id
  }
  throw new Error('Couldn’t read SoundCloud’s client id. SoundCloud may have changed its site.')
}

/**
 * When a refusal came from SoundCloud's bot check rather than SoundCloud itself, say so and ask
 * nothing more this run (`botChecked`). DataDome's answer to a request it blocks carries the
 * address of its captcha page on captcha-delivery.com, the host src/main/diagnostics.ts knows its
 * challenges by. Not yet seen from this plugin; any other refusal is reported as it was.
 * @param {{ text(): Promise<string> }} response a response that was not ok
 */
async function refuseIfBotCheck(response) {
  const body = await response.text()
  if (!body.includes('captcha-delivery.com')) return
  botChecked = true
  throw new Error(BOT_CHECK)
}

/**
 * "Artist - Title", unless the title already names the artist that way, as uploads often do.
 * Main makes it safe to save (no `/ \ : * ? " < > |`).
 * @param {NowPlaying} track
 */
function fileName(track) {
  const title = track.title || 'Untitled'
  return track.artist && !title.includes(' - ') ? `${track.artist} - ${title}` : title
}

/** @param {unknown} value @returns {Record<string, unknown>} */
function record(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? /** @type {Record<string, unknown>} */ (value)
    : {}
}

/** @param {unknown} error */
function message(error) {
  return typeof error === 'object' && error !== null && 'message' in error
    ? String(error.message)
    : String(error)
}
