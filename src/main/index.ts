import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app, components, dialog, ipcMain, nativeTheme } from 'electron'
import type { WebContentsView } from 'electron'
import {
  acceptLanguages,
  buildUserAgent,
  leaksAppIdentity,
  pageLanguages
} from '@shared/identity'
import type { Identity } from '@shared/identity'
import { isDev } from './env'
import { CH } from '@shared/ipc'
import { currentLanguage, t } from '@shared/language'
import { listLanguages, openLanguagesFolder, startLanguage } from './languages'
import {
  createShell,
  loadSoundCloud,
  toggleSettings,
  closeSettings,
  setContentAppearance,
  setPageTheme,
  setContentCover,
  setContentPicture,
  toggleLyrics,
  closeLyrics,
  openShowcase,
  closeShowcase,
  setVisualStrip,
  setTrackLoaded,
  setAudioStopped,
  setVisualViewAvailable,
  setDownloadButton,
  setVisualBackdropWanted,
  stepBackdropPreset,
  likeBackdropPreset,
  toggleVisualView,
  closeVisualView,
  rendererUrl,
  sendFrameCss,
  openOnboarding,
  closeOnboarding
} from './window'
import { recordOnboardingFinished, shouldOnboard } from './onboarding'
import {
  attachAudioEngine,
  detachAudioEngine,
  handleAudioReport,
  handleVisualFrame,
  isAudioView,
  onAudioStatusChange,
  onVisualFrame,
  startAudioEngine
} from './audio'
import {
  forgetVisualPlaces,
  getVisualizer,
  onVisualizerChange,
  setVisualViewLook
} from './visualizer'
import { readAudioReport } from '@shared/audio'
import { LOOKS_FOR, readPresetName, readVisualFrame } from '@shared/visualizer'
import { getLikes, onLikesChange } from './milkdrop-likes'
import {
  getLyricsState,
  noticeNowPlaying,
  nudgeLyrics,
  onLyricsChange,
  retryLyrics
} from './lyrics'
import { choosePicture, pictureDataUri, pictureThumbnail } from './background'
import { setChromeTheme } from './chrome-theme'
import type { BackgroundOptions } from './content-css'
import { glassHeaderCss } from './content-css'
import { glassAvailable } from './window-glass'
import { glassTint } from '@shared/glass'
import type { GlassStatus } from '@shared/glass'
import { backgroundSource, chromeCssFor } from '@shared/themes'
import type { ThemeSummary } from '@shared/themes'
import {
  attachPageStatus,
  noticeSlowStart,
  runPageStatusAction,
  showPageStatus
} from './page-status'
import {
  describeComponentsError,
  hidesPage,
  installedWidevineVersion,
  isPageStatusAction
} from '@shared/page-status'
import type { PageStatus } from '@shared/page-status'
import { createTray } from './tray'
import { rememberLastPage, startUrl } from './start-page'
import { moveFocusFrom } from './focus-cycle'
import {
  applyShortcuts,
  onShortcutStatusChange,
  refreshShortcuts,
  setRecording,
  shortcutStatus,
  startShortcuts
} from './shortcuts'
import type { ShortcutAction } from './shortcuts'
import { changeVolume, playbackAvailability, pressPlayback, startPlayback } from './playback'
import { isShowcasePlayback, isShowcaseVolume } from '@shared/showcase'
import { nextZoom } from '@shared/shortcuts'
import type { ShortcutStatus } from '@shared/shortcuts'
import { watchSignOutLoop } from './sign-out-loop'
import {
  attachContextMenu,
  hideContextMenu,
  runContextMenuAction,
  goToUrlFromMenu
} from './context-menu'
import { isContextMenuAction } from '@shared/context-menu'
import {
  loadBlockerEngine,
  isBlockerAvailable,
  setBlockingEnabled,
  setAudioAdBlocking
} from './blocker'
import type { Shell } from './window'
import { SETTINGS, SETTING_KEYS } from '@shared/settings-schema'
import type { SettingKey, Settings } from '@shared/settings-schema'
import * as settings from './settings-store'
import {
  copyThemeToUserFolder,
  findTheme,
  listThemes,
  NO_THEME,
  openThemeFile,
  openThemesFolder,
  themeCss,
  watchUserThemes
} from './themes'
import { noteThemeOnPage, themePictures } from './theme-pictures'
import { relaunchAfterQuit } from './relaunch'
import { isSoundCloudUrl, readNowPlaying } from '@shared/now-playing'
import type { NowPlaying } from '@shared/now-playing'
import { getNowPlaying, logTrackLinks, onNowPlayingChange, setNowPlaying } from './now-playing'
import {
  getPresenceStatus,
  onPresenceStatusChange,
  retryPresenceNow,
  setPresenceOptions
} from './presence'
import type { PresenceStatus } from '@shared/presence'
import {
  getUpdateStatus,
  onUpdateStatusChange,
  runUpdateAction,
  setAutoUpdate,
  startUpdater
} from './updater'
import { isUpdateAction } from '@shared/updates'
import type { UpdateStatus } from '@shared/updates'
import {
  getDownloadButton,
  listPlugins,
  onDownloadButtonChange,
  onPluginsChange,
  openPluginsFolder,
  pluginViews,
  pressDownload,
  runPluginAction,
  setPluginEnabled,
  setPluginSetting,
  startPlugins
} from './plugins'
import type { BrowserSessionImport, PluginsResult } from '@shared/ipc'
import { ImportProblem, importSignIn } from './cookie-import'

let shell: Shell | null = null
let quitting = false

app.on('before-quit', () => {
  quitting = true
})

/*
 * Safe mode, for an app that opens to a blank or broken window: `--safe-mode` on the command line
 * turns off, for this launch only, the three settings that can do that. Hardware acceleration (the
 * usual cause of a blank window), ad blocking (a filter can break SoundCloud's page) and the theme
 * (a user's theme is CSS that can hide the page, or our own bar). Nothing is written to the
 * settings, and the settings panel says safe mode is on. Plugins still run: each is its own
 * process, and none can touch the window or SoundCloud's page (CLAUDE.md §16).
 */
const SAFE_MODE = process.argv.includes('--safe-mode')
if (SAFE_MODE) {
  console.log('[bsc] safe mode: hardware acceleration, ad blocking and the theme are off')
}

/*
 * ORDER MATTERS IN THIS FILE.
 *
 * The user agent must be set on `app.userAgentFallback` before `whenReady()`, because
 * that is what covers popups, workers and service workers — every context we do not
 * construct ourselves. Setting it later, or only on a header rewrite, is exactly the
 * v0.7.x bug: the sign-in POST carried one browser in its headers and a different one
 * in its body (issue #106).
 */
const USER_AGENT = buildUserAgent(process.versions.chrome, process.platform)

if (leaksAppIdentity(USER_AGENT)) {
  // Fail loudly rather than shipping a client that announces itself.
  throw new Error(`User agent leaks app identity: ${USER_AGENT}`)
}

app.userAgentFallback = USER_AGENT

/*
 * The app's name is also its profile folder, `<appData>/BetterSoundCloud`: cookies, settings,
 * themes, plugins. It is fixed (decided 2026-10-28), because renaming it signs every user out and
 * loses their settings. It must come before anything resolves `userData` (the settings store, the
 * single-instance lock); index.startup.test.ts pins that order.
 *
 * v0.7.x set no name, so its folder was the package name, `bettersoundcloud`. On Windows, where
 * folder names ignore case, that is this same folder, and upgraders should stay signed in (a step
 * in docs/RELEASE_CHECKLIST.md). On Linux it is a different folder and upgraders start signed out,
 * on purpose: most Linux v0.7.x installs ran PR #103's spoofing, so their old bot-check cookie may
 * carry a bad reputation, and copying it across would also undo the "delete the profile folder"
 * fix that cleared blocks on #97.
 */
app.setName('BetterSoundCloud')

/*
 * Windows ties a running window to its taskbar pin and Start Menu shortcut by this ID, and the
 * installer stamps those shortcuts with `appId` from electron-builder.yml. Without the same ID
 * here, Electron uses its own default, `electron.app.BetterSoundCloud` (Electron 43's
 * application_info_win.cc), so Windows treats the pin and the running window as two apps: a
 * second taskbar button, and no owner for jump lists or notifications. It must be set before
 * the first window; index.startup.test.ts keeps it equal to the builder's appId. Dev gets an ID
 * of its own, so a dev window never groups with the installed app's pin. Windows only: the
 * method does not exist elsewhere.
 */
