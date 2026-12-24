/**
 * The single source of truth for settings.
 *
 * Every setting is defined exactly once, here. The TypeScript type, the settings form,
 * the persisted defaults and the validation all derive from this object. v0.7.x defined
 * each setting in four places — markup in `app/index.html`, a `dbResolve` in
 * `settings.js`, a `dbSetItem` in `updateLS()`, and a `querySelector` + listener in
 * `ui.js` — and they drifted.
 *
 * Adding a setting means adding one entry here, and its words to resources/languages/en.json:
 * `settings.<key>.label`, a `.help` line, and `.options.<option>` for a dropdown
 * (src/shared/setting-words.ts reads them). Nothing else.
 */

import { joinKeys, parseKeys } from './shortcuts'

export const SECTIONS = [
  'general',
  'appearance',
  'themes',
  'discord',
  'plugins',
  'shortcuts',
  'advanced',
  // No settings of its own: the version, what is new in it, and where to report a problem.
  'about'
] as const

export type Section = (typeof SECTIONS)[number]

/** The headings inside a section. What each says is `settings.groups.<group>` in en.json. */
export type SettingGroup =
  | 'window'
  | 'page'
  | 'player'
  | 'everyTheme'
  | 'playback'
  | 'volume'
  | 'visualizer'
  | 'moving'
  | 'settings'
  | 'adBlocking'
  | 'performance'

type Base = {
  readonly section: Section
  /**
   * Set to `false` while the feature behind a setting does not exist yet. The settings
   * panel renders those disabled with a "not implemented yet" note instead of offering a
   * control that silently does nothing. Omit it once the setting is actually read
   * somewhere — an omitted `wired` means the setting works.
   *
   * This exists because the schema is written ahead of the features. Without it, the
   * release meant to restore trust would ship eight toggles that do nothing.
   */
  readonly wired?: false
  /**
   * When the effect lands, if not immediately. Omitted means immediate.
   *
   * Most settings apply live: the main process reads them per request or re-injects CSS
   * into the open document. A few cannot. Saying so in the schema rather than in prose
   * keeps the claim next to the setting and testable — see the guard in the test that
   * forbids hand-typed "requires a restart" help strings.
   */
  readonly applies?: 'reload' | 'restart'
  /**
   * A live line under the control saying whether the feature behind it is actually working,
   * when that can change without the setting changing. `discord`: whether the Discord app is
   * running and connected. `updates`: what the updater is doing, with its one button (check,
   * download, restart to install, open the download page). `glass`: why there is no glass under
   * the window while the box is ticked (safe mode, hardware acceleration off, before Windows 11).
   * `playback`, `volume`: why a group of shortcuts cannot reach SoundCloud on this computer.
   * `language`: how much of the language in use is translated, and the languages folder.
   * A ticked box over a feature that cannot work right now is a control that silently does
   * nothing — the line is how the panel says so.
   */
  readonly statusFrom?: 'discord' | 'updates' | 'glass' | 'playback' | 'volume' | 'language'
  /**
   * Drawn by its own component in the settings panel instead of as an ordinary row, because a
   * plain control would not do: `themes` is the theme list (Themes.svelte), `background` the
   * background picker with its preview (Background.svelte), `keys` a shortcut's "Also in other
   * apps" switch, drawn inside that shortcut's row (its `anywhere`). The value is still stored,
   * coerced and defaulted from this schema like every other setting.
   */
  readonly drawnBy?: 'themes' | 'background' | 'keys'
  /**
   * The only platforms where the setting can do anything, when it is not all of them. The panel
   * leaves the row out elsewhere rather than offer a switch that silently does nothing (the same
   * honesty as `wired`); the value is still stored and defaulted everywhere, so a profile moved
   * between machines keeps it.
   */
  readonly platforms?: readonly ('win32' | 'darwin' | 'linux')[]
  /**
   * The heading this setting sits under in its section, so a long section reads in groups
   * ("Window", "Player"). A group's settings must be next to each other here; the panel starts a
   * new heading wherever the group changes.
   */
  readonly group?: SettingGroup
  /**
   * A small drawing of the window beside the row, showing what the setting changes. It follows
   * the setting, so switching it shows the difference (renderer/settings/SettingFigure.svelte).
   */
  readonly figure?: 'hide-bar' | 'auto-hide' | 'stretch-bars' | 'minimal-nav' | 'player-buttons'
}

