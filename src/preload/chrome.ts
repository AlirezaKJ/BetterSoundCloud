import { contextBridge, ipcRenderer } from 'electron'
import { CH } from '@shared/ipc'
import type {
  ShowcaseControls,
  ShowcasePlayback,
  ShowcaseVolume,
  ShowcaseVolumeLevel
} from '@shared/showcase'
import type {
  BrowserSessionImport,
  ChromeApi,
  NavState,
  PluginsResult,
  WindowState
} from '@shared/ipc'
import type { SettingKey, Settings } from '@shared/settings-schema'
import type { Language } from '@shared/language'
import type { LanguageList } from '@shared/language-file'
import type { ThemeSummary } from '@shared/themes'
import type { PageTheme } from '@shared/page-theme'
import type { GlassStatus } from '@shared/glass'
import type { ShortcutStatus } from '@shared/shortcuts'
import type { ContextMenuAction, ContextMenuRequest, GoToUrlResult } from '@shared/context-menu'
import type { NowPlaying } from '@shared/now-playing'
import type { PageStatus, PageStatusAction } from '@shared/page-status'
import type { PresenceStatus } from '@shared/presence'
import type { PluginView } from '@shared/plugins'
import type { LyricsState } from '@shared/lyrics'
import type { UpdateAction, UpdateStatus } from '@shared/updates'
import type { AudioConfig, AudioReport } from '@shared/audio'
import type {
  VisualFrame,
  VisualizerConfig,
  VisualLook,
  VisualViewState
} from '@shared/visualizer'
import type { DownloadButtonState } from '@shared/downloads'

/**
 * Preload for OUR OWN chrome (header, settings, the overlays, the right-click menu). This
 * never runs on soundcloud.com — that page gets `content.ts`, which exposes nothing.
 *
 * Sandboxed, so this file is emitted as CommonJS. See electron.vite.config.ts.
 */