const APP_ID = 'com.alirezakj.bettersoundcloud'
/** The ID this build runs under, which Windows also names our media session by (main/playback.ts). */
const RUNNING_APP_ID = isDev ? `${APP_ID}.dev` : APP_ID
if (process.platform === 'win32') {
  app.setAppUserModelId(RUNNING_APP_ID)
}

// Printed in dev so the identity is verifiable at a glance without opening DevTools.
// The two lines must agree: whatever Chromium major is reported, the UA must claim the
// same one, and must not mention Electron or BetterSoundCloud.
if (process.env['ELECTRON_RENDERER_URL']) {
  console.log(`[bsc] chromium ${process.versions.chrome}`)
  console.log(`[bsc] user agent ${USER_AGENT}`)
}

/**
 * The full browser identity every session gets: the user agent above, plus the languages.
 *
 * Built on first use rather than here, because `app.getLocale()` only works after
 * `whenReady()` — and every caller runs after that. Built once, so every view, and every
 * window recreated later, tells websites exactly the same thing.
 */
let identity: Identity | null = null

function browserIdentity(): Identity {
  if (!identity) {
    const languages = pageLanguages(app.getLocale(), app.getPreferredSystemLanguages())
    identity = { userAgent: USER_AGENT, languages, acceptLanguages: acceptLanguages(languages) }
    if (isDev) {
      console.log(
        `[bsc] languages ${languages.join(',')} -> accept-language ${identity.acceptLanguages}`
      )
    }
  }
  return identity
}

/**
 * Dev only: confirm pages really see the language list the header was built from.
 *
 * That list is Electron's, recomputed here by `pageLanguages`. If some platform builds it
 * differently, the header and `navigator.languages` would quietly disagree again — the very
 * mismatch this exists to prevent — so say so loudly. Our own header page is asked, never
 * SoundCloud's, so nothing runs in their page.
 */
function checkPageLanguages(view: WebContentsView, expected: string[]): void {
  view.webContents.once('did-finish-load', () => {
    view.webContents
      .executeJavaScript('navigator.languages')
      .then((seen: unknown) => {
        if (JSON.stringify(seen) === JSON.stringify(expected)) return
        console.warn(
          `[bsc] navigator.languages is ${JSON.stringify(seen)}, but Accept-Language was ` +
            `built from ${JSON.stringify(expected)} — fix pageLanguages in src/shared/identity.ts`
        )
      })
      .catch(() => undefined)
  })
}

// Dev runs from its own profile directory. Without this, a `npm run dev` instance and an
// installed build share one userData path, so they fight over the single-instance lock:
// launching the installed app while dev is running makes it exit instantly and silently,
// which reads as "the packaged build is broken" when nothing is wrong. It also keeps dev
// cookies and settings out of the real profile.
if (process.env['ELECTRON_RENDERER_URL']) {
  app.setPath('userData', join(app.getPath('appData'), 'BetterSoundCloud (dev)'))
}

/**
 * Whether this profile had no settings yet when this launch began: the first-run welcome's cue
 * (shared/onboarding.ts). Read before anything touches the settings store, which writes the file.
 */
const FIRST_RUN = !existsSync(join(app.getPath('userData'), 'settings.json'))

/** Whether a window opens with the welcome: decided by the first window, false once finished. */
let onboardingDue: boolean | null = null

/** SoundCloud's own sign-in page, where the welcome hands over when asked to (no click on it). */
const SIGN_IN_URL = 'https://soundcloud.com/signin'

/** The welcome finished asking for sign-in before SoundCloud could open: its first page is it. */
let signInNext = false

/**
 * The page ad blocker when the welcome opened: it applies to the next page load (`applies:
 * 'reload'`), so a welcome that changed it reloads SoundCloud as it closes.
 */
let adBlockerAtWelcome = false

/** Open the welcome, remembering what it may need to reload for. */
function showWelcome(target: Shell): void {
  adBlockerAtWelcome = settings.get('advanced.adBlocker')
  openOnboarding(target)
}

/** The page SoundCloud opens on: the startup setting's, or its sign-in once, after the welcome. */
function firstPage(): string {
  if (!signInNext) return startUrl(settings.get('general.startupUrl'))
  signInNext = false
  return SIGN_IN_URL
}

/** Decided once, here, for the whole launch: Chromium cannot change it while running. */
const HARDWARE_ACCELERATION = !SAFE_MODE && settings.get('advanced.hardwareAcceleration')
if (!HARDWARE_ACCELERATION) {
  app.disableHardwareAcceleration()
}

/**
 * The settings that only apply on restart, as this launch read them (not as safe mode bent
 * them), so Settings can offer "Restart now" beside one that has changed since.
 */
const SETTINGS_AT_LAUNCH = Object.fromEntries(
  SETTING_KEYS.filter((key) => {
    const def = SETTINGS[key]
    return 'applies' in def && def.applies === 'restart'
  }).map((key) => [key, settings.get(key)])
) as Partial<Settings>

/**
 * Widevine, the DRM module SoundCloud's protected tracks need. Castlabs' Electron downloads it
 * on first launch, and it must be registered before SoundCloud's page makes any EME call.
 *
 * The gate is on SoundCloud's page, NOT on the window. Startup used to wait for it before
 * creating any window at all, so a first launch showed nothing until the download finished,
 * and an offline one quit with no message (#96). Measured 2026-10-27 on fresh profiles:
 *
 *   - online, the install takes about 2s; with Widevine already installed it resolves ~100ms
 *     after startup;
 *   - offline, `whenReady()` rejects after about 4s ("Update check error"), and every later
 *     call returns that same rejection even once the network is back — so a retry has to be a
 *     fresh launch;
 *   - a view created BEFORE it resolves still gets Widevine once it navigates. That is what
 *     makes it safe to build the window first and hold back only the page.
 *
 * Without Widevine, SoundCloud is not loaded unless the user asks for it. Its protected tracks
 * would grey out and skip, which is indistinguishable from the bug v2 exists to fix — so going on
 * anyway is a button on the failure screen, never automatic (`continueWithoutWidevine`).
 */
type Widevine =
  | { state: 'pending'; slow: boolean }
  | { state: 'ready' }
  | { state: 'failed'; detail: string }
  /** It failed, and the user chose "Continue without Widevine" for this launch. */
  | { state: 'skipped'; detail: string }

let widevine: Widevine = { state: 'pending', slow: false }

/** After this, the "setting up" status admits it is taking longer than it should. */
const WIDEVINE_SLOW_MS = 20_000

function waitForWidevine(): void {
  const started = Date.now()

  const slow = setTimeout(() => {
    if (widevine.state !== 'pending') return
    widevine = { state: 'pending', slow: true }
    if (shell?.pageStatus?.kind === 'setting-up') showPageStatus(shell, startingStatus())
  }, WIDEVINE_SLOW_MS)

  components.whenReady().then(
    () => {
      clearTimeout(slow)
      widevine = { state: 'ready' }
      if (isDev) console.log(`[widevine] ready after ${Date.now() - started}ms`)
      startUpdates()
      if (!shell) return
      if (shell.pageStatus?.kind === 'setting-up') showPageStatus(shell, { kind: 'loading' })
      loadSoundCloud(shell, firstPage())
    },
    (error: unknown) => {
      clearTimeout(slow)
      const detail = describeComponentsError(error)
      widevine = { state: 'failed', detail }
      console.error(`[widevine] install failed after ${Date.now() - started}ms: ${detail}`)
      startUpdates()
      if (shell) showPageStatus(shell, { kind: 'setup-failed', detail })
      watchForLateWidevine()
    }
  )
}

/** How often to look again for Widevine after a failed install. A local read, no network. */
const LATE_WIDEVINE_CHECK_MS = 15_000

/**
 * After a failed install, notice when Chromium's updater finishes one by itself. `whenReady()`
 * never says so — every later call returns the first rejection — but the updater keeps trying in
 * the background, and the CDM it installs then works in this same process, in views made before
 * the failure and after it (measured 2026-10-28: about 100s after the network came back). Until
 * then this keeps looking, for as long as the app runs.
 */