export type SettingDef =
  | (Base & { readonly kind: 'boolean'; readonly default: boolean })
  | (Base & {
      readonly kind: 'number'
      readonly default: number
      readonly min: number
      readonly max: number
      readonly step?: number
      /** Printed beside the field, so the number says what it counts ("%"). */
      readonly unit?: string
      /** Drawn as a slider with its value beside it, like the Background's, not a typed field. */
      readonly slider?: true
    })
  | (Base & { readonly kind: 'string'; readonly default: string })
  | (Base & {
      /**
       * A shortcut: up to two key combinations, separated by a space, or '' for none
       * (src/shared/shortcuts.ts says how they are written). Drawn as key chips you press to record
       * new keys (ShortcutKeys.svelte); main listens for them (main/shortcuts.ts).
       */
      readonly kind: 'keys'
      readonly default: string
      /**
       * The boolean setting saying whether these keys also work while another app is in front
       * (`globalShortcut`), drawn in this row. Only the playback and volume keys have one: a key
       * that reloads or zooms SoundCloud's page means nothing from another app.
       */
      readonly anywhere?: string
    })
  | (Base & {
      readonly kind: 'enum'
      readonly default: string
      /** What each is called is in en.json. A dropdown must have words for every one (pinned). */
      readonly options: readonly string[]
      /** Drawn as a row of picture tiles, one per option, instead of a dropdown (SettingFigure). */
      readonly tiles?: true
    })

