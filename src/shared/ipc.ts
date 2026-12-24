import type {
  ShowcaseControls,
  ShowcasePlayback,
  ShowcaseVolume,
  ShowcaseVolumeLevel
} from './showcase'
import type { Settings, SettingKey } from './settings-schema'
import type { Language } from './language'
import type { LanguageList } from './language-file'
import type { ThemeSummary } from './themes'
import type { PageTheme } from './page-theme'
import type { ContextMenuAction, ContextMenuRequest, GoToUrlResult } from './context-menu'
import type { NowPlaying } from './now-playing'
import type { PageStatus, PageStatusAction } from './page-status'
import type { PresenceStatus } from './presence'
import type { PluginView } from './plugins'
import type { LyricsState } from './lyrics'
import type { UpdateAction, UpdateStatus } from './updates'
import type { AudioConfig, AudioReport } from './audio'
import type { VisualFrame, VisualizerConfig, VisualLook, VisualViewState } from './visualizer'
import type { DownloadButtonState } from './downloads'
import type { GlassStatus } from './glass'
import type { ShortcutStatus } from './shortcuts'

/** Every IPC channel name, in one place. Strings are never written inline. */
export const CH = {
  // chrome (header) -> main
  windowMinimize: 'window:minimize',
  windowMaximizeToggle: 'window:maximize-toggle',
  windowClose: 'window:close',
  navBack: 'nav:back',
  navForward: 'nav:forward',
  navReload: 'nav:reload',
  navStop: 'nav:stop',
  settingsToggle: 'settings:toggle',
  menuBarToggle: 'window:menu-bar-toggle',
  settingsClose: 'settings:close',

  // main -> chrome
  navStateChanged: 'nav:state-changed',
  windowStateChanged: 'window:state-changed',

  // settings renderer <-> main
  settingsGetAll: 'settings:get-all',
  // The language our views draw in, asked for once by each as it opens (`sendSync`, the only one:
  // a view must have it before it draws). Then the languages there are, and their folder.
  languageGet: 'language:get',
  languagesList: 'languages:list',
  languagesOpenFolder: 'languages:open-folder',
  themesList: 'themes:list',
  // The Themes section: the list changes when a file in the themes folder does.
  themesChanged: 'themes:changed',
  // The Themes section's pictures (main/theme-pictures.ts), and again when one is taken.
  themePicturesGet: 'themes:pictures-get',
  themePicturesChanged: 'themes:pictures-changed',
  themeCopy: 'themes:copy',
  themesOpenFolder: 'themes:open-folder',
  themeOpenFile: 'themes:open-file',
  // The Background setting's own picture: its preview, and choosing one (main shows the dialog).
  backgroundPicture: 'background:picture',
  backgroundChoosePicture: 'background:choose-picture',

  // content preload -> main, then main -> our overlays. SoundCloud's own light/dark choice.
  pageTheme: 'page:theme',
  pageThemeChanged: 'page:theme-changed',
  settingsSet: 'settings:set',
  settingsChanged: 'settings:changed',

  // main -> the right-click menu overlay, then the overlay -> main
  contextMenuShow: 'context-menu:show',
  contextMenuAction: 'context-menu:action',
  contextMenuGoToUrl: 'context-menu:go-to-url',
  contextMenuClose: 'context-menu:close',

  // content preload -> main. A raw reading of SoundCloud's player bar; see src/shared/now-playing.ts.
  trackUpdate: 'content:track-update',
  // content preload -> main: send me the stylesheet for SoundCloud's `/n/` iframe (shared/frames.ts).
  // main -> content preload: that stylesheet (`buildFrameCss`), again on every change.
  frameReady: 'content:frame-ready',
  frameCss: 'content:frame-css',

  // main -> every view of ours on each change, and a one-off read when a view opens.
  nowPlayingChanged: 'now-playing:changed',
  nowPlayingGet: 'now-playing:get',

  // main -> any of our views. F6 moved keyboard focus into it (main/focus-cycle.ts); the preload
  // puts it on a control with its ring drawn. Not on `window.bsc`: no view has anything to add.
  focusArrived: 'view:focus-arrived',

  // main -> the page-status view (src/renderer/status), then its buttons -> main.
  pageStatusChanged: 'page-status:changed',
  pageStatusAction: 'page-status:action',

  // settings renderer -> main. Whether this launch is in safe mode (`--safe-mode`).
  safeModeGet: 'app:safe-mode-get',
  // settings renderer -> main. Whether this launch went on without Widevine.
  widevineSkippedGet: 'app:widevine-skipped-get',
  // settings renderer -> main. Whether there is glass under the window, and why not.
  glassStatusGet: 'app:glass-status-get',
  // settings renderer <-> main. Settings → Shortcuts: what the playback and volume keys can do here
  // and which keys another app holds; and the recorder saying it is listening for a new key.
  shortcutStatusGet: 'shortcuts:status-get',
  shortcutStatusChanged: 'shortcuts:status-changed',
  shortcutRecording: 'shortcuts:recording',
  // settings renderer -> main. The settings that apply on restart, as this launch read them;
  // and the "Restart now" button beside one that has changed since.
  settingsAtLaunch: 'settings:at-launch',
  appRestart: 'app:restart',

  // settings renderer -> main. The two buttons under Advanced: settings back to their defaults,
  // and SoundCloud's cookies, storage and cache cleared (which signs the user out).
  settingsReset: 'settings:reset',
  siteDataClear: 'app:site-data-clear',
  browserSessionImport: 'app:browser-session-import',

  // The first-run welcome (renderer/onboarding): its last step closes it, saying whether
  // SoundCloud's sign-in comes next; Settings → About opens it again.
  onboardingFinish: 'onboarding:finish',
  onboardingOpen: 'onboarding:open',

  // settings renderer <-> main. The updater: its status, and the one button that status offers.
  updateStatusGet: 'updates:status-get',
  updateStatusChanged: 'updates:status-changed',
  updateAction: 'updates:action',

  // settings renderer <-> main. Whether Discord presence is working, and "Try now".
  presenceStatusGet: 'presence:status-get',
  presenceStatusChanged: 'presence:status-changed',
  presenceRetry: 'presence:retry',

  // settings renderer <-> main. The Plugins section: list, switch on and off, settings, buttons.
  pluginsList: 'plugins:list',
  pluginsChanged: 'plugins:changed',
  pluginSetEnabled: 'plugins:set-enabled',
  pluginSetSetting: 'plugins:set-setting',
  pluginAction: 'plugins:action',
  pluginsOpenFolder: 'plugins:open-folder',

  // The lyrics pane. Toggled from the player-bar button (and the right-click menu, in main);
  // main pushes what to show, the pane closes itself, retries and nudges the timing.
  lyricsToggle: 'lyrics:toggle',
  lyricsClose: 'lyrics:close',
  lyricsGet: 'lyrics:get',
  lyricsChanged: 'lyrics:changed',
  lyricsRetry: 'lyrics:retry',
  lyricsNudge: 'lyrics:nudge',
  // main -> the player-bar buttons: whether the pane is open, so the button can say so.
  lyricsShown: 'lyrics:shown',

  // The full-screen showcase. Opened from the player-bar button (and the right-click menu, in
  // main); only the showcase itself closes it. It reads lyrics through `lyricsGet`/`lyricsChanged`.
  showcaseOpen: 'showcase:open',
  showcaseClose: 'showcase:close',
  // The showcase's own controls: playback through main/playback.ts, BetterSoundCloud's volume,
  // and whether either can work on this computer.
  showcasePlayback: 'showcase:playback',
  showcaseVolume: 'showcase:volume',
  showcaseControlsGet: 'showcase:controls-get',

  // The audio engine's hidden view (src/main/audio.ts): main tells it what to capture and how to
  // shape it; it says whether that is working. Only that view, both ways.
  audioConfigure: 'audio:configure',
  audioReport: 'audio:report',

  // The Visualizer (§22). The engine's view sends what it plays, about 60 times a second while a
  // visualizer is on screen; main checks each frame and passes it to the view drawing it, which
  // reads the plugin's choice of look through `visualizerGet`/`visualizerChanged`.
  visualFrame: 'visualizer:frame',
  visualFrameChanged: 'visualizer:frame-changed',
  visualizerGet: 'visualizer:get',
  visualizerChanged: 'visualizer:changed',
  // The Visualizer's view of its own: toggled from the player-bar button (and the right-click
  // menu, in main); only the view itself closes it, and says which look it draws (MilkDrop needs
  // the channels). main -> the player-bar buttons: whether it can be opened and whether it is open.
  visualViewToggle: 'visualizer:view-toggle',
  visualViewClose: 'visualizer:view-close',
  visualViewLook: 'visualizer:view-look',
  visualViewState: 'visualizer:view-state',
  // The player bar's Download button: the player-bar view -> main, a press; main -> that view,
  // whether a plugin offers it and whether a press is being answered.
  downloadPress: 'downloads:press',
  downloadButtonState: 'downloads:button-state',
  // main -> the Visualizer behind the page: move MilkDrop on (+1) or back (-1) a preset, from its
  // shortcuts or the right-click menu.
  visualBackdropStep: 'visualizer:backdrop-step',
  // The Visualizer behind the page -> main: the preset it shows now, each time it changes, so the
  // menu and the like shortcut know what to like.
  visualBackdropPreset: 'visualizer:backdrop-preset',
  // The liked MilkDrop presets: read once and pushed on every change, to every view that draws it.
  milkdropLikesGet: 'visualizer:likes-get',
  milkdropLikesChanged: 'visualizer:likes-changed'
} as const