function watchForLateWidevine(): void {
  setTimeout(() => {
    if (widevine.state !== 'failed' && widevine.state !== 'skipped') return
    const version = installedWidevineVersion(components.status(), components.WIDEVINE_CDM_ID)
    if (!version) {
      watchForLateWidevine()
      return
    }

    const wentOnWithout = widevine.state === 'skipped'
    widevine = { state: 'ready' }
    console.log(`[widevine] installed after all (${version}); protected tracks can play`)
    // Gone on without it: SoundCloud is open already, and can use Widevine from now on.
    if (wentOnWithout || !shell) return
    if (shell.pageStatus?.kind === 'setup-failed') {
      showPageStatus(shell, { kind: 'loading' })
      loadSoundCloud(shell, firstPage())
    }
  }, LATE_WIDEVINE_CHECK_MS)
}

/**
 * The updater starts once Widevine has settled either way: never before, so a first launch's
 * Widevine download has the line to itself. A failed Widevine install does not stop it — an
 * update may be the fix.
 */
function startUpdates(): void {
  startUpdater({
    auto: settings.get('general.checkForUpdates'),
    isSettingsOpen: () => Boolean(shell?.settings),
    showSettings: () => {
      showMainWindow()
      if (shell && !shell.settings) toggleSettings(shell)
    }
  })
}

/**
 * "Continue without Widevine", on "Couldn't set up playback": open SoundCloud anyway, for
 * networks that block Google's component updater, where Restart can never succeed. Protected
 * tracks then grey out and skip. For this launch only: nothing is saved, so the next launch tries
 * Widevine again.
 */
function continueWithoutWidevine(target: Shell): void {
  // Only from the screen that offers it, and only once.
  if (widevine.state !== 'failed' || target.pageStatus?.kind !== 'setup-failed') return
  widevine = { state: 'skipped', detail: widevine.detail }
  // In every build: a skip report from someone who pressed this is not the old bug coming back.
  console.warn(
    `[widevine] continuing without it (${widevine.detail}); protected tracks will not play`
  )
  showPageStatus(target, { kind: 'loading' })
  loadSoundCloud(target, firstPage())
}

