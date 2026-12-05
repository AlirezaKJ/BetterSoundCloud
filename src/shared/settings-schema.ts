/**
 * The single source of truth for settings.
 *
 * Every setting is defined exactly once, here. The TypeScript type, the settings form,
 * the persisted defaults and the validation all derive from this object. v0.7.x defined
 * each setting in four places — markup in `app/index.html`, a `dbResolve` in
 * `settings.js`, a `dbSetItem` in `updateLS()`, and a `querySelector` + listener in
 * `ui.js` — and they drifted.
 *
 * Adding a setting means adding one entry here and nothing else.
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

/**
 * How each section is written in the UI. Capitalising the key gave "Lastfm", and no
 * amount of CSS fixes a name that has a full stop in the middle of it.
 */
export const SECTION_LABELS: Record<Section, string> = {
  general: 'General',
  appearance: 'Appearance',
  themes: 'Themes',
  discord: 'Discord',
  plugins: 'Plugins',
  shortcuts: 'Shortcuts',
  advanced: 'Advanced',
  about: 'About'
}

/** Rendered under a control whose effect is not immediate. */
export const APPLIES_NOTES = {
  reload: 'Applies to the next page load — reload SoundCloud to see it now.',
  restart: 'Takes effect after restarting BetterSoundCloud.'
} as const

type Base = {
  readonly label: string
  readonly section: Section
  /** Shown under the control in the settings UI. */
  readonly help?: string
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
   * A ticked box over a feature that cannot work right now is a control that silently does
   * nothing — the line is how the panel says so.
   */
  readonly statusFrom?: 'discord' | 'updates' | 'glass' | 'playback' | 'volume'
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
  readonly group?: string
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
      readonly options: readonly string[]
      /** What the panel shows for each option. A dropdown it draws must name every one (pinned). */
      readonly labels?: Readonly<Record<string, string>>
      /** Drawn as a row of picture tiles, one per option, instead of a dropdown (SettingFigure). */
      readonly tiles?: true
    })

