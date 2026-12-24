import type { NowPlaying } from './now-playing'
import type { AudioFilter } from './audio'
import type { MilkdropChange, VisualLook } from './visualizer'

export type { AudioFilter } from './audio'
export type { MilkdropChange, VisualLook } from './visualizer'

/**
 * The API a plugin is written against: the `bsc` object its `activate` receives.
 *
 * This file is the contract. src/main/plugin-sandbox.ts builds the object to this type, the
 * bundled plugins in resources/plugins type-check against it through JSDoc, and
 * docs/CUSTOM_PLUGINS.md documents it for everyone else. Change one, change all three.
 *
 * A plugin is CommonJS-style:
 *
 *   module.exports = {
 *     async activate(bsc) { … },
 *     async deactivate() { … }   // optional
 *   }
 *
 * It runs in a process of its own, in a context with no `require`, no `process` and no file
 * system — only what is here. Anything that reaches outside that process asks main, which
 * checks it against the permissions the user approved when turning the plugin on.
 */
export type PluginApi = {
  readonly plugin: { readonly id: string; readonly version: string }

  /** Write to the app's log, tagged with the plugin's id. */
  log(...values: unknown[]): void
  warn(...values: unknown[]): void

  /** The language BetterSoundCloud speaks, as a code: "en", "ru", "pt-BR". */
  readonly language: string
  /**
   * One of the plugin's own texts in that language, from its `languages/<code>.json`, or from its
   * `languages/en.json` where that has none, or the key itself where neither has. `values` fill
   * the text's {placeholders}; `count` also picks its plural form (`queued_one`, `queued_other`).
   */
  t(key: string, values?: Record<string, string | number>): string

  /** What SoundCloud is playing. Needs the `nowPlaying` permission. */
  readonly nowPlaying: {
    get(): Promise<NowPlaying | null>
    /**
     * Every change: a new track, play or pause, a seek — and the clock, so once a second
     * while a track plays. Returns a function that stops listening.
     */
    onChange(listener: (nowPlaying: NowPlaying | null) => void): () => void
  }

  /** The plugin's own settings, as declared in its plugin.json. Secret ones are read apart. */
  readonly settings: {
    get(): Record<string, boolean | string>
    onChange(listener: (values: Record<string, boolean | string>) => void): () => void
    /** A `secret` setting's value, '' when the user has not set one. */
    secret(key: string): Promise<string>
  }

  /**
   * The line under the plugin in settings, saying whether it is working — the same pattern as
   * Discord's. `lead` is the state in a few words; `detail` the rest of the sentence; `problem`
   * a separate line for something wrong. Null clears it.
   */
  readonly status: { set(status: PluginStatus | null): void }

  /** Buttons under the status line, e.g. "Connect account". Up to four. */
  readonly actions: {
    set(actions: PluginAction[]): void
    onPress(listener: (actionId: string) => void): () => void
  }

  /** Small JSON values kept between runs, for this plugin only. */
  readonly storage: {
    get(key: string): Promise<unknown>
    set(key: string, value: unknown): Promise<void>
  }

  /**
   * Strings kept encrypted by the operating system (DPAPI, Keychain, libsecret), for this plugin
   * only. Needs the `secrets` permission. Rejects where the system has no real encryption —
   * a Linux desktop without a keyring — rather than pretending.
   */
  readonly secrets: {
    get(key: string): Promise<string | null>
    set(key: string, value: string): Promise<void>
    delete(key: string): Promise<void>
  }

  /**
   * An https request to a host the plugin listed as `network:<host>`. Anything else rejects
   * before a byte is sent. Goes through the app's own network stack, so system proxies apply.
   */
  fetch(url: string, init?: PluginFetchInit): Promise<PluginResponse>

  /** Open an https page on a host the plugin listed as `browser:<host>`, in the user's browser. */
  openInBrowser(url: string): Promise<void>

  /** Hex digests, for APIs that sign their requests (Last.fm signs with MD5). */
  readonly hash: { md5(text: string): string; sha256(text: string): string }

  /**
   * Shape how SoundCloud sounds. Needs the `audio` permission.
   *
   * A plugin describes filters, or a key shift; the app's audio engine applies them to
   * SoundCloud's playback without touching SoundCloud's page, and turns everything down by the
   * largest boost so nothing distorts (no plugin can make SoundCloud louder than it plays). The
   * shift comes first and every plugin's filters after it, in turn. When none is asking for a
   * change, the engine does not run at all.
   *
   * When this plugin stops — turned off, crashed, or updated — its changes are removed for it.
   */
  readonly audio: {
    /** Replace this plugin's filters: at most 16. An empty or flat list asks for nothing. */
    set(filters: AudioFilter[]): Promise<void>
    /**
     * Move everything up or down by this many semitones, at the same speed: −12 to 12, fractions
     * allowed (0.01 is a cent). 0 asks for nothing. Every plugin's shifts add up, within an octave.
     * Shifting adds about 0.08 s of delay while it runs.
     */
    setPitch(semitones: number): Promise<void>
    /** Remove this plugin's filters and shift. */
    clear(): Promise<void>
    /**
     * Draw what SoundCloud plays: a look per place, or null for none. Places and looks:
     * `showcase` (the full-screen view): `'bars'` along the bottom, `'ring'` around the sleeve,
     * `'wave'`, a flowing line through the bands, mirrored about its middle, or `'milkdrop'`, a
     * MilkDrop preset filling the room; `strip` (standing on SoundCloud's player while a track is
     * loaded): `'bars'` or `'wave'`; `view` (a view of its own over SoundCloud's page, opened from
     * the player bar): `'bars'`, `'wave'` or `'milkdrop'`; `backdrop` (behind SoundCloud's page,
     * which it makes see-through and dark, shown while music plays): `'milkdrop'` alone, its
     * black taken out so only its light shows, as strongly as `backdropStrength` says (0.2 to 1,
     * 0.6 if not given). `presetSet` says which presets MilkDrop plays: `'all'` (the default) or
     * `'liked'`, those the listener liked (all of them while none are). `presets` says when MilkDrop moves to
     * another preset by itself: `'timed'` (every 30 seconds, the default), `'track'` (with each new
     * track) or `'still'` (only when the listener asks). The app draws it; the engine runs only
     * while one is on screen, and reads the sound at the very end of its chain, so it shows what
     * is heard.
     *
     * Resolves with `reducedMotion: true` when the system asks for reduced motion: nothing is
     * drawn then, and the plugin's status line should say so. `milkdrop: false` when MilkDrop
     * cannot be drawn (it needs hardware acceleration): Bars are drawn in its place, and nothing
     * behind the page.
     */
    visualize(
      config: {
        showcase?: VisualLook | 'off' | null
        strip?: VisualLook | 'off' | null
        view?: VisualLook | 'off' | null
        backdrop?: 'milkdrop' | 'off' | null
        presets?: MilkdropChange
        backdropStrength?: number
        presetSet?: 'all' | 'liked'
      } | null
    ): Promise<{
      reducedMotion: boolean
      milkdrop: boolean
    }>
    /** What the engine is doing: with the current status at once, then on every change. */
    onStatus(listener: (status: AudioStatus) => void): () => void
    /**
     * Filters for a graphic equaliser: one per band (a low shelf, peaks, a high shelf), tuned so
     * the sound passes through each band's gain. Pure, and the same function the settings panel
     * draws an `equaliser` setting with.
     */
    graphicEqualiser(bands: number[], gains: number[]): AudioFilter[]
  }

  /**
   * Save a file into the user's Downloads folder, or the folder they chose for this plugin. Needs
   * the `downloads` permission, and every address must be on a host the plugin lists as
   * `network:<host>`.
   */
  readonly downloads: {
    /**
     * Fetch `urls` in order and write them one after another as one file, `name.extension`,
     * made safe for every system (no `/ \ : * ? " < > |`, no device names) and numbered rather
     * than overwrite a file already there. Resolves with the name it was saved under once the
     * whole file is written; rejects, leaving nothing behind, if any part fails.
     */
    save(request: { name: string; extension: 'mp3' | 'm4a'; urls: string[] }): Promise<{
      file: string
    }>
    /** Show a file this plugin saved during this run in the system's file manager. */
    show(file: string): Promise<void>
    /** Where `save` writes: the folder the user chose for this plugin, else Downloads. */
    folder(): Promise<string>
    /**
     * Let the user pick another folder, in the system's folder picker. Resolves with it, or null
     * when they cancel. Only the user picks: a plugin cannot name a folder itself.
     */
    chooseFolder(): Promise<string | null>
    /**
     * Offer a Download button in SoundCloud's player bar, for as long as this listens. A press
     * calls `listener`; the button is busy until its promise settles, and if it rejects, the app
     * shows the error's message in a notification. A saved file is announced by `save` itself:
     * a notification that shows the file in its folder when clicked.
     */
    onRequest(listener: () => void | Promise<void>): () => void
  }
}

/**
 * The audio engine, for a plugin: `off` when nothing is asked of it, `stopped` when it cannot run
 * or stepped aside, with `message` saying why in a sentence for the plugin's status line.
 */
export type AudioStatus = {
  state: 'off' | 'starting' | 'running' | 'stopped'
  message: string
}

export type PluginFetchInit = {
  method?: 'GET' | 'POST'
  headers?: Record<string, string>
  body?: string
}

export type PluginResponse = {
  status: number
  ok: boolean
  text(): Promise<string>
  json(): Promise<unknown>
}

export type PluginStatus = { lead: string; detail?: string; problem?: string }

export type PluginAction = { id: string; label: string; disabled?: boolean }

/** What a plugin's script assigns to `module.exports`. */
export type PluginModule = {
  activate(bsc: PluginApi): void | Promise<void>
  deactivate?(): void | Promise<void>
}