/** What is holding up SoundCloud's first page right now. */
function startingStatus(): PageStatus {
  if (widevine.state === 'pending') return { kind: 'setting-up', slow: widevine.slow }
  if (widevine.state === 'failed') return { kind: 'setup-failed', detail: widevine.detail }
  return { kind: 'loading' }
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app
    .whenReady()
    .then(() => {
      // Before anything is shown: the tray, the windows and every view read it once.
      startLanguage(settings.get('general.language'))
      registerIpc()
      // Synchronous, and before any view exists, so blocking is either fully on or
      // fully off from the first request — never half-applied mid-load. Safe mode never
      // loads it, so no filter can touch a single request.
      if (!SAFE_MODE) loadBlockerEngine()
      // Before the first view exists, so every view hears the shortcuts from its first key.
      startShortcuts({ actions: shortcutActions(), availability: playbackAvailability })
      applyShortcuts(settings.getAll())
      // What the playback and volume keys can do here; on Linux that takes asking two tools.
      void startPlayback(RUNNING_APP_ID).then(refreshShortcuts)
      showMainWindow()
      createTray(showMainWindow, {
        press: pressPlayback,
        ready: () => playbackAvailability().playback === 'ready'
      })
      // Plugins belong to the app, not the window, and none of them needs SoundCloud's page.
      // The audio engine first, so a plugin that shapes the sound has something to ask. Safe
      // mode never runs it: troubleshooting starts from SoundCloud's own sound.
      startAudioEngine({ safeMode: SAFE_MODE })
      startPlugins()
      app.on('activate', showMainWindow)
      app.on('second-instance', showMainWindow)
      // After the window exists, so the wait is spent with something on screen.
      waitForWidevine()
    })
    .catch((error: unknown) => {
      console.error('[main] startup failed:', error)
      // The last resort, for a failure before there is any window to say it in. A native box
      // needs no renderer, so it works when nothing else does.
      dialog.showErrorBox(
        t('startup.failed.title'),
        `${error instanceof Error ? error.message : String(error)}\n\n` +
          t('startup.failed.report', { page: 'github.com/AlirezaKJ/BetterSoundCloud/issues' })
      )
      app.quit()
    })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

/**
 * Whether closing the window leaves the app running, and playing. Always on macOS, as for every
 * Mac app (the Dock brings it back). Elsewhere only with "Minimize to tray on close": there the
 * tray icon is the way back, with Quit in its menu, and starting the app again also brings the
 * window back, for desktops that show no tray at all.
 */
function keepsRunningWhenClosed(): boolean {
  return process.platform === 'darwin' || settings.get('general.minimizeToTray')
}

/** Recreate a closed window, or raise the existing one, from every entry point. */
function showMainWindow(): void {
  if (!shell) {
    const next = createShell(browserIdentity())
    shell = next
    // The Visualizer's strip, if the plugin chose one before this window existed (§22).
    setTrackLoaded(next, getNowPlaying() !== null)
    setVisualStrip(next, getVisualizer().strip !== null)
    setVisualViewAvailable(next, getVisualizer().view !== null)
    setDownloadButton(next, getDownloadButton())
    if (isDev) checkPageLanguages(next.header, browserIdentity().languages)
    next.window.on('close', (event) => {
      if (quitting || !keepsRunningWhenClosed()) return
      // Keep SoundCloud's renderer (and its audio) alive until the user quits. Leave the
      // showcase first: a hidden window left full screen keeps its own Space on macOS.
      event.preventDefault()
      closeShowcase(next)
      next.window.hide()
    })
    // Windows sends no `before-quit` when it shuts down or logs off, so this says the same:
    // closing now is the end, not a trip to the tray.
    next.window.on('session-end', () => {
      quitting = true
    })
    // A full page load stops playback, and the new page reports again once its player bar
    // is drawn. Until then nothing is playing — and if the bar never turns up (a SoundCloud
    // redesign), that is still the truth rather than the last track hanging around forever.
    next.content.webContents.on('did-navigate', () => setNowPlaying(null))
    // A picture of the page wearing its theme, for Settings → Themes, once it has settled.
    next.content.webContents.on('did-finish-load', notePagePicture)
    next.content.webContents.on('render-process-gone', () => setNowPlaying(null))
    // Where the user goes, for "Where you left off" at the next launch.
    rememberLastPage(next.content.webContents)
    // A sign-in SoundCloud rejects and cannot clear sends its page to /logout forever; this clears
    // it and opens the start page, signed out (shared/sign-out-loop.ts).
    watchSignOutLoop(next.content.webContents, () =>
      startUrl(settings.get('general.startupUrl'))
    )
    // What the audio engine captures, while a plugin asks it to shape the sound (§21).
    attachAudioEngine({
      content: next.content.webContents,
      identity: next.identity,
      url: rendererUrl('audio')
    })
    next.window.once('closed', () => {
      if (shell === next) shell = null
      setNowPlaying(null)
      // Its own view is not the window's: the engine closes it, and waits for the next window.
      detachAudioEngine()
      // Nothing of the window is on screen any more, so no visualizer is either.
      forgetVisualPlaces()
      // BaseWindow does not own the lifetime of its WebContentsViews.
      for (const view of [
        next.header,
        next.content,
        next.settings,
        next.onboarding,
        next.embedded,
        next.player,
        next.visualStrip,
        next.visualView,
        next.visualBackdrop,
        next.contextMenu,
        next.status,
        next.lyrics,
        next.showcase
      ]) {
        if (view && !view.webContents.isDestroyed()) view.webContents.close()
      }
    })
    attachContextMenu(next)
    attachPageStatus(next)
    applyLiveSettings()
    // The first-run welcome, over everything below our bar while SoundCloud (and on a first
    // launch, Widevine) gets ready behind it. Left unfinished, it comes back with the window.
    onboardingDue ??= shouldOnboard(FIRST_RUN)
    if (onboardingDue) showWelcome(next)

    // SoundCloud only once Widevine is ready (see `waitForWidevine`), or once the user chose to go
    // on without it. A window opened after that — macOS reopening from the Dock — loads straight
    // away.
    if (widevine.state === 'ready' || widevine.state === 'skipped') {
      loadSoundCloud(next, firstPage())
    } else if (widevine.state === 'failed') showPageStatus(next, startingStatus())
    noticeSlowStart(next, startingStatus)
    return
  }

  if (shell.window.isMinimized()) shell.window.restore()
  if (!shell.window.isVisible()) shell.window.show()
  shell.window.focus()
}

function registerIpc(): void {
  /**
   * Only our own chrome may drive the window. v0.7.x dispatched window commands off
   * `console-message` strings from inside SoundCloud's page (`app.js:99`), which meant
   * any script on soundcloud.com could emit `BSCReceive|UISettingCloseApp` and quit the
   * app. Checking the sender closes that channel permanently.
   */
  const fromChrome = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean =>
    shell !== null &&
    (event.sender === shell.header.webContents || event.sender === shell.embedded?.webContents)

  /**
   * The header drives the window; the settings panel only reads and writes settings, and so does
   * the first-run welcome, which asks the same questions.
   */
  const fromSettingsUi = (
    event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent
  ): boolean =>
    fromChrome(event) ||
    event.sender === shell?.settings?.webContents ||
    event.sender === shell?.onboarding?.webContents

  ipcMain.on(CH.windowMinimize, (e) => {
    if (fromChrome(e)) shell?.window.minimize()
  })

  ipcMain.on(CH.windowMaximizeToggle, (e) => {
    if (!fromChrome(e) || !shell) return
    if (shell.window.isMaximized()) shell.window.unmaximize()
    else shell.window.maximize()
  })

  ipcMain.on(CH.windowClose, (e) => {
    if (!fromChrome(e) || !shell) return
    // macOS hides the window in its close handler to keep playback running.
    shell.window.close()
  })

  ipcMain.on(CH.menuBarToggle, (e) => {
    if (!fromChrome(e)) return
    // "Hide the top bar until you point at it" hides our bar too, whatever this setting says,
    // so the button that brings our bar back has to turn that off as well, or it did nothing.
    if (settings.get('appearance.autoHideHeader')) {
      settings.set('appearance.autoHideHeader', false)
      settings.set('appearance.hideMenuBar', false)
    } else {
      settings.set('appearance.hideMenuBar', !settings.get('appearance.hideMenuBar'))
    }
    applyLiveSettings()
    // After applying, for the same reason as the settingsSet handler below.
    broadcastSettings(settings.getAll())
  })

  ipcMain.on(CH.settingsToggle, (e) => {
    if (fromChrome(e) && shell) toggleSettings(shell)
  })

  ipcMain.on(CH.settingsClose, (e) => {
    // Sent by the settings panel's own close button, so the sender is that view.
    if (shell && e.sender === shell.settings?.webContents) closeSettings(shell)
  })

  // The welcome's last step. `true` asks for SoundCloud's sign-in page next: loaded now if
  // SoundCloud is open, or as its first page once Widevine is ready (never before: §4).
  ipcMain.on(CH.onboardingFinish, (e, signIn: unknown) => {
    if (!shell || e.sender !== shell.onboarding?.webContents) return
    recordOnboardingFinished()
    onboardingDue = false
    closeOnboarding(shell)
    const open = widevine.state === 'ready' || widevine.state === 'skipped'
    if (signIn === true) {
      // A fresh page load, so a changed ad blocker applies to it as well.
      if (!open) signInNext = true
      else if (shell.pageStatus?.kind !== 'setup-failed') {
        void shell.content.webContents.loadURL(SIGN_IN_URL)
      }
    } else if (open && settings.get('advanced.adBlocker') !== adBlockerAtWelcome) {
      shell.content.webContents.reload()
    }
  })

  // Settings → About's "Show the welcome again".
  ipcMain.on(CH.onboardingOpen, (e) => {
    if (!shell || e.sender !== shell.settings?.webContents) return
    closeSettings(shell)
    showWelcome(shell)
  })

  ipcMain.on(CH.navBack, (e) => {
    if (fromChrome(e)) shell?.content.webContents.navigationHistory.goBack()
  })

  ipcMain.on(CH.navForward, (e) => {
    if (fromChrome(e)) shell?.content.webContents.navigationHistory.goForward()
  })

  ipcMain.on(CH.navReload, (e) => {
    // Settings too: its "Reload SoundCloud" beside a setting that applies to the next page load.
    const fromSettings = shell !== null && e.sender === shell.settings?.webContents
    if (fromChrome(e) || fromSettings) shell?.content.webContents.reload()
  })

  ipcMain.on(CH.navStop, (e) => {
    if (fromChrome(e)) shell?.content.webContents.stop()
  })

  /**
   * The right-click menu. Only its own overlay may drive it, and it sends verbs rather than
   * data: main acts on the request it sent (src/main/context-menu.ts), so a compromised
   * overlay could at most pick a menu item.
   */
  const fromContextMenu = (
    event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent
  ): boolean => shell !== null && event.sender === shell.contextMenu?.webContents

  ipcMain.on(CH.contextMenuAction, (e, action: unknown, text: unknown) => {
    if (!fromContextMenu(e) || !shell || !isContextMenuAction(action)) return
    runContextMenuAction(shell, action, typeof text === 'string' ? text : '')
  })

  ipcMain.on(CH.contextMenuClose, (e) => {
    if (fromContextMenu(e) && shell) hideContextMenu(shell)
  })

  ipcMain.handle(CH.contextMenuGoToUrl, (e, text: unknown) => {
    if (!fromContextMenu(e) || !shell || typeof text !== 'string') return 'invalid'
    return goToUrlFromMenu(shell, text)
  })

  /**
   * SoundCloud's own light/dark setting, reported by the content preload.
   *
   * Sender-checked like everything else: only the SoundCloud view may send this, so a
   * compromised overlay cannot drive the others' colours. The payload is validated rather
   * than trusted — it crosses from the page's preload, which is the least trusted of ours.
   */
  ipcMain.on(CH.pageTheme, (e, theme: unknown) => {
    if (!shell || e.sender !== shell.content.webContents) return
    if (theme !== 'light' && theme !== 'dark') return
    setPageTheme(shell, theme)
  })

  /**
   * What is playing, reported by the content preload whenever SoundCloud's player bar
   * changes.
   *
   * Checked more strictly than any other channel. It must come from the content view, from
   * its top frame, while that frame is on soundcloud.com — so neither an embedded frame nor
   * a page the view navigated away to can post a track. v0.7.x's console-message channel had
   * none of this, and any script on the page could drive it. The payload is then rebuilt
   * field by field by `readNowPlaying`, never passed on as sent.
   */
  const fromSoundCloudPage = (event: Electron.IpcMainEvent): boolean => {
    if (!shell || event.sender !== shell.content.webContents) return false
    const frame = event.senderFrame
    return frame !== null && frame.parent === null && isSoundCloudUrl(frame.url)
  }

  // The page's preload asking for the stylesheet of SoundCloud's `/n/` iframe, once it loads.
  ipcMain.on(CH.frameReady, (e) => {
    if (!shell || !fromSoundCloudPage(e)) return
    sendFrameCss(shell)
  })

  ipcMain.on(CH.trackUpdate, (e, reading: unknown) => {
    if (!fromSoundCloudPage(e)) return
    logTrackLinks(reading)
    setNowPlaying(readNowPlaying(reading))
  })

  /**
   * A button on the page-status view. Only that view may press them — Restart and Quit act on
   * the whole app — and each is re-checked against what is actually on screen. Continuing
   * without Widevine is decided here, where the Widevine state lives; the rest in page-status.ts.
   */
  ipcMain.on(CH.pageStatusAction, (e, action: unknown) => {
    if (!shell || e.sender !== shell.status?.webContents || !isPageStatusAction(action)) return
    if (action === 'continue') continueWithoutWidevine(shell)
    else runPageStatusAction(shell, action)
  })

  /**
   * Any view we draw ourselves may read what is playing — and only those. SoundCloud's own
   * view is the source of this data, so it has no reason to ask for it back.
   */
  const fromOurViews = (event: Electron.IpcMainInvokeEvent): boolean =>
    shell !== null &&
    [
      shell.header,
      shell.settings,
      shell.embedded,
      shell.player,
      shell.contextMenu,
      shell.status,
      shell.lyrics,
      shell.showcase,
      shell.visualView,
      shell.visualBackdrop
    ].some((view) => view?.webContents === event.sender)

  ipcMain.handle(CH.nowPlayingGet, (e) => (fromOurViews(e) ? getNowPlaying() : null))
  onNowPlayingChange(broadcastNowPlaying)

  ipcMain.handle(CH.settingsGetAll, (e) => (fromSettingsUi(e) ? settings.getAll() : null))

  // So the settings panel can say safe mode is on, rather than show settings that are not in force.
  ipcMain.handle(CH.safeModeGet, (e) => (fromSettingsUi(e) ? SAFE_MODE : null))
  // And whether Glass is really under the window, so a ticked box never silently does nothing.
  ipcMain.handle(CH.glassStatusGet, (e) => (fromSettingsUi(e) ? glassStatus() : null))
  // Settings → Shortcuts: what the playback and volume keys can do here, which keys another app
  // holds, and the recorder saying it is listening (no shortcut answers while it does).
  ipcMain.handle(CH.shortcutStatusGet, (e) => (fromSettingsUi(e) ? shortcutStatus() : null))
  ipcMain.on(CH.shortcutRecording, (e, on: unknown) => {
    if (shell !== null && e.sender === shell.settings?.webContents)
      setRecording(e.sender, on === true)
  })
  onShortcutStatusChange(broadcastShortcutStatus)
  ipcMain.handle(CH.settingsAtLaunch, (e) => (fromSettingsUi(e) ? SETTINGS_AT_LAUNCH : null))
  ipcMain.on(CH.appRestart, (e) => {
    // The settings view's "Restart now" only. Never `app.relaunch()` directly (relaunch.ts).
    if (shell === null || e.sender !== shell.settings?.webContents) return
    relaunchAfterQuit()
    app.quit()
  })
  // And whether this launch went on without Widevine, so skipping tracks are not a surprise.
  ipcMain.handle(CH.widevineSkippedGet, (e) =>
    fromSettingsUi(e) ? widevine.state === 'skipped' : null
  )

  // The updater's line under "Update automatically", and its one button.
  ipcMain.handle(CH.updateStatusGet, (e) => (fromSettingsUi(e) ? getUpdateStatus() : null))
  ipcMain.on(CH.updateAction, (e, action: unknown) => {
    if (fromSettingsUi(e) && isUpdateAction(action)) runUpdateAction(action)
  })
  onUpdateStatusChange(broadcastUpdateStatus)

  // Whether Discord presence is working, for the line under its toggle in settings.
  ipcMain.handle(CH.presenceStatusGet, (e) => (fromSettingsUi(e) ? getPresenceStatus() : null))
  ipcMain.on(CH.presenceRetry, (e) => {
    if (fromSettingsUi(e)) retryPresenceNow()
  })
  onPresenceStatusChange(broadcastPresenceStatus)

  /*
   * The Plugins section. The settings UI may list, switch, configure and press, and that is
   * all: which plugins exist and what they may do is decided in main (src/main/plugins.ts).
   */
  ipcMain.handle(CH.pluginsList, (e) => (fromSettingsUi(e) ? listPlugins() : null))
  ipcMain.handle(
    CH.pluginSetEnabled,
    (e, id: unknown, enabled: unknown): PluginsResult | null => {
      if (!fromSettingsUi(e) || typeof id !== 'string' || typeof enabled !== 'boolean')
        return null
      return pluginResult(() => setPluginEnabled(id, enabled))
    }
  )
  ipcMain.handle(
    CH.pluginSetSetting,
    (e, id: unknown, key: unknown, value: unknown): PluginsResult | null => {
      if (!fromSettingsUi(e) || typeof id !== 'string' || typeof key !== 'string') return null
      return pluginResult(() => setPluginSetting(id, key, value))
    }
  )
  ipcMain.on(CH.pluginAction, (e, id: unknown, actionId: unknown) => {
    if (fromSettingsUi(e) && typeof id === 'string' && typeof actionId === 'string') {
      runPluginAction(id, actionId)
    }
  })
  ipcMain.on(CH.pluginsOpenFolder, (e) => {
    if (fromSettingsUi(e)) openPluginsFolder()
  })
  onPluginsChange(broadcastPlugins)

  // The CSS never leaves main — the panel only needs enough to draw a list, and shipping a
  // whole stylesheet over IPC for every render would be waste.
  ipcMain.handle(CH.themesList, (e) => (fromSettingsUi(e) ? themeSummaries() : null))
  ipcMain.handle(CH.themePicturesGet, (e) =>
    fromSettingsUi(e) ? currentThemePictures() : null
  )
  ipcMain.handle(CH.themeCopy, (e, id: unknown) => {
    if (!fromSettingsUi(e) || typeof id !== 'string') return { error: 'Not allowed.' }
    try {
      copyThemeToUserFolder(id)
      return { error: '' }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  })
  // Asked by the chrome preload as each of our views opens, which waits for the answer, so there is
  // always one. SoundCloud's page has nothing to ask with, and gets nothing.
  ipcMain.on(CH.languageGet, (e) => {
    e.returnValue = e.sender === shell?.content.webContents ? null : currentLanguage()
  })
  ipcMain.handle(CH.languagesList, (e) => (fromSettingsUi(e) ? listLanguages() : null))
  ipcMain.on(CH.languagesOpenFolder, (e) => {
    if (fromSettingsUi(e)) openLanguagesFolder()
  })
  ipcMain.on(CH.themesOpenFolder, (e) => {
    if (fromSettingsUi(e)) openThemesFolder()
  })
  ipcMain.on(CH.themeOpenFile, (e, id: unknown) => {
    if (fromSettingsUi(e) && typeof id === 'string') openThemeFile(id)
  })

  // The Background setting's own picture. Main shows the dialog and does all the file handling;
  // the panel sends no path and gets back only a small preview.
  ipcMain.handle(CH.backgroundPicture, (e) => (fromSettingsUi(e) ? pictureThumbnail() : null))
  ipcMain.handle(CH.backgroundChoosePicture, async (e) => {
    if (!fromSettingsUi(e) || !shell) return { thumbnail: null, error: 'Not allowed.' }
    const result = await choosePicture(shell.window)
    if (result.status === 'cancelled') return { thumbnail: null, error: '' }
    if (result.status === 'failed') return { thumbnail: null, error: result.error }
    // Chosen: show it straight away, which is what choosing one means.
    settings.set('appearance.background', 'picture')
    applyLiveSettings()
    broadcastSettings(settings.getAll())
    return { thumbnail: pictureThumbnail(), error: '' }
  })

  // A theme file saved, added or deleted: the selected theme re-applies everywhere, and an open
  // panel redraws its list. This is what makes writing a theme feel live.
  watchUserThemes(() => {
    applyLiveSettings()
    const view = shell?.settings
    if (view && !view.webContents.isDestroyed()) {
      view.webContents.send(CH.themesChanged, themeSummaries())
    }
  })

  // `--bsc-cover` for themes: the artwork of what is playing, once per track.
  onNowPlayingChange((nowPlaying) => {
    if (shell) setContentCover(shell, nowPlaying?.artwork ?? '')
    // SoundCloud shows its player bar while a track is loaded, and the Visualizer's strip with it.
    if (shell) setTrackLoaded(shell, nowPlaying !== null)
    // The lyrics service only acts on a different track; the pane follows the clock itself.
    noticeNowPlaying(nowPlaying)
  })

  /**
   * The lyrics pane. Toggled from the player-bar button or the header (the right-click menu
   * toggles it in main); everything else comes from the pane itself, and is checked as such.
   */
  const fromLyrics = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean =>
    shell !== null && event.sender === shell.lyrics?.webContents
  const fromShowcase = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean =>
    shell !== null && event.sender === shell.showcase?.webContents
  // The showcase's own controls, through the one route to SoundCloud's player (main/playback.ts).
  ipcMain.on(CH.showcasePlayback, (e, action: unknown) => {
    if (fromShowcase(e) && isShowcasePlayback(action)) pressPlayback(action)
  })
  ipcMain.handle(CH.showcaseVolume, (e, action: unknown) =>
    fromShowcase(e) && isShowcaseVolume(action) ? changeVolume(action) : null
  )
  ipcMain.handle(CH.showcaseControlsGet, (e) => {
    if (!fromShowcase(e)) return null
    const can = playbackAvailability()
    return { playback: can.playback === 'ready', volume: can.volume === 'ready' }
  })
  const fromVisualStrip = (event: Electron.IpcMainInvokeEvent): boolean =>
    shell !== null && event.sender === shell.visualStrip?.webContents
  const fromVisualView = (
    event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent
  ): boolean => shell !== null && event.sender === shell.visualView?.webContents
  const fromVisualBackdrop = (
    event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent
  ): boolean => shell !== null && event.sender === shell.visualBackdrop?.webContents
  ipcMain.on(CH.lyricsToggle, (e) => {
    if (shell && (fromChrome(e) || e.sender === shell.player?.webContents)) toggleLyrics(shell)
  })
  ipcMain.on(CH.lyricsClose, (e) => {
    if (shell && fromLyrics(e)) closeLyrics(shell)
  })
  // The showcase shows the same lyrics, so it may read them too; only the pane changes them.
  ipcMain.handle(CH.lyricsGet, (e) =>
    fromLyrics(e) || fromShowcase(e) ? getLyricsState() : null
  )
  ipcMain.on(CH.lyricsRetry, (e) => {
    if (fromLyrics(e)) retryLyrics()
  })
  ipcMain.on(CH.lyricsNudge, (e, seconds: unknown) => {
    // Half a second either way is all the pane offers, so nothing else is accepted.
    if (fromLyrics(e) && (seconds === 0.5 || seconds === -0.5)) nudgeLyrics(seconds)
  })
  onLyricsChange((state) => {
    for (const view of [shell?.lyrics, shell?.showcase]) {
      if (view && !view.webContents.isDestroyed())
        view.webContents.send(CH.lyricsChanged, state)
    }
  })

  /** The full-screen showcase. Opened from the player-bar button or the header; only it closes. */
  ipcMain.on(CH.showcaseOpen, (e) => {
    if (shell && (fromChrome(e) || e.sender === shell.player?.webContents)) openShowcase(shell)
  })
  ipcMain.on(CH.showcaseClose, (e) => {
    if (shell && fromShowcase(e)) closeShowcase(shell)
  })

  /** The Visualizer's view of its own. Toggled from the player-bar button; only it closes itself. */
  ipcMain.on(CH.visualViewToggle, (e) => {
    if (shell && (fromChrome(e) || e.sender === shell.player?.webContents))
      toggleVisualView(shell)
  })
  /** The player bar's Download button; the plugin offering it does the work (main/plugins.ts). */
  ipcMain.on(CH.downloadPress, (e) => {
    if (shell && e.sender === shell.player?.webContents) pressDownload()
  })
  ipcMain.on(CH.visualViewClose, (e) => {
    if (shell && fromVisualView(e)) closeVisualView(shell)
  })
  ipcMain.on(CH.visualViewLook, (e, raw: unknown) => {
    if (!fromVisualView(e)) return
    const look = LOOKS_FOR.view.find((one) => one === raw)
    if (look) setVisualViewLook(look)
  })

  /** The audio engine's view saying whether its capture works. That view only, shaped first. */
  ipcMain.on(CH.audioReport, (e, raw: unknown) => {
    if (!isAudioView(e.sender)) return
    const report = readAudioReport(raw)
    if (report) handleAudioReport(report)
  })

  // The Visualizer (§22): what the engine plays, frame by frame, to the views drawing it. From the
  // engine's view only, every frame shaped first; to the showcase, and to the strip under the
  // player while it is drawn (the showcase covers it while open).
  ipcMain.on(CH.visualFrame, (e, raw: unknown) => {
    if (!isAudioView(e.sender)) return
    const frame = readVisualFrame(raw)
    if (frame) handleVisualFrame(frame)
  })
  onVisualFrame((frame) => {
    if (!shell) return
    const strip =
      shell.visualStripShowing && !shell.showcase && !shell.visualView
        ? shell.visualStrip
        : null
    const own = shell.showcase ? null : shell.visualView
    const backdrop = shell.visualBackdropDrawn ? shell.visualBackdrop : null
    for (const view of [shell.showcase, strip, own, backdrop]) {
      if (view && !view.webContents.isDestroyed())
        view.webContents.send(CH.visualFrameChanged, frame)
    }
  })
  // The preset showing behind the page, so its like shortcut and menu item know what to like.
  ipcMain.on(CH.visualBackdropPreset, (e, raw: unknown) => {
    const name = readPresetName(raw)
    if (shell && name !== null && fromVisualBackdrop(e)) shell.visualBackdropPreset = name
  })
  // The liked presets, to the views that draw MilkDrop, and again on every change.
  ipcMain.handle(CH.milkdropLikesGet, (e) =>
    fromShowcase(e) || fromVisualView(e) || fromVisualBackdrop(e) ? getLikes() : null
  )
  onLikesChange((likes) => {
    if (!shell) return
    for (const view of [shell.showcase, shell.visualView, shell.visualBackdrop]) {
      if (view && !view.webContents.isDestroyed())
        view.webContents.send(CH.milkdropLikesChanged, likes)
    }
  })
  ipcMain.handle(CH.visualizerGet, (e) =>
    fromShowcase(e) || fromVisualStrip(e) || fromVisualView(e) || fromVisualBackdrop(e)
      ? getVisualizer()
      : null
  )
  // The strip's band goes while the engine has stepped aside: it would have nothing to draw.
  onAudioStatusChange((status) => {
    if (shell) setAudioStopped(shell, status.state === 'stopped')
  })
  onDownloadButtonChange((state) => {
    if (shell) setDownloadButton(shell, state)
  })
  onVisualizerChange((config) => {
    if (!shell) return
    // The strip's view exists while the plugin has chosen a look for it, and the view of its own
    // can be opened only then.
    setVisualStrip(shell, config.strip !== null)
    setVisualViewAvailable(shell, config.view !== null)
    const backdropWas = shell.visualBackdropWanted
    setVisualBackdropWanted(shell, config.backdrop !== null)
    // The Background steps aside for it, and comes back after (`currentBackground`).
    if (backdropWas !== shell.visualBackdropWanted) applyLiveSettings()
    for (const view of [
      shell.showcase,
      shell.visualStrip,
      shell.visualView,
      shell.visualBackdrop
    ]) {
      if (view && !view.webContents.isDestroyed())
        view.webContents.send(CH.visualizerChanged, config)
    }
  })

  ipcMain.handle(CH.settingsSet, (e, key: unknown, value: unknown) => {
    if (!fromSettingsUi(e)) return null
    settings.set(key, value)
    applyLiveSettings()
    // Read the store AFTER applying, never before. `applyLiveSettings` -> `applyBlocking` is
    // allowed to correct a setting — it turns the ad blocker back off when the engine failed
    // to load — and broadcasting a snapshot taken beforehand would overwrite that correction
    // with the value the user just clicked, leaving a ticked checkbox over a blocker that is
    // doing nothing. That is the exact failure `applyBlocking` exists to prevent.
    const next = settings.getAll()
    broadcastSettings(next)
    return next
  })

  /*
   * The two buttons under Settings → Advanced. The settings view only, not our bar or the
   * overlays: each undoes the user's own choices and cannot be taken back, and it is the view
   * that asked them first.
   */
  const fromSettingsView = (e: Electron.IpcMainInvokeEvent): boolean =>
    Boolean(shell?.settings) && e.sender === shell?.settings?.webContents

  ipcMain.handle(CH.settingsReset, (e) => {
    if (!fromSettingsView(e)) return false
    settings.reset()
    applyLiveSettings()
    // After applying, for the same reason as the settingsSet handler above.
    broadcastSettings(settings.getAll())
    console.log('[settings] reset to defaults')
    return true
  })

  ipcMain.handle(CH.siteDataClear, (e) => {
    if (!shell || !fromSettingsView(e)) return false
    return clearSiteData(shell)
  })
  ipcMain.handle(CH.browserSessionImport, (e) => {
    // The settings view, or the welcome's sign-in step, which offers the same import.
    const fromWelcome = shell !== null && e.sender === shell.onboarding?.webContents
    if (!shell || !(fromSettingsView(e) || fromWelcome)) return null
    return chooseAndImportBrowserSession(shell)
  })
}

/**
 * Settings → Advanced → "Import browser sign-in": main shows the file dialog, so no path and no
 * cookie value ever reaches a renderer. Only the sign-in is taken (cookie-import.ts).
 */
async function chooseAndImportBrowserSession(target: Shell): Promise<BrowserSessionImport> {
  const { canceled, filePaths } = await dialog.showOpenDialog(target.window, {
    title: t('signInImport.dialog.title'),
    properties: ['openFile'],
    // Both export formats, and anything else: a filter of .json alone hid a cookies.txt export,
    // so choosing one did nothing at all (2026-11-19).
    filters: [
      { name: t('signInImport.dialog.exports'), extensions: ['json', 'txt'] },
      { name: t('signInImport.dialog.allFiles'), extensions: ['*'] }
    ]
  })
  const file = filePaths[0]
  if (canceled || !file) return { imported: 0, ignored: 0, error: '' }
  try {
    const result = await importSignIn(target.content.webContents.session, file)
    target.content.webContents.reload()
    return { ...result, error: '' }
  } catch (error) {
    // Our own problems are written for the settings row; anything else is the file system's.
    const message =
      error instanceof ImportProblem ? error.message : t('signInImport.cannotRead')
    if (!(error instanceof ImportProblem)) console.warn('[session-import] failed:', error)
    return { imported: 0, ignored: 0, error: message }
  }
}

/**
 * "Clear cache and site data": every cookie, all site storage and the HTTP cache, which signs the
 * user out of SoundCloud. The in-app form of deleting the profile folder, which cleared a "you
 * have been blocked" page on #97, without losing settings, plugins, the Last.fm connection or
 * Widevine (none of which are site data).
 *
 * SoundCloud's page is stopped first, by loading a blank one: still running, its scripts could
 * write back what is being cleared — DataDome's keeps its own cookie, the one most worth losing.
 * The page then opens again on the start page, signed out. Unless SoundCloud was not open
 * (Widevine not ready), which clearing must not change.
 */
async function clearSiteData(target: Shell): Promise<boolean> {
  const { webContents } = target.content
  const soundCloudOpen = widevine.state === 'ready' || widevine.state === 'skipped'

  let cleared = true
  try {
    if (soundCloudOpen) await webContents.loadURL('about:blank')
    await webContents.session.clearStorageData()
    await webContents.session.clearCache()
    console.log('[settings] cleared cache and site data')
  } catch (error) {
    cleared = false
    console.error('[settings] could not clear site data:', error)
  }

  if (soundCloudOpen && !webContents.isDestroyed()) {
    // Back would otherwise lead to the blank page, then to pages from before signing out. Run
    // ahead of window.ts's own listener, so the header's Back button reads the history after it
    // is cleared.
    webContents.prependOnceListener('did-navigate', () => webContents.navigationHistory.clear())
    loadSoundCloud(target, startUrl(settings.get('general.startupUrl')))
  }
  return cleared
}

/**
 * Follow the ad-blocker settings, and refuse to lie about them.
 *
 * If the engine could not load, the filter-list setting turns itself back off, so the
 * checkbox visibly unticks rather than claiming to block. A control that silently does
 * nothing is the exact failure the schema's `wired` flag exists to prevent.
 *
 * It only writes the store — it does not broadcast. Both callers re-read the store after
 * calling this and broadcast once, which is what makes the correction survive instead of
 * being overwritten by the snapshot the user's click produced.
 */
function applyBlocking(): void {
  if (SAFE_MODE) {
    // Off without touching the settings. The correction below would write `adBlocker: false`,
    // because safe mode never loaded the engine.
    setAudioAdBlocking(false)
    setBlockingEnabled(false)
    return
  }

  // Audio ads first, and unconditionally: this one needs no engine, so it is never turned
  // off on our own initiative the way the filter-list blocker below can be.
  setAudioAdBlocking(settings.get('advanced.blockAudioAds'))

  const wanted = settings.get('advanced.adBlocker')

  if (wanted && !isBlockerAvailable()) {
    setBlockingEnabled(false)
    settings.set('advanced.adBlocker', false)
    return
  }

  setBlockingEnabled(wanted)
}

/**
 * Tell every view we draw about a change in what is playing.
 *
 * All of them, whether or not they show it: a view that does not care simply never
 * subscribes, and keeping one rule means a new view gets it without anyone remembering to
 * add it here. It is cheap — a few short strings, at most once a second.
 */
function broadcastNowPlaying(nowPlaying: NowPlaying | null): void {
  if (!shell) return
  for (const view of [
    shell.header,
    shell.settings,
    shell.embedded,
    shell.player,
    shell.contextMenu,
    shell.status,
    shell.lyrics,
    shell.showcase,
    shell.visualView,
    shell.visualBackdrop
  ]) {
    if (view && !view.webContents.isDestroyed()) {
      view.webContents.send(CH.nowPlayingChanged, nowPlaying)
    }
  }
}

/** Run a change to a plugin and answer with every row, plus the reason if it failed. */
function pluginResult(change: () => void): PluginsResult {
  try {
    change()
    return { plugins: pluginViews(), error: '' }
  } catch (error) {
    return {
      plugins: pluginViews(),
      error: error instanceof Error ? error.message : String(error)
    }
  }
}

/** Plugin rows change on their own (a status line, a button), so the open panel is told. */
function broadcastPlugins(): void {
  // Settings, and the welcome's Last.fm step, which shows the plugin's own line and buttons.
  for (const view of [shell?.settings, shell?.onboarding]) {
    if (view && !view.webContents.isDestroyed()) {
      view.webContents.send(CH.pluginsChanged, pluginViews())
    }
  }
}

/** The settings panel is the one view that shows it, and only while it is open. */
function broadcastUpdateStatus(status: UpdateStatus): void {
  const view = shell?.settings
  if (view && !view.webContents.isDestroyed()) {
    view.webContents.send(CH.updateStatusChanged, status)
  }
}

function broadcastShortcutStatus(status: ShortcutStatus): void {
  const view = shell?.settings
  if (view && !view.webContents.isDestroyed()) {
    view.webContents.send(CH.shortcutStatusChanged, status)
  }
}

function broadcastPresenceStatus(status: PresenceStatus): void {
  const view = shell?.settings
  if (view && !view.webContents.isDestroyed()) {
    view.webContents.send(CH.presenceStatusChanged, status)
  }
}

/** Tell every one of our own renderers about a settings change. */
function broadcastSettings(next: Settings): void {
  if (!shell) return
  for (const view of [shell.header, shell.settings, shell.onboarding]) {
    if (view && !view.webContents.isDestroyed()) {
      view.webContents.send(CH.settingsChanged, next)
    }
  }
}

/**
 * Settings that take effect without a restart.
 *
 * `colorScheme` goes through `nativeTheme.themeSource`, which is what `prefers-color-scheme`
 * reports in every renderer we own. That means tokens.css needs no `data-theme` attribute
 * and no IPC of its own — the existing `@media (prefers-color-scheme: dark)` block just
 * starts following this setting. It reaches soundcloud.com too: `themeSource` rewrites
 * `prefers-color-scheme` for every web contents in the app, measured — a page loaded in
 * the content view reports `prefers-color-scheme: dark` the moment this is set to dark.
 */
/**
 * The CSS never leaves main — the panel only needs enough to draw a list, and shipping whole
 * stylesheets over IPC for every render would be waste.
 */
function themeSummaries(): ThemeSummary[] {
  return listThemes().map(
    ({
      id,
      name,
      author,
      version,
      description,
      builtIn,
      preview,
      overridesBuiltIn,
      mode,
      needsBackground
    }) => ({
      id,
      name,
      author,
      version,
      description,
      builtIn,
      preview,
      overridesBuiltIn,
      mode,
      needsBackground
    })
  )
}

/** The theme to apply: the setting, or none at all in safe mode. Read through here, never directly. */
function selectedTheme(): string {
  return SAFE_MODE ? NO_THEME : settings.get('appearance.theme')
}

/**
 * Whether the window should have glass under it: the Glass setting, unless this launch cannot
 * draw it. Safe mode turns it off like the theme (it also turns off hardware acceleration);
 * without hardware acceleration Chromium cannot hand the compositor see-through pixels, so the
 * window would only go dark.
 */
function glassWanted(): boolean {
  return HARDWARE_ACCELERATION && settings.get('appearance.glass') && glassAvailable()
}

/** Whether glass is under the window, or the first reason it is not (`describeGlassStatus`). */
function glassStatus(): GlassStatus {
  if (!settings.get('appearance.glass')) return 'off'
  if (SAFE_MODE) return 'safe-mode'
  if (!HARDWARE_ACCELERATION) {
    // Chromium reads the switch once, at launch: turned back on, it waits for a restart.
    return settings.get('advanced.hardwareAcceleration') ? 'restart' : 'no-acceleration'
  }
  if (!glassAvailable()) return 'not-built'
  return shell?.glass ? 'on' : 'refused'
}

/** The selected theme's `chrome` sections, into every view of ours that takes them. */
function applyChromeTheme(): void {
  const theme = findTheme(selectedTheme())
  // On glass, our bar is cleared to match SoundCloud's header beside it. Appended after the
  // theme's own sheet for the bar, so it wins over a theme's `--bsc-header-bg`. Only while glass
  // is really there (`shell.glass`), not merely wanted: where Windows refuses it, a cleared bar
  // showed the window's flat colour through a dark wash.
  const glass = shell?.glass ?? false
  setChromeTheme((kind) =>
    [
      theme ? chromeCssFor(theme.sections, kind) : '',
      glass && kind === 'header' ? glassHeaderCss() : ''
    ]
      .filter(Boolean)
      .join('\n')
  )
}

function applyLiveSettings(): void {
  // Discord presence belongs to the app rather than to a window, so it is applied before the
  // window check below.
  setPresenceOptions({
    enabled: settings.get('discord.enabled'),
    showWhenPaused: settings.get('discord.showWhenPaused')
  })
  // App-wide too. Before the updater starts this only records the choice.
  setAutoUpdate(settings.get('general.checkForUpdates'))
  // The shortcuts belong to the app as well: the ones that work from other apps outlive the window.
  applyShortcuts(settings.getAll())

  if (!shell) {
    applyChromeTheme()
    return
  }
  shell.content.webContents.setZoomFactor(settings.get('appearance.zoomFactor') / 100)
  nativeTheme.themeSource = settings.get('appearance.colorScheme')
  applyBlocking()
  // Called after the zoom above, deliberately: the overlay's height and the CSS space it
  // reserves are both derived from the current zoom factor.
  setContentAppearance(shell, {
    // Hiding the top bar until pointed at implies giving SoundCloud's header the window.
    hideMenuBar:
      settings.get('appearance.hideMenuBar') || settings.get('appearance.autoHideHeader'),
    autoHideHeader: settings.get('appearance.autoHideHeader'),
    fullWidth: settings.get('appearance.fullWidthLayout'),
    theme: selectedTheme(),
    minimalNavigation: settings.get('appearance.minimalNavigation'),
    background: backgroundOptions(),
    playerButtons: settings.get('appearance.playerButtons'),
    glass: glassWanted() ? glassTint(settings.get('appearance.glassTint')) : null
  })
  // The chosen picture travels in its own sheet, and only while it is the background.
  setContentPicture(shell, currentBackground() === 'picture' ? pictureDataUri() : '')
  // After setContentAppearance, which is what puts the glass under the window or takes it away.
  applyChromeTheme()
  notePagePicture()
}

/** Every theme's picture for the gallery, None's included (main/theme-pictures.ts). */
function currentThemePictures(): Record<string, string> {
  return themePictures([NO_THEME, ...listThemes().map((theme) => theme.id)])
}

/**
 * The page is wearing its theme: in a moment, take a picture of the whole window if it has none
 * of this CSS yet.
 * Only while the page itself is on screen as the theme draws it: not on glass (the picture would
 * show the glass, not the theme), not while the Visualizer is behind the page, which makes it
 * see-through and dark in the same way, not behind a page status, not in a hidden window.
 */
function notePagePicture(): void {
  const current = shell
  if (!current) return
  const id = selectedTheme()
  noteThemeOnPage({
    page: current.content.webContents,
    // The whole window: SoundCloud's page, and our bar over it while it shows.
    frame: () => {
      const { width, height } = current.window.getContentBounds()
      const views = [
        { contents: current.content.webContents, bounds: current.content.getBounds() }
      ]
      if (current.header.getVisible()) {
        views.push({ contents: current.header.webContents, bounds: current.header.getBounds() })
      }
      return { width, height, views }
    },
    id,
    css: id === NO_THEME ? '' : themeCss(id),
    canTake: () =>
      shell === current &&
      selectedTheme() === id &&
      !current.glass &&
      !current.visualBackdrop &&
      !(current.pageStatus && hidesPage(current.pageStatus)) &&
      current.window.isVisible() &&
      !current.window.isMinimized() &&
      isSoundCloudUrl(current.content.webContents.getURL()),
    onSaved: () => {
      const view = shell?.settings
      if (view && !view.webContents.isDestroyed()) {
        view.webContents.send(CH.themePicturesChanged, currentThemePictures())
      }
    }
  })
}

/**
 * What each shortcut in Settings → Shortcuts does (main/shortcuts.ts hears the keys). Each answers
 * whether it acted where the key was pressed, so a key that means nothing there reaches that view
 * as usual. `from` is null for a key pressed in another app.
 */
function shortcutActions(): Partial<Record<SettingKey, ShortcutAction>> {
  const playback =
    (action: Parameters<typeof pressPlayback>[0]): ShortcutAction =>
    () => {
      pressPlayback(action)
      return true
    }
  const volume =
    (action: Parameters<typeof changeVolume>[0]): ShortcutAction =>
    () => {
      void changeVolume(action)
      return true
    }
  /**
   * The page's keys act on SoundCloud's page from the bar, the page and the panels beside it, but
   * not from our own pages (Settings, the welcome), the showcase or the right-click menu, where
   * Ctrl+R or Alt+← would reach behind what the user is looking at.
   */
  const onPage =
    (act: (content: Electron.WebContents) => void): ShortcutAction =>
    (from) => {
      if (!shell || !from) return false
      const elsewhere = [shell.settings, shell.onboarding, shell.showcase, shell.contextMenu]
      if (elsewhere.some((view) => view?.webContents === from)) return false
      act(shell.content.webContents)
      return true
    }
  /** The zoom keys move the Zoom setting, so Settings and the next launch agree with the page. */
  const zoom = (next: (current: number) => number): ShortcutAction =>
    onPage(() => {
      settings.set('appearance.zoomFactor', next(settings.get('appearance.zoomFactor')))
      applyLiveSettings()
      broadcastSettings(settings.getAll())
    })

  return {
    'shortcuts.playPause': playback('playPause'),
    'shortcuts.nextTrack': playback('next'),
    'shortcuts.previousTrack': playback('previous'),
    'shortcuts.volumeUp': volume('up'),
    'shortcuts.volumeDown': volume('down'),
    'shortcuts.mute': volume('mute'),
    'shortcuts.reload': onPage((content) => content.reload()),
    'shortcuts.back': onPage((content) => {
      if (content.navigationHistory.canGoBack()) content.navigationHistory.goBack()
    }),
    'shortcuts.forward': onPage((content) => {
      if (content.navigationHistory.canGoForward()) content.navigationHistory.goForward()
    }),
    'shortcuts.zoomIn': zoom((current) => nextZoom(current, 'in')),
    'shortcuts.zoomOut': zoom((current) => nextZoom(current, 'out')),
    'shortcuts.zoomReset': zoom(() => 100),
    'shortcuts.backdropNextPreset': () => shell !== null && stepBackdropPreset(shell, 1),
    'shortcuts.backdropPreviousPreset': () => shell !== null && stepBackdropPreset(shell, -1),
    'shortcuts.backdropLikePreset': () => shell !== null && likeBackdropPreset(shell),
    'shortcuts.focusNext': (from) =>
      shell !== null && from !== null && moveFocusFrom(shell, from, false),
    'shortcuts.focusPrevious': (from) =>
      shell !== null && from !== null && moveFocusFrom(shell, from, true),
    // From anywhere in the window, and again to close it, as in VS Code, Slack and Discord.
    // Settings hears it itself while it has the keyboard, so it can fade out; the showcase covers
    // everything, so Settings would open unseen under it.
    'shortcuts.openSettings': (from) => {
      if (!shell || !from || shell.showcase || from === shell.settings?.webContents)
        return false
      toggleSettings(shell)
      return true
    }
    // Search settings is Settings' own: it hears its key itself.
  }
}

/** What the Background shows: the setting, unless the selected theme needs one (`@background`). */
function currentBackground(): 'none' | 'artwork' | 'picture' {
  // Glass is the background while it is on: a picture laid over it hid the glass, and its
  // full-window blur is the kind of see-through effect that smeared on scroll (2026-11-10).
  if (glassWanted()) return 'none'
  // The same while the Visualizer is drawn behind the page: a picture over it would hide it.
  if (getVisualizer().backdrop !== null) return 'none'
  const theme = findTheme(selectedTheme())
  return backgroundSource(
    settings.get('appearance.background'),
    theme?.needsBackground ?? false
  )
}

/** The Background settings as the page stylesheet wants them, or null for no background. */
function backgroundOptions(): BackgroundOptions | null {
  const source = currentBackground()
  if (source === 'none') return null
  return {
    source,
    blur: settings.get('appearance.backgroundBlur'),
    strength: settings.get('appearance.backgroundStrength')
  }
}