export const SETTINGS = {
  // `string`, not `enum`: the languages are the files there are (main/languages.ts), the user's own
  // among them. `system` is the computer's language, or English if there is no file for it. Read
  // once, as the app starts; never let it reach the languages SoundCloud sees (shared/identity.ts).
  'general.language': {
    kind: 'string',
    default: 'system',
    section: 'general',
    applies: 'restart',
    statusFrom: 'language'
  },
  // Where each choice goes, and which pages "Where you left off" may reopen: src/shared/start-page.ts.
  // `stream` keeps SoundCloud's old name for its Feed: renaming a stored value would need a
  // settings-version step, for nothing.
  'general.startupUrl': {
    kind: 'enum',
    default: 'discover',
    options: ['discover', 'stream', 'library', 'lastVisited'],
    section: 'general'
  },
  // Read when the window closes (`keepsRunningWhenClosed` in index.ts), so it applies at once.
  'general.minimizeToTray': {
    kind: 'boolean',
    default: false,
    section: 'general',
    // macOS always keeps the app running when its window closes, so the switch would do nothing.
    platforms: ['win32', 'linux']
  },
  // The key keeps its old name so stored values carry over; it now governs downloading and
  // installing as well as checking (main/updater.ts).
  'general.checkForUpdates': {
    kind: 'boolean',
    default: true,
    section: 'general',
    statusFrom: 'updates'
  },

  // Pictures rather than a dropdown: a light window, a dark one, and the two together.
  'appearance.colorScheme': {
    kind: 'enum',
    default: 'system',
    options: ['system', 'light', 'dark'],
    tiles: true,
    section: 'appearance'
  },
  'appearance.hideMenuBar': {
    kind: 'boolean',
    default: false,
    section: 'appearance',
    group: 'window',
    figure: 'hide-bar'
  },
  // A browser's compact mode (Zen's, the user's reference): main watches the pointer and slides
  // SoundCloud's header in when it touches the top edge (`watchAutoHideHeader` in window.ts).
  'appearance.autoHideHeader': {
    kind: 'boolean',
    default: false,
    section: 'appearance',
    group: 'window',
    figure: 'auto-hide'
  },
  'appearance.zoomFactor': {
    kind: 'number',
    default: 100,
    min: 10,
    max: 500,
    step: 5,
    unit: '%',
    section: 'appearance',
    group: 'page'
  },
  'appearance.fullWidthLayout': {
    kind: 'boolean',
    default: true,
    section: 'appearance',
    group: 'page',
    figure: 'stretch-bars'
  },
  // On by default since the lyrics button works (2026-10-28). Independent of `hideMenuBar`: that
  // setting owns the header overlay because that overlay carries the only way back, which has
  // nothing to do with the player.
  'appearance.playerButtons': {
    kind: 'boolean',
    default: true,
    section: 'appearance',
    group: 'player',
    figure: 'player-buttons'
  },

  // Not a theme: it goes on top of whichever theme is selected, so it can be combined with any
  // of them. It was a theme until 2026-10-27; `upgradeValues` moves old choices onto it.
  'appearance.minimalNavigation': {
    kind: 'boolean',
    default: false,
    section: 'themes',
    group: 'everyTheme',
    figure: 'minimal-nav'
  },

  // v0.7.x's "Custom Background" (its custombg plugin), done without touching SoundCloud's page:
  // one CSS layer under the page, drawn by `backgroundCss` in content-css.ts. `artwork` is the
  // track that is playing, `picture` one the user chose (stored by main/background.ts).
  'appearance.background': {
    kind: 'enum',
    default: 'none',
    options: ['none', 'artwork', 'picture'],
    section: 'themes',
    drawnBy: 'background'
  },
  'appearance.backgroundBlur': {
    kind: 'number',
    default: 24,
    min: 0,
    max: 40,
    step: 1,
    section: 'themes',
    drawnBy: 'background'
  },
  // 25% by default, measured: at 40% a light picture washed out the grey secondary text of the
  // darker themes (Nocturnal, PostMorphic) on SoundCloud's discover page.
  'appearance.backgroundStrength': {
    kind: 'number',
    default: 25,
    min: 5,
    max: 100,
    step: 5,
    section: 'themes',
    drawnBy: 'background'
  },

  // A live blur of what is behind the window, under every view (native/window-glass, CLAUDE.md
  // §17 "Glass"). Windows only: elsewhere the native layer does not exist.
  'appearance.glass': {
    kind: 'boolean',
    default: false,
    section: 'themes',
    group: 'everyTheme',
    platforms: ['win32'],
    statusFrom: 'glass'
  },
  // 35% by default, the darkest tint at which a light wallpaper still visibly shows through while
  // SoundCloud's grey secondary text stays readable over a white one (checked by eye, 2026-11-10).
  'appearance.glassTint': {
    kind: 'number',
    default: 35,
    min: 0,
    max: 90,
    step: 5,
    unit: '%',
    slider: true,
    section: 'themes',
    group: 'everyTheme',
    platforms: ['win32']
  },

  // `string`, not `enum`, on purpose: `coerce` validates an enum against a fixed list, and a
  // theme id is a filename the user invents. Validation happens where it can be true — the
  // theme loader falls back to no theme when the selected file is gone.
  'appearance.theme': {
    kind: 'string',
    default: 'vanilla',
    // Its own section, drawn by Themes.svelte rather than as a schema row: a theme is a
    // choice among files on disk, each with a description and swatches, not one dropdown.
    section: 'themes',
    drawnBy: 'themes'
  },

  'discord.enabled': {
    kind: 'boolean',
    default: true,
    section: 'discord',
    statusFrom: 'discord'
  },
  'discord.showWhenPaused': {
    kind: 'boolean',
    default: false,
    section: 'discord'
  },

  // Shortcuts (main/shortcuts.ts). The playback and volume keys reach SoundCloud the way the
  // keyboard's media keys do, through the system's media controls (main/playback.ts): nothing is
  // typed into SoundCloud's page. They start with no keys, since the media keys already work. Each
  // has an "Also in other apps" switch, on by default, because reaching SoundCloud from a game or
  // another window is what they are for (#127). Windows and Linux only: there is no macOS build.
  'shortcuts.playPause': {
    kind: 'keys',
    default: '',
    anywhere: 'shortcuts.playPause.anywhere',
    section: 'shortcuts',
    group: 'playback',
    platforms: ['win32', 'linux'],
    statusFrom: 'playback'
  },
  'shortcuts.playPause.anywhere': {
    kind: 'boolean',
    default: true,
    section: 'shortcuts',
    platforms: ['win32', 'linux'],
    drawnBy: 'keys'
  },
  'shortcuts.nextTrack': {
    kind: 'keys',
    default: '',
    anywhere: 'shortcuts.nextTrack.anywhere',
    section: 'shortcuts',
    group: 'playback',
    platforms: ['win32', 'linux']
  },
  'shortcuts.nextTrack.anywhere': {
    kind: 'boolean',
    default: true,
    section: 'shortcuts',
    platforms: ['win32', 'linux'],
    drawnBy: 'keys'
  },
  'shortcuts.previousTrack': {
    kind: 'keys',
    default: '',
    anywhere: 'shortcuts.previousTrack.anywhere',
    section: 'shortcuts',
    group: 'playback',
    platforms: ['win32', 'linux']
  },
  'shortcuts.previousTrack.anywhere': {
    kind: 'boolean',
    default: true,
    section: 'shortcuts',
    platforms: ['win32', 'linux'],
    drawnBy: 'keys'
  },
  // BetterSoundCloud's own volume in the system mixer: SoundCloud's slider is in its page, which
  // nothing may touch.
  'shortcuts.volumeUp': {
    kind: 'keys',
    default: '',
    anywhere: 'shortcuts.volumeUp.anywhere',
    section: 'shortcuts',
    group: 'volume',
    platforms: ['win32', 'linux'],
    statusFrom: 'volume'
  },
  'shortcuts.volumeUp.anywhere': {
    kind: 'boolean',
    default: true,
    section: 'shortcuts',
    platforms: ['win32', 'linux'],
    drawnBy: 'keys'
  },
  'shortcuts.volumeDown': {
    kind: 'keys',
    default: '',
    anywhere: 'shortcuts.volumeDown.anywhere',
    section: 'shortcuts',
    group: 'volume',
    platforms: ['win32', 'linux']
  },
  'shortcuts.volumeDown.anywhere': {
    kind: 'boolean',
    default: true,
    section: 'shortcuts',
    platforms: ['win32', 'linux'],
    drawnBy: 'keys'
  },
  'shortcuts.mute': {
    kind: 'keys',
    default: '',
    anywhere: 'shortcuts.mute.anywhere',
    section: 'shortcuts',
    group: 'volume',
    platforms: ['win32', 'linux']
  },
  'shortcuts.mute.anywhere': {
    kind: 'boolean',
    default: true,
    section: 'shortcuts',
    platforms: ['win32', 'linux'],
    drawnBy: 'keys'
  },
  // The window's own keys, only while it is in front: read in `before-input-event`, before any
  // page sees them (main/shortcuts.ts).
  'shortcuts.reload': {
    kind: 'keys',
    default: 'CommandOrControl+R F5',
    section: 'shortcuts',
    group: 'page'
  },
  // ⌘[ and ⌘] beside Alt+arrows: Safari's and Chrome's back and forward on a Mac.
  'shortcuts.back': {
    kind: 'keys',
    default: 'Alt+Left CommandOrControl+[',
    section: 'shortcuts',
    group: 'page'
  },
  'shortcuts.forward': {
    kind: 'keys',
    default: 'Alt+Right CommandOrControl+]',
    section: 'shortcuts',
    group: 'page'
  },
  'shortcuts.zoomIn': {
    kind: 'keys',
    default: 'CommandOrControl+= CommandOrControl+numadd',
    section: 'shortcuts',
    group: 'page'
  },
  'shortcuts.zoomOut': {
    kind: 'keys',
    default: 'CommandOrControl+- CommandOrControl+numsub',
    section: 'shortcuts',
    group: 'page'
  },
  'shortcuts.zoomReset': {
    kind: 'keys',
    default: 'CommandOrControl+0 CommandOrControl+num0',
    section: 'shortcuts',
    group: 'page'
  },
  // ↓ for the next preset and ↑ for the one before, as in the showcase and the view of its own.
  'shortcuts.backdropNextPreset': {
    kind: 'keys',
    default: 'CommandOrControl+Alt+Down',
    section: 'shortcuts',
    group: 'visualizer'
  },
  'shortcuts.backdropPreviousPreset': {
    kind: 'keys',
    default: 'CommandOrControl+Alt+Up',
    section: 'shortcuts',
    group: 'visualizer'
  },
  'shortcuts.backdropLikePreset': {
    kind: 'keys',
    // Not Ctrl+Alt+L: on Windows AltGr is Ctrl+Alt, so that is how a Polish keyboard types ł, and
    // it locks the screen on several Linux desktops.
    default: 'CommandOrControl+Shift+L',
    section: 'shortcuts',
    group: 'visualizer'
  },
  'shortcuts.focusNext': {
    kind: 'keys',
    default: 'F6',
    section: 'shortcuts',
    group: 'moving'
  },
  'shortcuts.focusPrevious': {
    kind: 'keys',
    default: 'Shift+F6',
    section: 'shortcuts',
    group: 'moving'
  },
  'shortcuts.openSettings': {
    kind: 'keys',
    default: 'CommandOrControl+,',
    section: 'shortcuts',
    group: 'settings'
  },
  'shortcuts.searchSettings': {
    kind: 'keys',
    default: 'CommandOrControl+F',
    section: 'shortcuts',
    group: 'settings'
  },

  // On by default, unlike the filter-list blocker below. This one is a single request to a
  // single known endpoint — it needs no engine, no downloaded list and no network fetch, and
  // it cannot touch sign-in or playback. Blocking it lands on a path SoundCloud's own client
  // already handles: its `parse()` returns `{ is_malformed: true }` when the response has no
  // `promoted` key.
  'advanced.blockAudioAds': {
    kind: 'boolean',
    default: true,
    section: 'advanced',
    group: 'adBlocking'
  },

  // Off by default, deliberately. v0.7.x fetched 14 filter lists at every launch inside a
  // `dom-ready` handler with no `await` and no `catch`, so whether blocking was active varied
  // run to run — which is why the sign-in reports could not be reproduced. v2 ships a
  // prebuilt engine and never filters SoundCloud's own hosts, but the sign-in cluster is
  // still open, so this stays opt-in until it is closed.
  'advanced.adBlocker': {
    kind: 'boolean',
    default: false,
    section: 'advanced',
    group: 'adBlocking',
    // `reload`, unlike the audio-ad setting above. This one governs scripts rather than one
    // endpoint: switching it ON cannot unload trackers the page has already run, and
    // switching it OFF cannot fetch back what was blocked earlier in the document's life —
    // so a page that loaded while blocking was on stays degraded until it is reloaded. That
    // OFF direction is the one users hit, because turning the blocker off is exactly what
    // someone does when a page looks broken.
    applies: 'reload'
  },

  'advanced.hardwareAcceleration': {
    kind: 'boolean',
    default: true,
    section: 'advanced',
    group: 'performance',
    applies: 'restart'
  }
} as const satisfies Record<string, SettingDef>