export const SETTINGS = {
  // Where each choice goes, and which pages "Where you left off" may reopen: src/shared/start-page.ts.
  // `stream` keeps SoundCloud's old name for its Feed: renaming a stored value would need a
  // settings-version step, for nothing.
  'general.startupUrl': {
    kind: 'enum',
    default: 'discover',
    options: ['discover', 'stream', 'library', 'lastVisited'],
    labels: {
      discover: 'Home',
      stream: 'Feed',
      library: 'Library',
      lastVisited: 'Where you left off'
    },
    label: 'On startup, open',
    section: 'general',
    help: 'The SoundCloud page you see first. Where you left off opens the page you last had open.'
  },
  // Read when the window closes (`keepsRunningWhenClosed` in index.ts), so it applies at once.
  'general.minimizeToTray': {
    kind: 'boolean',
    default: false,
    label: 'Minimize to tray on close',
    section: 'general',
    // macOS always keeps the app running when its window closes, so the switch would do nothing.
    platforms: ['win32', 'linux'],
    help:
      'Closing the window keeps the music playing. Click the tray icon, or open ' +
      'BetterSoundCloud again, to bring it back; Quit in the tray menu ends it.'
  },
  // The key keeps its old name so stored values carry over; it now governs downloading and
  // installing as well as checking (main/updater.ts).
  'general.checkForUpdates': {
    kind: 'boolean',
    default: true,
    label: 'Update automatically',
    section: 'general',
    statusFrom: 'updates',
    help:
      'Downloads new versions from GitHub in the background and installs them when you quit. ' +
      'When it’s off, nothing is checked until you ask.'
  },

  // Pictures rather than a dropdown: a light window, a dark one, and the two together.
  'appearance.colorScheme': {
    kind: 'enum',
    default: 'system',
    options: ['system', 'light', 'dark'],
    labels: { system: 'System', light: 'Light', dark: 'Dark' },
    tiles: true,
    label: 'Light or dark',
    section: 'appearance',
    help:
      'For BetterSoundCloud’s own bar and panels, and for SoundCloud’s page when it follows ' +
      'your computer. System matches your computer’s setting.'
  },
  'appearance.hideMenuBar': {
    kind: 'boolean',
    default: false,
    label: 'Hide the BetterSoundCloud bar',
    section: 'appearance',
    group: 'Window',
    figure: 'hide-bar',
    help:
      'Gives the whole window to SoundCloud and moves the window buttons into its header. ' +
      'The expand button on either bar turns it on and off.'
  },
  // A browser's compact mode (Zen's, the user's reference): main watches the pointer and slides
  // SoundCloud's header in when it touches the top edge (`watchAutoHideHeader` in window.ts).
  'appearance.autoHideHeader': {
    kind: 'boolean',
    default: false,
    label: 'Hide the top bar until you point at it',
    section: 'appearance',
    group: 'Window',
    figure: 'auto-hide',
    help:
      'SoundCloud’s header slides out of sight and comes back when the pointer touches the ' +
      'top of the window. Hides the BetterSoundCloud bar too.'
  },
  'appearance.zoomFactor': {
    kind: 'number',
    default: 100,
    min: 10,
    max: 500,
    step: 5,
    unit: '%',
    label: 'Zoom',
    section: 'appearance',
    group: 'SoundCloud’s page',
    help: 'Makes SoundCloud’s page bigger or smaller, in percent. BetterSoundCloud’s own bar and panels keep their size.'
  },
  'appearance.fullWidthLayout': {
    kind: 'boolean',
    default: true,
    label: 'Stretch the SoundCloud bars',
    section: 'appearance',
    group: 'SoundCloud’s page',
    figure: 'stretch-bars',
    help:
      'Stretches SoundCloud’s top menu and player across the whole window, instead of ' +
      '1240px in the middle. The page itself keeps its own layout.'
  },
  // On by default since the lyrics button works (2026-10-28). Independent of `hideMenuBar`: that
  // setting owns the header overlay because that overlay carries the only way back, which has
  // nothing to do with the player.
  'appearance.playerButtons': {
    kind: 'boolean',
    default: true,
    label: 'Show extra buttons in the player bar',
    section: 'appearance',
    group: 'Player',
    figure: 'player-buttons',
    help:
      'Adds buttons for the lyrics and the full-screen view beside SoundCloud’s play ' +
      'controls, and one for the Visualizer while its plugin is on.'
  },

  // Not a theme: it goes on top of whichever theme is selected, so it can be combined with any
  // of them. It was a theme until 2026-10-27; `upgradeValues` moves old choices onto it.
  'appearance.minimalNavigation': {
    kind: 'boolean',
    default: false,
    label: 'Minimal navigation',
    section: 'themes',
    group: 'With every theme',
    figure: 'minimal-nav',
    help:
      'Shows Home, Feed and Library in SoundCloud’s header as icons and hides the upsells ' +
      'beside them. Works with every theme.'
  },

  // v0.7.x's "Custom Background" (its custombg plugin), done without touching SoundCloud's page:
  // one CSS layer under the page, drawn by `backgroundCss` in content-css.ts. `artwork` is the
  // track that is playing, `picture` one the user chose (stored by main/background.ts).
  'appearance.background': {
    kind: 'enum',
    default: 'none',
    options: ['none', 'artwork', 'picture'],
    label: 'Background',
    section: 'themes',
    drawnBy: 'background',
    help:
      'A picture behind SoundCloud’s page, blurred and faded into the page’s colour. The ' +
      'header, the player and your theme’s own panels stay as they are.'
  },
  'appearance.backgroundBlur': {
    kind: 'number',
    default: 24,
    min: 0,
    max: 40,
    step: 1,
    label: 'Blur',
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
    label: 'Strength',
    section: 'themes',
    drawnBy: 'background',
    help: 'How much of the picture shows: a faint tint at 5%, full colour at 100%.'
  },

  // A live blur of what is behind the window, under every view (native/window-glass, CLAUDE.md
  // §17 "Glass"). Windows only: elsewhere the native layer does not exist.
  'appearance.glass': {
    kind: 'boolean',
    default: false,
    label: 'Glass',
    section: 'themes',
    group: 'With every theme',
    platforms: ['win32'],
    statusFrom: 'glass',
    help:
      'A live blur of whatever is behind the window, under SoundCloud and its bars, which ' +
      'show in their dark colours. Takes the place of the Background; needs Windows 11 and ' +
      'hardware acceleration.'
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
    label: 'Glass tint',
    section: 'themes',
    group: 'With every theme',
    platforms: ['win32'],
    help: 'How dark the glass is: clear at 0%, nearly solid at 90%. Raise it over a bright desktop.'
  },

  // `string`, not `enum`, on purpose: `coerce` validates an enum against a fixed list, and a
  // theme id is a filename the user invents. Validation happens where it can be true — the
  // theme loader falls back to no theme when the selected file is gone.
  'appearance.theme': {
    kind: 'string',
    default: 'vanilla',
    label: 'Theme',
    // Its own section, drawn by Themes.svelte rather than as a schema row: a theme is a
    // choice among files on disk, each with a description and swatches, not one dropdown.
    section: 'themes',
    drawnBy: 'themes',
    help: 'Restyles SoundCloud’s page. Add your own by putting a .css file in the themes folder.'
  },

  'discord.enabled': {
    kind: 'boolean',
    default: true,
    label: 'Discord Rich Presence',
    section: 'discord',
    statusFrom: 'discord',
    help:
      'Shows the track you’re playing on your Discord profile. Needs the Discord app ' +
      'running on this computer.'
  },
  'discord.showWhenPaused': {
    kind: 'boolean',
    default: false,
    label: 'Keep showing presence while paused',
    section: 'discord',
    help: 'Leaves the track on your Discord profile while it’s paused. When it’s off, it clears as soon as you pause.'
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
    label: 'Play or pause',
    section: 'shortcuts',
    group: 'Playback',
    platforms: ['win32', 'linux'],
    statusFrom: 'playback',
    help: 'Plays or pauses what SoundCloud is playing.'
  },
  'shortcuts.playPause.anywhere': {
    kind: 'boolean',
    default: true,
    label: 'Play or pause from other apps',
    section: 'shortcuts',
    platforms: ['win32', 'linux'],
    drawnBy: 'keys'
  },
  'shortcuts.nextTrack': {
    kind: 'keys',
    default: '',
    anywhere: 'shortcuts.nextTrack.anywhere',
    label: 'Next track',
    section: 'shortcuts',
    group: 'Playback',
    platforms: ['win32', 'linux'],
    help: 'Skips to the next track, as SoundCloud’s own button does.'
  },
  'shortcuts.nextTrack.anywhere': {
    kind: 'boolean',
    default: true,
    label: 'Next track from other apps',
    section: 'shortcuts',
    platforms: ['win32', 'linux'],
    drawnBy: 'keys'
  },
  'shortcuts.previousTrack': {
    kind: 'keys',
    default: '',
    anywhere: 'shortcuts.previousTrack.anywhere',
    label: 'Previous track',
    section: 'shortcuts',
    group: 'Playback',
    platforms: ['win32', 'linux'],
    help: 'Goes back a track, as SoundCloud’s own button does.'
  },
  'shortcuts.previousTrack.anywhere': {
    kind: 'boolean',
    default: true,
    label: 'Previous track from other apps',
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
    label: 'Volume up',
    section: 'shortcuts',
    group: 'Volume',
    platforms: ['win32', 'linux'],
    statusFrom: 'volume',
    help: 'Turns BetterSoundCloud up by 5% in your system’s volume mixer.'
  },
  'shortcuts.volumeUp.anywhere': {
    kind: 'boolean',
    default: true,
    label: 'Volume up from other apps',
    section: 'shortcuts',
    platforms: ['win32', 'linux'],
    drawnBy: 'keys'
  },
  'shortcuts.volumeDown': {
    kind: 'keys',
    default: '',
    anywhere: 'shortcuts.volumeDown.anywhere',
    label: 'Volume down',
    section: 'shortcuts',
    group: 'Volume',
    platforms: ['win32', 'linux'],
    help: 'Turns BetterSoundCloud down by 5% in your system’s volume mixer.'
  },
  'shortcuts.volumeDown.anywhere': {
    kind: 'boolean',
    default: true,
    label: 'Volume down from other apps',
    section: 'shortcuts',
    platforms: ['win32', 'linux'],
    drawnBy: 'keys'
  },
  'shortcuts.mute': {
    kind: 'keys',
    default: '',
    anywhere: 'shortcuts.mute.anywhere',
    label: 'Mute',
    section: 'shortcuts',
    group: 'Volume',
    platforms: ['win32', 'linux'],
    help: 'Mutes BetterSoundCloud, or unmutes it. Other apps keep their sound.'
  },
  'shortcuts.mute.anywhere': {
    kind: 'boolean',
    default: true,
    label: 'Mute from other apps',
    section: 'shortcuts',
    platforms: ['win32', 'linux'],
    drawnBy: 'keys'
  },
  // The window's own keys, only while it is in front: read in `before-input-event`, before any
  // page sees them (main/shortcuts.ts).
  'shortcuts.reload': {
    kind: 'keys',
    default: 'CommandOrControl+R F5',
    label: 'Reload SoundCloud',
    section: 'shortcuts',
    group: 'SoundCloud’s page',
    help: 'Loads SoundCloud’s page again.'
  },
  // ⌘[ and ⌘] beside Alt+arrows: Safari's and Chrome's back and forward on a Mac.
  'shortcuts.back': {
    kind: 'keys',
    default: 'Alt+Left CommandOrControl+[',
    label: 'Back',
    section: 'shortcuts',
    group: 'SoundCloud’s page',
    help: 'Goes back a page, like the arrow in the top bar.'
  },
  'shortcuts.forward': {
    kind: 'keys',
    default: 'Alt+Right CommandOrControl+]',
    label: 'Forward',
    section: 'shortcuts',
    group: 'SoundCloud’s page',
    help: 'Goes forward a page again.'
  },
  'shortcuts.zoomIn': {
    kind: 'keys',
    default: 'CommandOrControl+= CommandOrControl+numadd',
    label: 'Zoom in',
    section: 'shortcuts',
    group: 'SoundCloud’s page',
    help: 'Makes SoundCloud’s page bigger, one step at a time, as in a browser. It changes Zoom in Appearance.'
  },
  'shortcuts.zoomOut': {
    kind: 'keys',
    default: 'CommandOrControl+- CommandOrControl+numsub',
    label: 'Zoom out',
    section: 'shortcuts',
    group: 'SoundCloud’s page',
    help: 'Makes SoundCloud’s page smaller.'
  },
  'shortcuts.zoomReset': {
    kind: 'keys',
    default: 'CommandOrControl+0 CommandOrControl+num0',
    label: 'Actual size',
    section: 'shortcuts',
    group: 'SoundCloud’s page',
    help: 'Puts SoundCloud’s page back to 100%.'
  },
  // ↓ for the next preset and ↑ for the one before, as in the showcase and the view of its own.
  'shortcuts.backdropNextPreset': {
    kind: 'keys',
    default: 'CommandOrControl+Alt+Down',
    label: 'Next preset behind the page',
    section: 'shortcuts',
    group: 'Visualizer',
    help: 'Moves MilkDrop behind the page on to another preset, and shows its name.'
  },
  'shortcuts.backdropPreviousPreset': {
    kind: 'keys',
    default: 'CommandOrControl+Alt+Up',
    label: 'Previous preset behind the page',
    section: 'shortcuts',
    group: 'Visualizer',
    help: 'Goes back to the preset before.'
  },
  'shortcuts.backdropLikePreset': {
    kind: 'keys',
    // Not Ctrl+Alt+L: on Windows AltGr is Ctrl+Alt, so that is how a Polish keyboard types ł, and
    // it locks the screen on several Linux desktops.
    default: 'CommandOrControl+Shift+L',
    label: 'Like the preset behind the page',
    section: 'shortcuts',
    group: 'Visualizer',
    help: 'Likes the preset showing, or unlikes it. "Liked only" in the Visualizer plays just those.'
  },
  'shortcuts.focusNext': {
    kind: 'keys',
    default: 'F6',
    label: 'Next part of the window',
    section: 'shortcuts',
    group: 'Moving around',
    help: 'Moves the keyboard from the top bar to SoundCloud’s page, then the lyrics pane and the player buttons when they’re open.'
  },
  'shortcuts.focusPrevious': {
    kind: 'keys',
    default: 'Shift+F6',
    label: 'Previous part of the window',
    section: 'shortcuts',
    group: 'Moving around',
    help: 'The same parts of the window, the other way round.'
  },
  'shortcuts.openSettings': {
    kind: 'keys',
    default: 'CommandOrControl+,',
    label: 'Open or close Settings',
    section: 'shortcuts',
    group: 'Settings',
    help: 'From anywhere in the window, as in most apps.'
  },
  'shortcuts.searchSettings': {
    kind: 'keys',
    default: 'CommandOrControl+F',
    label: 'Search settings',
    section: 'shortcuts',
    group: 'Settings',
    help: 'Finds a setting by its name or what it does. Works while Settings is open.'
  },

  // On by default, unlike the filter-list blocker below. This one is a single request to a
  // single known endpoint — it needs no engine, no downloaded list and no network fetch, and
  // it cannot touch sign-in or playback. Blocking it lands on a path SoundCloud's own client
  // already handles: its `parse()` returns `{ is_malformed: true }` when the response has no
  // `promoted` key.
  'advanced.blockAudioAds': {
    kind: 'boolean',
    default: true,
    label: 'Skip the audio ads between tracks',
    section: 'advanced',
    group: 'Ad blocking',
    help:
      'Stops the audio ads between tracks from loading; one already playing finishes. ' +
      'Works without the blocker below.'
  },

  // Off by default, deliberately. v0.7.x fetched 14 filter lists at every launch inside a
  // `dom-ready` handler with no `await` and no `catch`, so whether blocking was active varied
  // run to run — which is why the sign-in reports could not be reproduced. v2 ships a
  // prebuilt engine and never filters SoundCloud's own hosts, but the sign-in cluster is
  // still open, so this stays opt-in until it is closed.
  'advanced.adBlocker': {
    kind: 'boolean',
    default: false,
    label: 'Block other ads and trackers',
    section: 'advanced',
    group: 'Ad blocking',
    // `reload`, unlike the audio-ad setting above. This one governs scripts rather than one
    // endpoint: switching it ON cannot unload trackers the page has already run, and
    // switching it OFF cannot fetch back what was blocked earlier in the document's life —
    // so a page that loaded while blocking was on stays degraded until it is reloaded. That
    // OFF direction is the one users hit, because turning the blocker off is exactly what
    // someone does when a page looks broken.
    applies: 'reload',
    help:
      'Blocks display ads and tracking scripts. Sign-in, SoundCloud’s bot check and ' +
      'playback are never blocked.'
  },

  'advanced.hardwareAcceleration': {
    kind: 'boolean',
    default: true,
    label: 'Hardware acceleration',
    section: 'advanced',
    group: 'Performance',
    applies: 'restart',
    help:
      'Lets the graphics card draw the window; Glass and MilkDrop need it. Turn it off only ' +
      'if the window flickers or stays blank.'
  }
} as const satisfies Record<string, SettingDef>

export type SettingKey = keyof typeof SETTINGS

/*
 * ─────────────────────────────────────────────────────────────────────────────
 * You do not need to read or change anything below to add a setting.
 * Add an entry to SETTINGS above and you are done — the type, the settings form
 * and the validation all follow automatically.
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