function subscribe<T>(channel: string, cb: (value: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, value: T): void => cb(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.off(channel, listener)
}

const api: ChromeApi = {
  platform: process.platform,

  // Waits for main's answer, as nothing else here does: a view draws with its language at hand.
  language: ipcRenderer.sendSync(CH.languageGet) as Language,
  listLanguages: () => ipcRenderer.invoke(CH.languagesList) as Promise<LanguageList>,
  openLanguagesFolder: () => ipcRenderer.send(CH.languagesOpenFolder),
  minimize: () => ipcRenderer.send(CH.windowMinimize),
  maximizeToggle: () => ipcRenderer.send(CH.windowMaximizeToggle),
  close: () => ipcRenderer.send(CH.windowClose),
  back: () => ipcRenderer.send(CH.navBack),
  forward: () => ipcRenderer.send(CH.navForward),
  reload: () => ipcRenderer.send(CH.navReload),
  stop: () => ipcRenderer.send(CH.navStop),
  toggleSettings: () => ipcRenderer.send(CH.settingsToggle),
  toggleMenuBar: () => ipcRenderer.send(CH.menuBarToggle),
  closeSettings: () => ipcRenderer.send(CH.settingsClose),

  onNavState: (cb: (state: NavState) => void) => subscribe(CH.navStateChanged, cb),
  onWindowState: (cb: (state: WindowState) => void) => subscribe(CH.windowStateChanged, cb),

  getSettings: () => ipcRenderer.invoke(CH.settingsGetAll) as Promise<Settings>,
  setSetting: (key: SettingKey, value: unknown) =>
    ipcRenderer.invoke(CH.settingsSet, key, value) as Promise<Settings>,

  /** Themes available on disk right now, for the theme picker. Read-only. */
  listThemes: () => ipcRenderer.invoke(CH.themesList) as Promise<ThemeSummary[]>,
  onThemesChanged: (cb: (themes: ThemeSummary[]) => void) => subscribe(CH.themesChanged, cb),
  getThemePictures: () =>
    ipcRenderer.invoke(CH.themePicturesGet) as Promise<Record<string, string>>,
  onThemePicturesChanged: (cb: (pictures: Record<string, string>) => void) =>
    subscribe(CH.themePicturesChanged, cb),
  copyTheme: (id: string) => ipcRenderer.invoke(CH.themeCopy, id) as Promise<{ error: string }>,
  openThemesFolder: () => ipcRenderer.send(CH.themesOpenFolder),
  openThemeFile: (id: string) => ipcRenderer.send(CH.themeOpenFile, id),
  getBackgroundPicture: () =>
    ipcRenderer.invoke(CH.backgroundPicture) as Promise<string | null>,
  chooseBackgroundPicture: () =>
    ipcRenderer.invoke(CH.backgroundChoosePicture) as Promise<{
      thumbnail: string | null
      error: string
    }>,

  onPageTheme: (cb: (theme: PageTheme) => void) => subscribe(CH.pageThemeChanged, cb),
  onSettingsChanged: (cb: (settings: Settings) => void) => subscribe(CH.settingsChanged, cb),

  onContextMenu: (cb: (request: ContextMenuRequest) => void) =>
    subscribe(CH.contextMenuShow, cb),
  contextMenuAction: (action: ContextMenuAction, text?: string) =>
    ipcRenderer.send(CH.contextMenuAction, action, text),
  goToUrl: (text: string) =>
    ipcRenderer.invoke(CH.contextMenuGoToUrl, text) as Promise<GoToUrlResult>,
  closeContextMenu: () => ipcRenderer.send(CH.contextMenuClose),

  getNowPlaying: () => ipcRenderer.invoke(CH.nowPlayingGet) as Promise<NowPlaying | null>,
  onNowPlaying: (cb: (nowPlaying: NowPlaying | null) => void) =>
    subscribe(CH.nowPlayingChanged, cb),

  onPageStatus: (cb: (status: PageStatus) => void) => subscribe(CH.pageStatusChanged, cb),
  pageStatusAction: (action: PageStatusAction) => ipcRenderer.send(CH.pageStatusAction, action),

  getSafeMode: () => ipcRenderer.invoke(CH.safeModeGet) as Promise<boolean>,
  getGlassStatus: () => ipcRenderer.invoke(CH.glassStatusGet) as Promise<GlassStatus>,
  getShortcutStatus: () => ipcRenderer.invoke(CH.shortcutStatusGet) as Promise<ShortcutStatus>,
  onShortcutStatus: (cb: (status: ShortcutStatus) => void) =>
    subscribe(CH.shortcutStatusChanged, cb),
  recordingShortcut: (on: boolean) => ipcRenderer.send(CH.shortcutRecording, on === true),
  getWidevineSkipped: () => ipcRenderer.invoke(CH.widevineSkippedGet) as Promise<boolean>,
  getSettingsAtLaunch: () =>
    ipcRenderer.invoke(CH.settingsAtLaunch) as Promise<Partial<Settings>>,
  restartApp: () => ipcRenderer.send(CH.appRestart),
  resetSettings: () => ipcRenderer.invoke(CH.settingsReset) as Promise<boolean>,
  clearSiteData: () => ipcRenderer.invoke(CH.siteDataClear) as Promise<boolean>,
  importBrowserSession: () =>
    ipcRenderer.invoke(CH.browserSessionImport) as Promise<BrowserSessionImport | null>,
  finishOnboarding: (signIn: boolean) => ipcRenderer.send(CH.onboardingFinish, signIn),
  openOnboarding: () => ipcRenderer.send(CH.onboardingOpen),

  getUpdateStatus: () => ipcRenderer.invoke(CH.updateStatusGet) as Promise<UpdateStatus>,
  onUpdateStatus: (cb: (status: UpdateStatus) => void) => subscribe(CH.updateStatusChanged, cb),
  updateAction: (action: UpdateAction) => ipcRenderer.send(CH.updateAction, action),

  getPresenceStatus: () => ipcRenderer.invoke(CH.presenceStatusGet) as Promise<PresenceStatus>,
  onPresenceStatus: (cb: (status: PresenceStatus) => void) =>
    subscribe(CH.presenceStatusChanged, cb),
  retryPresence: () => ipcRenderer.send(CH.presenceRetry),

  listPlugins: () => ipcRenderer.invoke(CH.pluginsList) as Promise<PluginView[]>,
  onPluginsChanged: (cb: (plugins: PluginView[]) => void) => subscribe(CH.pluginsChanged, cb),
  setPluginEnabled: (id: string, enabled: boolean) =>
    ipcRenderer.invoke(CH.pluginSetEnabled, id, enabled) as Promise<PluginsResult>,
  setPluginSetting: (id: string, key: string, value: boolean | string) =>
    ipcRenderer.invoke(CH.pluginSetSetting, id, key, value) as Promise<PluginsResult>,
  pluginAction: (id: string, actionId: string) =>
    ipcRenderer.send(CH.pluginAction, id, actionId),
  openPluginsFolder: () => ipcRenderer.send(CH.pluginsOpenFolder),

  toggleLyrics: () => ipcRenderer.send(CH.lyricsToggle),
  closeLyrics: () => ipcRenderer.send(CH.lyricsClose),
  getLyrics: () => ipcRenderer.invoke(CH.lyricsGet) as Promise<LyricsState>,
  onLyrics: (cb: (state: LyricsState) => void) => subscribe(CH.lyricsChanged, cb),
  retryLyrics: () => ipcRenderer.send(CH.lyricsRetry),
  nudgeLyrics: (seconds: number) => ipcRenderer.send(CH.lyricsNudge, seconds),
  onLyricsShown: (cb: (shown: boolean) => void) => subscribe(CH.lyricsShown, cb),

  onVisualBackdropStep: (cb: (by: number) => void) => subscribe(CH.visualBackdropStep, cb),
  reportBackdropPreset: (name: string) => ipcRenderer.send(CH.visualBackdropPreset, name),
  getMilkdropLikes: () => ipcRenderer.invoke(CH.milkdropLikesGet) as Promise<string[]>,
  onMilkdropLikes: (cb: (likes: string[]) => void) => subscribe(CH.milkdropLikesChanged, cb),

  openShowcase: () => ipcRenderer.send(CH.showcaseOpen),
  closeShowcase: () => ipcRenderer.send(CH.showcaseClose),
  showcasePlayback: (action: ShowcasePlayback) => ipcRenderer.send(CH.showcasePlayback, action),
  showcaseVolume: (action: ShowcaseVolume) =>
    ipcRenderer.invoke(CH.showcaseVolume, action) as Promise<ShowcaseVolumeLevel>,
  getShowcaseControls: () =>
    ipcRenderer.invoke(CH.showcaseControlsGet) as Promise<ShowcaseControls>,

  onAudioConfig: (cb: (config: AudioConfig) => void) => subscribe(CH.audioConfigure, cb),
  reportAudio: (report: AudioReport) => ipcRenderer.send(CH.audioReport, report),
  reportVisualFrame: (frame: VisualFrame) => ipcRenderer.send(CH.visualFrame, frame),
  onVisualFrame: (cb: (frame: VisualFrame) => void) => subscribe(CH.visualFrameChanged, cb),
  getVisualizer: () => ipcRenderer.invoke(CH.visualizerGet) as Promise<VisualizerConfig>,
  onVisualizer: (cb: (config: VisualizerConfig) => void) => subscribe(CH.visualizerChanged, cb),
  toggleVisualView: () => ipcRenderer.send(CH.visualViewToggle),
  closeVisualView: () => ipcRenderer.send(CH.visualViewClose),
  reportVisualViewLook: (look: VisualLook) => ipcRenderer.send(CH.visualViewLook, look),
  onVisualViewState: (cb: (state: VisualViewState) => void) =>
    subscribe(CH.visualViewState, cb),
  downloadPlaying: () => ipcRenderer.send(CH.downloadPress),
  onDownloadButton: (cb: (state: DownloadButtonState) => void) =>
    subscribe(CH.downloadButtonState, cb)
}

contextBridge.exposeInMainWorld('bsc', api)

/*
 * F6 moved keyboard focus into this view (main/focus-cycle.ts). Put it on a control, with its ring
 * drawn, so the user sees where it went: the control this view last had focused, else the one it
 * marks `data-bsc-focus-first`, else its first. Here rather than in each view, so every view of
 * ours gets it with no code of its own.
 *
 * `focusVisible`, because a plain focus() draws no ring in a view last used with the mouse
 * (measured 2026-10-29, Chromium 150), and showing where focus went is the whole point. Our
 * TypeScript does not know the option yet, hence the cast.
 */
const FOCUSABLE =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), ' +
  'a[href], [tabindex]:not([tabindex="-1"])'

function focusTarget(): HTMLElement | null {
  const current = document.activeElement
  if (current instanceof HTMLElement && current !== document.body) return current
  const marked = document.querySelector<HTMLElement>('[data-bsc-focus-first]')
  if (marked) return marked
  const all = [...document.querySelectorAll<HTMLElement>(FOCUSABLE)]
  return all.find((element) => element.getClientRects().length > 0) ?? null
}

ipcRenderer.on(CH.focusArrived, () => {
  focusTarget()?.focus({ focusVisible: true } as FocusOptions)
})