/** What a change to a plugin answers: every row as it now is, and why it failed if it did. */
export type PluginsResult = { plugins: PluginView[]; error: string }

export type NavState = {
  canGoBack: boolean
  canGoForward: boolean
  /**
   * SoundCloud's page itself is loading: a full load (startup, Reload, Back to another document),
   * not a move inside the page, and not a frame within it such as the sign-in box.
   */
  loading: boolean
}

export type WindowState = {
  maximized: boolean
  focused: boolean
}

/** Shape exposed on `window.bsc` in our own chrome renderers. Never in SoundCloud's page. */
/** What "Import browser sign-in" did (`importBrowserSession`). */
export type BrowserSessionImport = { imported: number; ignored: number; error: string }

export type ChromeApi = {
  readonly platform: string

  /** The app's language and its texts, for `t` (renderer/lib/start-view.ts sets it). */
  readonly language: Language
  /** The languages there are files for, for Settings → General. Reads the files again. */
  listLanguages(): Promise<LanguageList>
  openLanguagesFolder(): void
  minimize(): void
  maximizeToggle(): void
  close(): void
  back(): void
  forward(): void
  /** Reload SoundCloud's page: the bar's button, and Settings' "Reload SoundCloud". */
  reload(): void
  /** Stop SoundCloud's page loading: the reload button, while `NavState.loading` is true. */
  stop(): void
  toggleSettings(): void
  /** Swap between the 32px strip and the controls drawn inside SoundCloud’s header. */
  toggleMenuBar(): void
  closeSettings(): void
  onNavState(cb: (state: NavState) => void): () => void
  onWindowState(cb: (state: WindowState) => void): () => void

  getSettings(): Promise<Settings>
  setSetting(key: SettingKey, value: unknown): Promise<Settings>
  onSettingsChanged(cb: (settings: Settings) => void): () => void

  /** Themes found on disk, built-in first, read fresh each time. */
  listThemes(): Promise<ThemeSummary[]>
  /**
   * The themes again, whenever a file in the user's themes folder changes — a save, a new theme,
   * a deleted one. The selected theme re-applies itself at the same moment.
   */
  onThemesChanged(cb: (themes: ThemeSummary[]) => void): () => void
  /**
   * A picture of SoundCloud's page wearing each theme, as `data:` URIs by theme id: the user's
   * own once that theme has been on, else the one shipped for a built-in, else none.
   */
  getThemePictures(): Promise<Record<string, string>>
  /** The pictures again, each time a new one is taken (a theme on screen for the first time). */
  onThemePicturesChanged(cb: (pictures: Record<string, string>) => void): () => void
  /** Copy a built-in theme into the themes folder to edit it. Answers why, if it could not. */
  copyTheme(id: string): Promise<{ error: string }>
  openThemesFolder(): void
  /** Open one of the user's own theme files in their editor. Built-in themes cannot be opened. */
  openThemeFile(id: string): void

  /** A small preview of the chosen background picture, as a `data:` URI, or null if none. */
  getBackgroundPicture(): Promise<string | null>
  /**
   * Show the system's open dialog and make the picture chosen the background: the Background
   * setting switches to it, and every view hears the new settings as usual. Answers the new
   * preview (null when the dialog was cancelled) and why it failed, or '' when it did not. Takes
   * no path: main does all the file handling.
   */
  chooseBackgroundPicture(): Promise<{ thumbnail: string | null; error: string }>

  /**
   * SoundCloud's own light/dark setting, so an overlay drawn on top of their page can match
   * it. Fires on load and whenever the user changes it in SoundCloud's settings.
   */
  onPageTheme(cb: (theme: PageTheme) => void): () => void

  /**
   * The right-click menu, which lives in its own overlay view. Main sends a request for
   * every right-click on SoundCloud's page; the overlay answers with a verb, or with nothing.
   */
  onContextMenu(cb: (request: ContextMenuRequest) => void): () => void
  /** `text` only travels with `replace-misspelling` — the word to put in. */
  contextMenuAction(action: ContextMenuAction, text?: string): void
  /** The "Go to URL" prompt. Main navigates on success and says what it did with the text. */
  goToUrl(text: string): Promise<GoToUrlResult>
  /** Dismissed without choosing anything. */
  closeContextMenu(): void

  /**
   * What is playing in SoundCloud, or null when nothing is loaded in its player. Read this
   * once when a view opens, then follow `onNowPlaying` — subscribe first, so no change can
   * slip between the two.
   */
  getNowPlaying(): Promise<NowPlaying | null>
  /**
   * Every change: a new track, play or pause, a like, a seek — and the clock, which means
   * once a second while a track plays.
   */
  onNowPlaying(cb: (nowPlaying: NowPlaying | null) => void): () => void

  /**
   * What the page-status view should say while SoundCloud's page cannot be shown: starting
   * up, a failed load, a crash, a hang. Sent when that view loads and on every change, which
   * is rare — a handful of times per failure.
   */
  onPageStatus(cb: (status: PageStatus) => void): () => void
  /** One of that view's buttons. Main checks it against the current status before acting. */
  pageStatusAction(action: PageStatusAction): void

  /**
   * Whether the app was started with `--safe-mode`: hardware acceleration, ad blocking and the
   * theme are off for this launch whatever the settings say, and the settings panel must say so.
   * Fixed for the life of the app, so read once.
   */
  getSafeMode(): Promise<boolean>

  /**
   * Whether Glass is under the window right now, and if not, why not (`GlassStatus`), for the
   * line under the setting. It changes only when settings do, so the line asks again on each
   * settings change rather than being pushed.
   */
  getGlassStatus(): Promise<GlassStatus>

  /**
   * Settings → Shortcuts: whether the playback and volume keys can reach SoundCloud on this
   * computer, and which of the user's keys another app already holds (so they work only while our
   * window is in front). Read once, then follow `onShortcutStatus`; it changes when the keys do.
   */
  getShortcutStatus(): Promise<ShortcutStatus>
  onShortcutStatus(cb: (status: ShortcutStatus) => void): () => void
  /**
   * The key recorder is listening for a new key (true), or has stopped (false). While it listens,
   * main answers no shortcut, in the window or from other apps, so the recorder hears every key.
   * The settings view only.
   */
  recordingShortcut(on: boolean): void

  /**
   * Whether the user pressed "Continue without Widevine" on "Couldn’t set up playback" this
   * launch: protected tracks grey out and skip until the app restarts, and the settings panel
   * must say so. It can only change while the status view covers the page, so read once.
   */
  getWidevineSkipped(): Promise<boolean>

  /**
   * The settings that only apply on restart (`applies: 'restart'`), with the values this launch
   * read, so the panel offers "Restart now" beside one that has changed since. Fixed for the life
   * of the app, so read once.
   */
  getSettingsAtLaunch(): Promise<Partial<Settings>>
  /** Quit and start again, for a setting that applies on restart. The settings view only. */
  restartApp(): void

  /**
   * Put every schema setting back to its default, after the user confirmed it in the panel.
   * Plugins, their settings and secrets, and the sign-in are not touched. The new values arrive
   * through `onSettingsChanged`; this answers whether it happened. The settings view only.
   */
  resetSettings(): Promise<boolean>

  /**
   * Clear SoundCloud's cookies, site storage and HTTP cache, which signs the user out, then open
   * SoundCloud again. Answers whether the clearing worked. The settings view only.
   */
  clearSiteData(): Promise<boolean>
  /**
   * Main shows a file dialog for a browser's cookie export, takes only SoundCloud's sign-in from
   * it, and reloads SoundCloud. `imported` sign-in cookies were set, `ignored` others in the file
   * were left alone; `error` is a sentence for the row, '' when it worked or was cancelled. Null
   * when main refused the sender. The settings view only.
   */
  importBrowserSession(): Promise<BrowserSessionImport | null>

  /**
   * The welcome is done: close it, and open SoundCloud's own sign-in page next when `signIn` is
   * true (a page load, as typing its address would be; nothing is clicked on SoundCloud's page).
   * The onboarding view only.
   */
  finishOnboarding(signIn: boolean): void
  /** Show the first-run welcome again, from Settings → About. The settings view only. */
  openOnboarding(): void

  /**
   * What the updater is doing: idle, checking, up to date, a version available, downloading (with
   * a percentage), ready to install, or failed and why — plus the running version, the setting and
   * how this copy was installed. Read once, then follow `onUpdateStatus`; it changes on each step,
   * and about once a second while downloading.
   */
  getUpdateStatus(): Promise<UpdateStatus>
  onUpdateStatus(cb: (status: UpdateStatus) => void): () => void
  /** Check now, download, restart to install, or open the release page. */
  updateAction(action: UpdateAction): void

  /**
   * Whether Discord presence is working — off, looking for Discord, connected (and what the card
   * shows), or unavailable and why. Read once, then follow `onPresenceStatus`; it changes on
   * connecting, on losing Discord and when the card does, at most every few seconds.
   */
  getPresenceStatus(): Promise<PresenceStatus>
  onPresenceStatus(cb: (status: PresenceStatus) => void): () => void
  /** Look for Discord now instead of at the next scheduled attempt. */
  retryPresence(): void

  /**
   * Every plugin, built in and the user's own, as the Plugins section shows them. Looks at the
   * plugins folder again, so a plugin dropped in appears without a restart. Follow
   * `onPluginsChanged` for changes a plugin makes itself: its status line, its buttons.
   */
  listPlugins(): Promise<PluginView[]>
  onPluginsChanged(cb: (plugins: PluginView[]) => void): () => void
  /** On approves the permissions the plugin asks for right now; the panel asks the user first. */
  setPluginEnabled(id: string, enabled: boolean): Promise<PluginsResult>
  /** A secret setting is stored encrypted; '' removes it. */
  setPluginSetting(id: string, key: string, value: boolean | string): Promise<PluginsResult>
  /** One of the buttons a plugin put on its row. */
  pluginAction(id: string, actionId: string): void
  openPluginsFolder(): void

  /** Open the lyrics pane, or close it if it is open. From the player-bar button. */
  toggleLyrics(): void
  /** The pane closing itself: its close button, or Escape. */
  closeLyrics(): void
  /**
   * What the lyrics pane (or the showcase) should show. Read once on opening, then follow `onLyrics`, which
   * fires when the track changes, a lookup finishes, or the timing is nudged — never per tick.
   */
  getLyrics(): Promise<LyricsState>
  onLyrics(cb: (state: LyricsState) => void): () => void
  /** Look the current track up again, after LRCLIB could not be reached. */
  retryLyrics(): void
  /** Move the current track's timed lyrics by ±0.5 seconds; positive is later. */
  nudgeLyrics(seconds: number): void
  /** Whether the lyrics pane is open: on the player-bar buttons' load and on every change. */
  onLyricsShown(cb: (shown: boolean) => void): () => void

  /**
   * The Visualizer behind the page only: step MilkDrop's preset, +1 or -1, when its shortcut is
   * pressed or the right-click menu asks.
   */
  onVisualBackdropStep(cb: (by: number) => void): () => void
  /** The Visualizer behind the page only: the preset it shows now, each time it changes. */
  reportBackdropPreset(name: string): void
  /**
   * The MilkDrop presets the listener liked, by name, for "Liked only": read once, then pushed on
   * every change. The showcase, the view of its own and the backdrop only.
   */
  getMilkdropLikes(): Promise<string[]>
  onMilkdropLikes(cb: (likes: string[]) => void): () => void

  /** Take the window full screen with the showcase. From the player-bar button. */
  openShowcase(): void
  /** The showcase closing itself: its close button, or Escape. Leaves full screen too. */
  closeShowcase(): void
  /** The showcase only: play or pause, next or previous track, as the media keys do. */
  showcasePlayback(action: ShowcasePlayback): void
  /** The showcase only: BetterSoundCloud's own volume, up, down or mute; where it landed. */
  showcaseVolume(action: ShowcaseVolume): Promise<ShowcaseVolumeLevel>
  /** The showcase only: whether its playback and volume buttons can work here. */
  getShowcaseControls(): Promise<ShowcaseControls>

  /**
   * The audio engine's view only: what to capture and the filters to apply, when it loads and on
   * every change a plugin makes.
   */
  onAudioConfig(cb: (config: AudioConfig) => void): () => void
  /** The audio engine's view only: whether its capture is working. Checked by main. */
  reportAudio(report: AudioReport): void

  /**
   * The audio engine's view only: one frame of what it plays (`VisualFrame`), about 60 times a
   * second while a visualizer is on screen. Checked by main (`readVisualFrame`).
   */
  reportVisualFrame(frame: VisualFrame): void
  /** The views that draw a visualizer: each frame, about 60 times a second while one shows. */
  onVisualFrame(cb: (frame: VisualFrame) => void): () => void
  /** The views that draw a visualizer: which look the plugin chose for each place. */
  getVisualizer(): Promise<VisualizerConfig>
  /** …and every change to it: the plugin turned on or off, or its look changed. */
  onVisualizer(cb: (config: VisualizerConfig) => void): () => void
  /** Open the Visualizer's view of its own, or close it if it is open. From the player bar. */
  toggleVisualView(): void
  /** The view of its own closing itself: its close button, or Escape. */
  closeVisualView(): void
  /**
   * The view of its own only: the look it draws now, on opening and whenever its switch or the
   * arrow keys change it, so the engine sends MilkDrop the sound's channels exactly while it shows.
   */
  reportVisualViewLook(look: VisualLook): void
  /**
   * The player-bar buttons only: whether the view of its own can be opened (the Visualizer plugin
   * chose a look for it) and whether it is open. On their load and on every change.
   */
  onVisualViewState(cb: (state: VisualViewState) => void): () => void
  /** The player bar's Download button: the plugin offering it saves what is playing. */
  downloadPlaying(): void
  /** Whether a plugin offers the Download button, and whether it is busy. The player bar only. */
  onDownloadButton(cb: (state: DownloadButtonState) => void): () => void
}