export type SettingKey = keyof typeof SETTINGS

/*
 * ─────────────────────────────────────────────────────────────────────────────
 * You do not need to read or change anything below to add a setting.
 * Add an entry to SETTINGS above, its words to en.json, and you are done — the type,
 * the settings form and the validation all follow automatically.
 *
 * The two types below are what makes that true. They are the only clever code in
 * this file, and they are worth it: the alternative is hand-writing the `Settings`
 * type as well, which means every new setting is two edits in two places that can
 * drift apart. Avoiding exactly that is why this file exists — v0.7.x defined each
 * setting in four places and they did drift.
 * ─────────────────────────────────────────────────────────────────────────────
 */

/**
 * Maps one schema entry to the type of its value:
 *   { kind: 'boolean' }                      -> boolean
 *   { kind: 'number' }                       -> number
 *   { kind: 'enum', options: ['a', 'b'] }    -> 'a' | 'b'
 *   { kind: 'string' }                       -> string
 *   { kind: 'keys' }                         -> string
 */
type ValueOf<Def> = Def extends { kind: 'boolean' }
  ? boolean
  : Def extends { kind: 'number' }
    ? number
    : Def extends { kind: 'enum'; options: readonly (infer Option)[] }
      ? Option
      : Def extends { kind: 'string' | 'keys' }
        ? string
        : never

/**
 * The settings object, with one correctly-typed property per entry in SETTINGS.
 * `-readonly` strips the `as const` readonly markers so settings stay assignable.
 */
export type Settings = {
  -readonly [K in SettingKey]: ValueOf<(typeof SETTINGS)[K]>
}

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[]

export function defaults(): Settings {
  const out = {} as Record<string, unknown>
  for (const key of SETTING_KEYS) out[key] = SETTINGS[key].default
  return out as Settings
}

/**
 * Coerce an untrusted value to a valid one for `key`, falling back to the default.
 * Used on both sides of IPC — the renderer must not be trusted to have validated,
 * and a hand-edited config file must not be able to poison the app.
 */
export function coerce<K extends SettingKey>(key: K, value: unknown): Settings[K] {
  const def: SettingDef = SETTINGS[key]

  switch (def.kind) {
    case 'boolean':
      return (typeof value === 'boolean' ? value : def.default) as Settings[K]

    case 'number': {
      const n = typeof value === 'number' && Number.isFinite(value) ? value : def.default
      return Math.min(def.max, Math.max(def.min, n)) as Settings[K]
    }

    case 'enum':
      return (
        typeof value === 'string' && def.options.includes(value) ? value : def.default
      ) as Settings[K]

    case 'string':
      return (typeof value === 'string' ? value : def.default) as Settings[K]

    case 'keys': {
      // '' is a choice (no keys); a string with nothing usable in it is not, so it gets the default.
      if (typeof value !== 'string') return def.default as Settings[K]
      const keys = parseKeys(value)
      return (
        keys.length > 0 || value.trim() === '' ? joinKeys(keys) : def.default
      ) as Settings[K]
    }
  }
}

export function coerceAll(input: Partial<Record<string, unknown>>): Settings {
  const out = {} as Record<string, unknown>
  for (const key of SETTING_KEYS) out[key] = coerce(key, input[key])
  return out as Settings
}

/** The version `upgradeValues` brings stored settings up to. */
export const SETTINGS_VERSION = 2

/**
 * Carry stored values forward from an older settings version, one step per version, oldest
 * first. Pure, so every step is tested; the store calls it once, then saves the result with
 * the new version so it never runs twice.
 *
 * 1 -> 2 (2026-10-27): Minimal navigation stopped being a theme and became a switch that works
 * with any theme. Someone who had chosen it as their theme gets no theme plus the switch on,
 * which is exactly the page they had.
 */
export function upgradeValues(
  from: number,
  values: Partial<Record<string, unknown>>
): Partial<Record<string, unknown>> {
  const next = { ...values }
  if (from < 2 && next['appearance.theme'] === 'minimal-nav') {
    next['appearance.theme'] = 'vanilla'
    next['appearance.minimalNavigation'] = true
  }
  return next
}

export function isSettingKey(value: unknown): value is SettingKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(SETTINGS, value)
}
