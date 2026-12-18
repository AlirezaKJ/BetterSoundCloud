import { join } from 'node:path'
import { BaseWindow, WebContentsView, nativeTheme, screen } from 'electron'
import type { BrowserWindow, WebContents } from 'electron'
import windowStateKeeper from 'electron-window-state'
import { hardenSession, routeNewWindowsToBrowser } from './session'
import { attachDiagnostics } from './diagnostics'
import { attachBlocker } from './blocker'
import { isDev } from './env'
import {
  backgroundCss,
  buildContentCss,
  buildFrameCss,
  glassCss,
  glassFrameCss,
  headerHiddenCss,
  COMPACT_HEADER_WIDTH,
  FIT_HEADER_WIDTH,
  MIN_EMBED_WIDTH,
  pictureCss
} from './content-css'
import type { BackgroundOptions } from './content-css'
import { findTheme, minimalNavigationCss, NO_THEME, soundCloudPaletteCss } from './themes'
import { themeChromeView } from './chrome-theme'
import { setWindowGlass } from './window-glass'
import { setLyricsWanted } from './lyrics'
import { setVisualPlaceShown, setVisualViewLook } from './visualizer'
import { getLikes, toggleLikedPreset } from './milkdrop-likes'
import { stripAside } from '@shared/visualizer'
import { contentCssOf, coverCss } from '@shared/themes'
import { overlayTheme } from '@shared/page-theme'
import type { PageTheme } from '@shared/page-theme'
import { START_PAGE_URLS } from '@shared/start-page'
import { hidesPage } from '@shared/page-status'
import { HIDDEN, nextReveal } from '@shared/auto-hide'
import { pageMode } from '@shared/glass'
import type { RevealState } from '@shared/auto-hide'
import type { PageStatus } from '@shared/page-status'
import type { Identity } from '@shared/identity'
import type { ContextMenuRequest } from '@shared/context-menu'
import { CH } from '@shared/ipc'
import type { NavState, WindowState } from '@shared/ipc'
import type { DownloadButtonState } from '@shared/downloads'

export const HEADER_HEIGHT = 32

/** Where a load falls back to when it has nowhere better to go: SoundCloud's Home. */
export const START_URL = START_PAGE_URLS.discover

/**
 * How long to wait for our own chrome before showing the window anyway. A normal launch paints
 * the header well inside this; a broken one is shown before the user decides nothing happened
 * and launches again — which the single-instance lock turns into a silent no-op.
 */
const SHOW_TIMEOUT_MS = 3_000

/**
 * Our chrome is a separate view stacked above SoundCloud, never injected into it.
 *
 * This is the rule that makes the "never write into SoundCloud's DOM" contract
 * affordable rather than feature-destroying. v0.7.x put its window controls inside
 * SoundCloud's own `.header__navMenu` (plugins/SCI.js), so a class rename there became
 * an exception storm; here it is nothing at all.
 */
export type Shell = {
  window: BaseWindow
  header: WebContentsView
  content: WebContentsView
  /**
   * Created the first time the user opens settings, then kept. Null means closed.
   * Building it lazily keeps a renderer process out of startup for a panel most
   * launches never open.
   */
  settings: WebContentsView | null
  /** Where keyboard focus was when settings opened, so closing them hands it back there. */
  settingsOpener: WebContents | null
  /**
   * The first-run welcome (`renderer/onboarding`), while it is open: a page of ours under our
   * bar, like Settings, which opens above it. Null means closed.
   */
  onboarding: WebContentsView | null
  /**
   * The window buttons drawn over SoundCloud's own header. Exists only while the
   * BetterSoundCloud bar is hidden. See `setContentAppearance`.
   */
  embedded: WebContentsView | null
  /** True while the 32px bar is hidden and SoundCloud owns the whole window. */
  hideMenuBar: boolean
  /** Key returned by `insertCSS` for our page stylesheet, so it can be removed. */
  reservationKey: string | null
  /**
   * Whether SoundCloud's centred 1240px layout is overridden to fill the window. Held here
   * so the reload handler can re-apply it without window.ts needing to read settings.
   */
  fullWidthLayout: boolean
  /** Our buttons over the right end of SoundCloud's play controls, when the setting is on. */
  player: WebContentsView | null
  /**
   * The Visualizer's strip (§22): a transparent view floating just above SoundCloud's player bar,
   * drawing what is heard. Exists while the Visualizer plugin chose a look for it
   * (`setVisualStrip`); on screen only while a track is loaded and the page is up, and out of the
   * way whenever the pointer comes near (`stripAside`).
   */
  visualStrip: WebContentsView | null
  /** Whether the strip is in place now, so the page's room for it (`stripReserve`) agrees. */
  visualStripShowing: boolean
  /** Whether the strip has stepped aside for the pointer. */
  visualStripAside: boolean
  /** The pointer watcher's next look, while the strip is in place and the window focused. */
  visualStripTimer: ReturnType<typeof setTimeout> | null
  /** Whether SoundCloud has a track loaded, and so shows its player bar. */
  trackLoaded: boolean
  /** Whether the audio engine has stepped aside, so the strip has nothing to draw (§21). */
  audioStopped: boolean
  /**
   * The right-click menu: a transparent view covering the content area, created once by
   * `attachContextMenu` and hidden between uses so a menu appears the instant it is asked
   * for. Everything about it lives in context-menu.ts; this file only keeps it positioned.
   */
  contextMenu: WebContentsView | null
  /** The right-click the menu is open for, so main can act on it. Null while hidden. */
  contextMenuRequest: ContextMenuRequest | null
  /**
   * Our page-status view over the content area: what is going on while SoundCloud's page
   * cannot be shown. Exists only while it has something to say. See page-status.ts.
   */
  status: WebContentsView | null
  /**
   * The lyrics pane, docked at the right of SoundCloud's page between its header and play bar.
   * Exists only while open (`toggleLyrics`); what it shows comes from main/lyrics.ts.
   */
  lyrics: WebContentsView | null
  /**
   * The Visualizer's view of its own (§22): what is heard, over SoundCloud's page area between its
   * header and play bar. Exists only while open (`toggleVisualView`), and can be opened only while
   * the plugin chose a look for it (`visualViewAvailable`).
   */
  visualView: WebContentsView | null
  /** Whether the view of its own can be opened: its player-bar button shows exactly then. */
  visualViewAvailable: boolean
  /** The player bar's Download button: shown while a plugin offers it (main/plugins.ts). */
  downloadButton: DownloadButtonState
  /**
   * The Visualizer behind SoundCloud's page (§22, "Behind the page"): MilkDrop's light, its black
   * taken out, under the page that Glass makes see-through. The bottom view of the window, so the
   * page above it takes every click. Exists while the plugin chose it, glass or not
   * (`syncVisualBackdrop`); drawn while a track is loaded and nothing covers the page.
   */
  visualBackdrop: WebContentsView | null
  /** Whether the plugin chose a look behind the page, glass or not. */
  visualBackdropWanted: boolean
  /** Whether it is drawn now, so frames are sent to it. */
  visualBackdropDrawn: boolean
  /** The preset it shows now, as it last said; '' before its first. */
  visualBackdropPreset: string
  /**
   * The full-screen showcase: the playing track's artwork, title, progress and lyrics over the
   * whole screen. Exists only while open (`openShowcase`), and covers every other view.
   */
  showcase: WebContentsView | null
  /** Whether opening the showcase took the window full screen, so closing it gives that back. */
  showcaseLeavesFullScreen: boolean
  /** What that view is saying. Null while SoundCloud's page is showing normally. */
  pageStatus: PageStatus | null
  /**
   * SoundCloud's own light/dark setting, as last reported by the content preload. Held so an
   * overlay created after the page loaded can be told straight away rather than sitting in
   * the wrong colours until the user next flips the setting.
   */
  pageTheme: PageTheme
  /**
   * The selected theme's `@mode`, or null. A theme with a mode paints SoundCloud's bars for that
   * mode in either of SoundCloud's, so the overlays follow it instead (`overlayTheme`).
   */
  themeMode: PageTheme | null
  /**
   * Whether the embedded overlay is actually on screen. Distinct from `hideMenuBar`: the
   * setting can be on while the window is too narrow to honour it. The stylesheet's
   * reservation follows THIS, so the gap and the buttons can never disagree.
   */
  embeddedShowing: boolean
  /**
   * Whether SoundCloud's promo links are being hidden to free the width our buttons need.
   * Width-driven and temporary, unlike a theme doing the same thing by choice.
   */
  compactHeader: boolean
  /**
   * Whether their header is additionally being forced down to the viewport, below the width
   * at which it stops shrinking on its own.
   */
  fitHeader: boolean
  /** Selected theme id. Held here for the same reason as `fullWidthLayout`: the reload
   *  handler re-injects the stylesheet and needs to know what to put in it. */
  theme: string
  /** Whether the Minimal navigation switch is on. Held for the reload handler, like `theme`. */
  minimalNavigation: boolean
  /**
   * The user agent and languages every view's session gets. Kept so views created later —
   * settings, the overlays, the menu — are hardened with exactly the same identity.
   */
  identity: Identity
  /** Guards against two overlapping `applyContentCss` calls clobbering each other. */
  cssGeneration: number
  /**
   * The playing track's artwork, for themes' `--bsc-cover`, and the handle of the small
   * stylesheet that carries it. Kept apart from the main page stylesheet so a new track
   * replaces three lines, not the whole theme.
   */
  cover: string
  coverKey: string | null
  coverGeneration: number
  /** The Background setting: what goes behind the page, or null for nothing. */
  background: BackgroundOptions | null
  /**
   * Whether glass is actually under the window right now (the Glass setting, and the native layer
   * accepted it). The window, our bar and SoundCloud's view are see-through exactly while this is
   * true: see-through with nothing under them would show the desktop unblurred.
   */
  glass: boolean
  /** The tint glass was last given, so an unchanged settings write does not touch the layer. */
  glassTint: number | null
  /**
   * "Hide the top bar until you point at it": SoundCloud's header and our window buttons stay out
   * of sight until the pointer touches the window's top edge (`watchAutoHideHeader`).
   */
  autoHideHeader: boolean
  /** Whether the hidden header is showing right now. Meaningless while `autoHideHeader` is off. */
  headerRevealed: boolean
  /** The sheet that hides the header (`headerHiddenCss`) while it is hidden, like the cover's. */
  headerHiddenKey: string | null
  headerHiddenGeneration: number
  /** The pointer watcher while `autoHideHeader` is on and the window is focused. */
  autoHideTimer: ReturnType<typeof setTimeout> | null
  /**
   * Whether the window is focused, from its own `focus` and `blur` events. Not `isFocused()`:
   * just after the window came back to the front it could still answer false (measured
   * 2026-11-11), and the watcher, which starts on that `focus`, stopped again at once.
   */
  windowFocused: boolean
  /**
   * The chosen background picture as a `data:` URI, or '' — and its own small stylesheet, for
   * the same reason as the cover's: it is a few hundred kilobytes, inserted once per picture
   * rather than with every settings change.
   */
  picture: string
  pictureKey: string | null
  pictureGeneration: number
  /** Re-runs the view layout. Assigned in `createShell`; call it after changing a mode. */
  layout: () => void
}

/**
 * SoundCloud's header, measured on the live site: `position: fixed`, 46 CSS px tall,
 * `z-index: 1000`, background `#121212`, and it never hides on scroll. The z-index does
 * not matter to us — our view is a separate compositing layer, not a stacking context
 * inside their page.
 */
const SC_HEADER_HEIGHT = 46

/**
 * Window pixels reserved at the right end of SoundCloud's header: four 30px buttons and
 * their gaps (132px) plus a 52px gap on their left. The whole overlay is a drag region except
 * its buttons, so that gap is the window's grab handle between SoundCloud's last icon and ours:
 * at 12px it was too narrow to find (the user, 2026-11-10), and with SoundCloud's header hidden
 * until pointed at, it is the only bare bar left to drag by.
 *
 * The reservation and the overlay are deliberately the same number. If the reservation
 * were smaller, SoundCloud's own controls would slide underneath the transparent part of
 * our view — visible, but dead to clicks, which is worse than a gap.
 *
 * Drag comes from SoundCloud's header instead of from empty space here; see
 * `applyContentCss`.
 */
// macOS only needs the restore-bar button here; its native controls live on the left.
const EMBEDDED_WIDTH = process.platform === 'darwin' ? 50 : 184

/**
 * SoundCloud's play controls bar, and the strip we take at its right-hand end.
 *
 * Measured on the live page: the bar is 48 CSS px tall, and its right end holds like (40),
 * follow (40) and queue (24), finishing 16px short of the edge because
 * `.playControls__wrapper` already carries that much padding. Our two 30px buttons plus the
 * gap between them need 78; 92 keeps a comfortable margin and, as with the header, the
 * reservation must never be narrower than the overlay or their controls slide underneath a
 * transparent view — visible, but dead to clicks.
 */
const PLAY_CONTROLS_HEIGHT = 48

/**
 * The Visualizer's strip above SoundCloud's player bar, in window pixels; the page leaves this much
 * room at its end (in CSS pixels, divided by the zoom).
 */
export const VISUAL_STRIP_HEIGHT = 40
/** The player-bar buttons: two of them, lyrics and the showcase. */
const PLAYER_BUTTONS_WIDTH = 92
/**
 * One more, the Visualizer's view of its own while it can be opened, or Download while a plugin
 * offers it: a 30px button and its gap.
 */
const PLAYER_BUTTON_STEP = 34

/** The player-bar buttons' width now, which the reservation in SoundCloud's bar must match. */
function playerButtonsWidth(shell: Shell): number {
  return (
    PLAYER_BUTTONS_WIDTH +
    (shell.visualViewAvailable ? PLAYER_BUTTON_STEP : 0) +
    (shell.downloadButton.available ? PLAYER_BUTTON_STEP : 0)
  )
}

export function createShell(identity: Identity): Shell {
  // `fullScreen: false`: full screen is only ever the showcase's, which is gone on the next
  // launch. Left at the library's default, quitting with the showcase open relaunched the app
  // full screen with nothing in it but SoundCloud.
  const state = windowStateKeeper({ defaultWidth: 1366, defaultHeight: 768, fullScreen: false })

  const window = new BaseWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    // The same number as MIN_EMBED_WIDTH, whose doc comment asserts they are equal.
    minWidth: MIN_EMBED_WIDTH,
    minHeight: 600,
    frame: process.platform === 'darwin',
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 12, y: 9 } }
      : {}),
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#121212' : '#f2f2f2',
    title: 'BetterSoundCloud'
  })

  const header = new WebContentsView({
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/chrome.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  })

  const content = new WebContentsView({
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/content.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      nodeIntegrationInSubFrames: false,
      devTools: isDev
    }
  })

  // Take the session BY REFERENCE off the view. Never `session.defaultSession`, never a
  // partition string — see the note in session.ts.
  hardenSession(content.webContents.session, identity)
  hardenSession(header.webContents.session, identity)
  routeNewWindowsToBrowser(content.webContents)
  routeNewWindowsToBrowser(header.webContents)

  window.contentView.addChildView(content)
  window.contentView.addChildView(header)
  themeChromeView(header, 'header')

  const shell: Shell = {
    window,
    header,
    content,
    settings: null,
    settingsOpener: null,
    onboarding: null,
    embedded: null,
    player: null,
    visualStrip: null,
    visualStripShowing: false,
    visualStripAside: false,
    visualStripTimer: null,
    trackLoaded: false,
    audioStopped: false,
    contextMenu: null,
    contextMenuRequest: null,
    status: null,
    lyrics: null,
    visualView: null,
    visualViewAvailable: false,
    downloadButton: { available: false, busy: false },
    visualBackdrop: null,
    visualBackdropWanted: false,
    visualBackdropDrawn: false,
    visualBackdropPreset: '',
    showcase: null,
    showcaseLeavesFullScreen: false,
    pageStatus: null,
    pageTheme: 'dark',
    themeMode: null,
    embeddedShowing: false,
    compactHeader: false,
    fitHeader: false,
    hideMenuBar: false,
    reservationKey: null,
    cssGeneration: 0,
    cover: '',
    coverKey: null,
    coverGeneration: 0,
    background: null,
    glass: false,
    glassTint: null,
    autoHideHeader: false,
    headerRevealed: false,
    headerHiddenKey: null,
    headerHiddenGeneration: 0,
    autoHideTimer: null,
    windowFocused: window.isFocused(),
    picture: '',
    pictureKey: null,
    pictureGeneration: 0,
    fullWidthLayout: false,
    theme: NO_THEME,
    minimalNavigation: false,
    identity,
    layout: () => {}
  }

  const layout = (): void => {
    const { width, height } = window.getContentBounds()

    // This function is the ONLY place that decides how narrow is too narrow. Three booleans
    // come out of one width, and the stylesheet is re-injected below whenever any of them
    // flips — the CSS is not width-reactive on its own, deliberately. An earlier version put
    // the reservation behind a media query and kept a second, stricter JS threshold for the
    // overlay, and the band between the two was a bug in both directions: our buttons on top
    // of SoundCloud's controls at one width, a reserved gap with no buttons in it at another.
    //
    // `hideMenuBar` is the user's setting; `embeddedShows` is whether it can be honoured. Below
    // MIN_EMBED_WIDTH it cannot, so the setting stays on and the effect falls back to our own
    // bar, which carries the same buttons. Nothing is destroyed on the way through.
    //
    // A page status that covers SoundCloud's page counts as "no room" too. Their header is not
    // on screen then, so buttons drawn over it would float over our message instead, with no
    // drag region behind them. Our own bar takes over until the page is back.
    const cssWidth = pageCssWidth(shell)
    const pageHidden = shell.pageStatus !== null && hidesPage(shell.pageStatus)
    const embeddedShows = shell.hideMenuBar && cssWidth >= MIN_EMBED_WIDTH && !pageHidden
    const compactHeader = embeddedShows && cssWidth < COMPACT_HEADER_WIDTH
    const fitHeader = embeddedShows && cssWidth < FIT_HEADER_WIDTH
    const strip = embeddedShows ? 0 : HEADER_HEIGHT
    // Settings stands in for SoundCloud's page while it is open, and so does the first-run
    // welcome; our own bar is above either whatever the bar setting says, so the window can always
    // be moved and closed and the gear opens or closes Settings. The bar is laid over the page's
    // top edge rather than pushing the page down: moved, SoundCloud's page would jump under
    // Settings as it fades in and out.
    const ourPageOpen = shell.settings !== null || shell.onboarding !== null
    const barShows = !embeddedShows || ourPageOpen
    // The Visualizer's strip is wanted with SoundCloud's player bar, which shows while a track is
    // loaded, and goes with the page like the other overlays on SoundCloud's bars; drawn only
    // where it can be seen (the showcase covers it while open). It asks the engine for sound
    // while drawn, and it is in place only while the engine can give it: when the engine has
    // stepped aside, it would be an empty strip over the page. It goes on asking, though, so the
    // engine stays aside rather than retrying what failed (§21).
    const visualStripWanted = shell.visualStrip !== null && shell.trackLoaded && !pageHidden
    // Drawn only where it can be seen and is not the same thing twice: the showcase covers it, and
    // the view of its own already shows what it would.
    const visualStripDrawn =
      visualStripWanted && !shell.showcase && !shell.visualView && !ourPageOpen
    const visualStripShows = visualStripWanted && !shell.audioStopped
    const visualStripFlipped = visualStripShows !== shell.visualStripShowing
    shell.visualStripShowing = visualStripShows
    if (process.platform === 'darwin') {
      // Native buttons stay on the left in both header modes; their coordinates are
      // window pixels, even when SoundCloud's header is zoomed.
      const barHeight = barShows
        ? HEADER_HEIGHT
        : SC_HEADER_HEIGHT * content.webContents.getZoomFactor()
      window.setWindowButtonPosition({ x: 12, y: Math.round((barHeight - 14) / 2) })
    }

    // Hidden, not merely flattened to zero height.
    //
    // A zero-height view stops painting, but the page inside it keeps its own layout, and
    // Header.svelte declares `-webkit-app-region: drag` over a bar with a FIXED 32px height.
    // Chromium hands that draggable region to the window WITHOUT clipping it to the view's
    // bounds, so collapsing the view left a full-width 32px strip across the top of
    // SoundCloud that swallowed every mouse-down: their nav links and search box were dead
    // above y=32 and worked below it. Measured, not guessed — clicks at y<32 never reached
    // the document at all.
    //
    // `setVisible(false)` withdraws the region, and unlike removing the child view it keeps
    // the view parented with its renderer and IPC subscriptions alive, so toggling the bar
    // back is still instant and reloads nothing.
    header.setVisible(barShows)
    header.setBounds({ x: 0, y: 0, width, height: barShows ? HEADER_HEIGHT : 0 })
    content.setBounds({ x: 0, y: strip, width, height: height - strip })
    // Settings and the welcome only exist while open, so check before resizing them. Always
    // under our bar.
    if (shell.settings) fitBelowHeader(window, shell.settings, HEADER_HEIGHT)
    if (shell.onboarding) fitBelowHeader(window, shell.onboarding, HEADER_HEIGHT)
    // The menu view is attached after the shell is built, so it too can be absent here.
    if (shell.contextMenu) fitBelowHeader(window, shell.contextMenu, strip)
    // The page-status view covers exactly what SoundCloud's page does.
    if (shell.status) fitBelowHeader(window, shell.status, strip)
    if (shell.embedded) {
      // With the header hidden until pointed at, our window buttons hide and come back with it.
      // Under Settings or the welcome, our own bar has the window buttons.
      shell.embedded.setVisible(
        embeddedShows && !ourPageOpen && (!shell.autoHideHeader || shell.headerRevealed)
      )
      fitOverSoundCloudHeader(shell, embeddedShows)
    }
    // Both overlays, every layout. Dropping this line once was a real regression: the player
    // buttons are anchored to `width - 92` and `height - barHeight`, so after any resize they
    // sat over the wrong part of SoundCloud's play bar, covering their like/follow/queue
    // controls with a transparent view. Zoom was worse — `applyContentCss` recomputes the
    // reservation from the new zoom factor while nothing recomputed the overlay's height, so
    // the two disagreed by construction.
    if (shell.player) {
      // Hidden while the page is, for the same reason as the header overlay above.
      shell.player.setVisible(!pageHidden)
      fitOverPlayControls(shell)
    }
    // The pointer is watched only while the strip is in place and the window focused; when it is
    // not watched, the strip is not aside.
    const watchStrip = visualStripShows && visualStripDrawn && shell.windowFocused
    if (!watchStrip) shell.visualStripAside = false
    watchVisualStrip(shell, watchStrip)
    if (shell.visualStrip) {
      const visible = visualStripShows && visualStripDrawn && !shell.visualStripAside
      shell.visualStrip.setVisible(visible)
      // On the top edge of SoundCloud's bar, across the page; beside the lyrics pane, not under it.
      const barHeight = Math.round(PLAY_CONTROLS_HEIGHT * content.webContents.getZoomFactor())
      const bounds = {
        x: 0,
        y: height - barHeight - VISUAL_STRIP_HEIGHT,
        width: shell.lyrics ? width - lyricsPaneWidth(width) : width,
        height: VISUAL_STRIP_HEIGHT
      }
      shell.visualStrip.setBounds(bounds)
      // Like the player buttons': a view over somebody else's page is easier checked from a number.
      if (isDev) {
        const state = visible ? 'shown' : shell.visualStripAside ? 'aside' : 'hidden'
        console.log(`[visualizer] strip ${state} at ${JSON.stringify(bounds)}`)
      }
    }
    // The lyrics pane sits on SoundCloud's page, so it goes with the page too.
    if (shell.lyrics) {
      shell.lyrics.setVisible(!pageHidden)
      fitLyricsPane(shell, strip)
    }
    // The Visualizer's view of its own stands in for SoundCloud's page, so it goes with it too.
    if (shell.visualView) {
      shell.visualView.setVisible(!pageHidden)
      fitVisualView(shell, strip)
    }
    // Behind the page: SoundCloud's page area exactly, under it. Drawn while a track is loaded and
    // the page is there to be seen through, not under the showcase, Settings or the welcome.
    const backdropDrawn =
      shell.visualBackdrop !== null &&
      shell.trackLoaded &&
      !pageHidden &&
      !shell.showcase &&
      !ourPageOpen
    shell.visualBackdropDrawn = backdropDrawn
    // The engine keeps listening for it while Settings, the welcome or the showcase covers it,
    // though nothing is drawn then. Stopping and starting the engine moves SoundCloud's sound
    // about 0.1 s and back (§21), and opening Settings over the page skipped the music each time
    // (seen 2026-12-02). Only a page that is gone, or no track, lets it stop.
    const backdropListening = shell.visualBackdrop !== null && shell.trackLoaded && !pageHidden
    if (shell.visualBackdrop) {
      shell.visualBackdrop.setVisible(backdropDrawn)
      shell.visualBackdrop.setBounds({ x: 0, y: strip, width, height: height - strip })
    }
    const visualViewDrawn =
      shell.visualView !== null && !pageHidden && !shell.showcase && !ourPageOpen
    // The showcase covers everything, our own bar included.
    if (shell.showcase) shell.showcase.setBounds({ x: 0, y: 0, width, height })

    // The page makes room for the strip, and stops when it goes. The engine listens for it only
    // while it is drawn; this is a no-op unless that changed.
    if (visualStripFlipped) void applyContentCss(shell, shell.fullWidthLayout, shell.theme)
    setVisualPlaceShown('strip', visualStripDrawn)
    setVisualPlaceShown('view', visualViewDrawn)
    setVisualPlaceShown('backdrop', backdropListening)

    // Only when it actually flips — crossing the width is rare, and re-injecting on every
    // resize tick would rebuild the whole stylesheet dozens of times during a drag.
    // Only when one of them actually flips — crossing a width is rare, and re-injecting on
    // every resize tick would rebuild the whole stylesheet dozens of times during a drag.
    if (
      embeddedShows !== shell.embeddedShowing ||
      compactHeader !== shell.compactHeader ||
      fitHeader !== shell.fitHeader
    ) {
      const embeddedFlipped = embeddedShows !== shell.embeddedShowing
      shell.embeddedShowing = embeddedShows
      shell.compactHeader = compactHeader
      shell.fitHeader = fitHeader
      void applyContentCss(shell, shell.fullWidthLayout, shell.theme)
      // The header hides until pointed at only while it is the window's top bar. Decided here,
      // where that is known: turning the setting on from the default runs before this layout
      // has given SoundCloud's header the window, and the header stayed on screen, without its
      // window buttons, until the pointer had touched the top edge once (2026-11-11).
      if (embeddedFlipped) void applyHeaderHidden(shell)
    }
  }
  shell.layout = layout
  layout()
  window.on('resize', layout)

  void header.webContents.loadURL(rendererUrl('header'))
  // SoundCloud is NOT loaded here. Its page may only load once Widevine is registered, which on
  // a first launch can take a while, and the window should not wait for that — index.ts calls
  // `loadSoundCloud` when it is ready.

  wireStateEvents(shell)

  // Not dev-gated: the listener is the only thing that can filter a request, and it
  // must exist in production for the setting to do anything.
  attachBlocker(shell)

  if (isDev) {
    enableDevToolsShortcut(header, content)
    attachDiagnostics(content)
  }

  showWhenChromeIsReady(window, header)

  // electron-window-state is typed against BrowserWindow, but it only calls getBounds,
  // isMaximized, isFullScreen and on(), all of which BaseWindow has. The cast is safe;
  // there is no BaseWindow-aware version of the package.
  state.manage(window as unknown as BrowserWindow)

  return shell
}

/**
 * Start SoundCloud in the content view, on `url`: index.ts works it out from the "On startup,
 * open" setting (start-page.ts). Only once Widevine is ready — see index.ts.
 */
export function loadSoundCloud(shell: Shell, url: string): void {
  // The promise rejects when the load fails; page-status.ts handles that from `did-fail-load`.
  shell.content.webContents.loadURL(url).catch(() => undefined)
}

/**
 * Show the window once our header has painted, so nobody sees an unpainted frame — but never
 * wait on it forever.
 *
 * BaseWindow has no `ready-to-show` (that is a BrowserWindow event), so this used to be a bare
 * `once('did-finish-load', show)`, the only call to `window.show()` in the app. When the header
 * never finished — a file missing from a broken install, an asar integrity failure, a renderer
 * crash before first paint — the process ran on invisibly, holding the single-instance lock,
 * and only Task Manager could end it. A window with a blank strip is a bug report; an invisible
 * one is "the app does nothing".
 */
function showWhenChromeIsReady(window: BaseWindow, header: WebContentsView): void {
  let shown = false
  const show = (problem: string): void => {
    if (shown) return
    shown = true
    clearTimeout(timer)
    if (problem) console.error(`[window] showing without our header: ${problem}`)
    if (!window.isDestroyed()) window.show()
  }

  const timer = setTimeout(
    () => show(`it had not loaded after ${SHOW_TIMEOUT_MS}ms`),
    SHOW_TIMEOUT_MS
  )
  header.webContents.once('did-finish-load', () => show(''))
  header.webContents.once('did-fail-load', (_event, code, error) =>
    show(`it failed to load (${code} ${error})`)
  )
  header.webContents.once('render-process-gone', (_event, details) =>
    show(`its renderer ended (${details.reason})`)
  )
}

/**
 * Show or hide the settings panel.
 *
 * The panel is its own `WebContentsView` covering the content area, stacked above
 * SoundCloud and below nothing. Opening it does not navigate, reload or pause the
 * SoundCloud view — that keeps playing underneath.
 *
 * Why a separate view rather than markup in the header: the header is 32px and is a
 * window drag region, so growing it to full height would make the whole panel draggable.
 * A separate view also cannot be reached by anything running on soundcloud.com.
 */
export function toggleSettings(shell: Shell): void {
  if (shell.settings) {
    closeSettings(shell)
    return
  }

  // The bar's Settings button, the window buttons over SoundCloud's header, the welcome (Ctrl+,
  // from it), or the page (the right-click menu's Settings lands here, its own view already gone).
  shell.settingsOpener =
    [shell.header, shell.embedded, shell.onboarding, shell.content].find((v) =>
      v?.webContents.isFocused()
    )?.webContents ?? null

  const view = new WebContentsView({
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/chrome.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  })

  hardenSession(view.webContents.session, shell.identity)
  routeNewWindowsToBrowser(view.webContents)

  // Transparent so the panel can animate itself in over a dimmed SoundCloud rather than
  // the whole view snapping in as an opaque rectangle. A native view's bounds cannot be
  // tweened smoothly, so all the motion happens in CSS inside the page.
  view.setBackgroundColor('#00000000')

  shell.settings = view
  shell.window.contentView.addChildView(view)
  themeChromeView(view, 'settings')
  // layout() places it, and brings our own bar back above it while it is open. Deciding either
  // here as well would be a second place deciding "is our bar showing", the fault the
  // narrow-window work removed.
  shell.layout()

  if (isDev) enableDevToolsShortcut(view)

  void view.webContents.loadURL(rendererUrl('settings'))

  // Focus it so Escape and Tab reach the panel without the user clicking first. The
  // renderer owns Escape, because it also has to play the exit animation before the view
  // is destroyed.
  view.webContents.once('did-finish-load', () => view.webContents.focus())
}

export function closeSettings(shell: Shell): void {
  const view = shell.settings
  if (!view) return

  const hadFocus = !view.webContents.isDestroyed() && view.webContents.isFocused()
  const opener = shell.settingsOpener
  shell.settings = null
  shell.settingsOpener = null
  shell.window.contentView.removeChildView(view)
  // Our bar goes again if SoundCloud's header had it, and the window buttons over that header
  // come back, before focus is handed back to them.
  shell.layout()
  // Destroy rather than keep it hidden: a settings panel is opened rarely and briefly,
  // so holding a renderer process for the rest of the session is the wrong trade.
  view.webContents.close()

  // Keyboard focus was in the panel just removed. Hand it back to where it came from (that view
  // remembers which control it was), or to the page, so the next key lands somewhere.
  if (hadFocus && shell.window.isFocused()) {
    const back = opener && !opener.isDestroyed() ? opener : shell.content.webContents
    back.focus()
  }
}

/**
 * Open the first-run welcome (`renderer/onboarding`): on a profile's first launch, and from
 * Settings → About. A page of ours below our bar, like Settings, which opens above it. It sets
 * real settings as it goes, through the same IPC as Settings, so closing it keeps what was chosen.
 */
export function openOnboarding(shell: Shell): void {
  if (shell.onboarding) {
    shell.onboarding.webContents.focus()
    return
  }
  const view = new WebContentsView({
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/chrome.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  })
  hardenSession(view.webContents.session, shell.identity)
  routeNewWindowsToBrowser(view.webContents)
  // Opaque, in the page's own colour: on a first launch it is the first thing painted, and a
  // transparent view would show SoundCloud's page (or nothing) until it does.
  view.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#121212' : '#f2f2f2')

  shell.onboarding = view
  const views = shell.window.contentView
  views.addChildView(view)
  // Settings and the right-click menu stay above it.
  for (const above of [shell.settings, shell.contextMenu]) if (above) views.addChildView(above)
  // A page of ours, like Settings: it follows a theme's colours for our panels.
  themeChromeView(view, 'settings')
  shell.layout()
  if (isDev) enableDevToolsShortcut(view)
  void view.webContents.loadURL(rendererUrl('onboarding'))
  // Focused, so Enter and the arrow keys work at once; never while Settings has the keyboard.
  view.webContents.once('did-finish-load', () => {
    if (shell.onboarding === view && !shell.settings) view.webContents.focus()
  })
}

/** Close the welcome, giving the keyboard to SoundCloud's page. */
export function closeOnboarding(shell: Shell): void {
  const view = shell.onboarding
  if (!view) return
  const hadFocus = !view.webContents.isDestroyed() && view.webContents.isFocused()
  shell.onboarding = null
  shell.window.contentView.removeChildView(view)
  shell.layout()
  view.webContents.close()
  if (hadFocus && shell.window.isFocused()) shell.content.webContents.focus()
}

/*
 * ── Window controls drawn inside SoundCloud's header ───────────────────────────────
 *
 * v0.7.x produced this look by inserting <li> elements into SoundCloud's React-managed
 * header and overwriting innerHTML on live nodes. That is what broke on every SoundCloud
 * release, and when a selector went stale it threw once a second forever.
 *
 * The same pixels, without the DOM: a small transparent WebContentsView composited over
 * their header, plus one CSS-only rule that reserves the space it sits in. SoundCloud's
 * document is never touched — `insertCSS` adds a stylesheet, not a node.
 *
 * When the reservation rule stops matching, our buttons overlap SoundCloud's own controls.
 * That is cosmetic and recoverable; nothing throws, nothing loops, and the window buttons
 * still work. The difference between those two failure modes is the whole reason this is
 * allowed under the safety contract.
 */

/** Position the overlay over the right end of SoundCloud's header. */
/**
 * The page's own width in CSS pixels, which is what every layout decision here is about.
 *
 * Not the window's width: the page is zoomable and these overlay views are not, so an 800px
 * window at 150% zoom is a 533 CSS px page.
 */
function pageCssWidth(shell: Shell): number {
  const { width } = shell.window.getContentBounds()
  return width / shell.content.webContents.getZoomFactor()
}

function fitOverSoundCloudHeader(shell: Shell, showing: boolean): void {
  const view = shell.embedded
  if (!view) return

  const { width } = shell.window.getContentBounds()
  // The content view is zoomable, so SoundCloud's 46 CSS px header occupies 46 * zoom
  // window pixels. Our overlay is not zoomed, so it has to follow.
  const zoom = shell.content.webContents.getZoomFactor()

  view.setBounds({
    x: Math.round(width - EMBEDDED_WIDTH),
    y: showing ? 0 : HEADER_HEIGHT,
    width: EMBEDDED_WIDTH,
    height: Math.round(SC_HEADER_HEIGHT * zoom)
  })
}

/**
 * Push the current appearance into SoundCloud's page as one stylesheet.
 *
 * Re-applied on every load because `insertCSS` lasts for the life of one document, not
 * the session. The rules themselves live in content-css.ts, which is pure and tested;
 * this function only decides what to pass it and owns the handle for removing it again.
 */
async function applyContentCss(shell: Shell, fullWidth: boolean, theme: string): Promise<void> {
  const { webContents } = shell.content

  // Two calls can be in flight at once — `setContentAppearance` triggers one, and a resize
  // that crosses the width threshold triggers another. Both await, so without this the older
  // call could insert its stylesheet after the newer one and win.
  const generation = ++shell.cssGeneration
  if (webContents.isDestroyed()) return

  // The new stylesheet goes in BEFORE the old one comes out. Removing first left a frame with
  // no stylesheet at all, so every theme switch, theme save and narrow-window step flashed
  // SoundCloud's own look.
  const previous = shell.reservationKey

  // Reserved space is measured in window pixels, but the rule lands inside a page that
  // may be zoomed, so convert before writing it.
  const zoom = webContents.getZoomFactor()
  // `embeddedShowing`, not `embedded`: the view exists whenever the setting is on, but it is
  // only on screen when the window is wide enough. Reserving for a hidden overlay is the gap
  // with no buttons in it.
  const reserve = shell.embeddedShowing ? Math.round(EMBEDDED_WIDTH / zoom) : null
  const playerReserve = shell.player ? Math.round(playerButtonsWidth(shell) / zoom) : null
  const stripReserve = shell.visualStripShowing ? Math.round(VISUAL_STRIP_HEIGHT / zoom) : null
  const compactHeader = shell.compactHeader
  const fitHeader = shell.fitHeader

  // Read once: the theme's page CSS, and SoundCloud's palette for the mode it was made for —
  // or dark on glass, which is always dark (`pageMode`).
  const selected = theme === NO_THEME ? null : findTheme(theme)
  const mode = pageMode(seeThrough(shell), selected?.mode ?? null)

  const key = await webContents
    .insertCSS(
      buildContentCss({
        fullWidth,
        reserve,
        nativeControlsReserve: process.platform === 'darwin' ? Math.ceil(80 / zoom) : 0,
        palette: mode ? soundCloudPaletteCss(mode) : '',
        theme: selected ? contentCssOf(selected.sections) : '',
        minimalNavigation: shell.minimalNavigation ? minimalNavigationCss() : '',
        background: shell.background ? backgroundCss(shell.background) : '',
        autoHideHeader: shell.autoHideHeader,
        glass: seeThrough(shell) ? glassCss() : '',
        playerReserve,
        stripReserve,
        compactHeader,
        fitHeader
      })
    )
    .catch(() => null)

  if (generation !== shell.cssGeneration) {
    // A newer call owns the stylesheet now; drop ours rather than leaking it.
    if (key) void webContents.removeInsertedCSS(key).catch(() => undefined)
    return
  }
  shell.reservationKey = key
  if (previous) await webContents.removeInsertedCSS(previous).catch(() => undefined)
  // SoundCloud's newer pages live in an iframe that the sheet above never reaches.
  sendFrameCss(shell)
}

/**
 * The stylesheet for SoundCloud's `/n/` iframe (shared/frames.ts), to the page's preload, which
 * puts it into that frame (`watchStyledFrame` in preload/content.ts). Sent after every change to
 * the page's own sheet, and when the preload asks on load.
 */
export function sendFrameCss(shell: Shell): void {
  const { webContents } = shell.content
  if (webContents.isDestroyed()) return
  const selected = shell.theme === NO_THEME ? null : findTheme(shell.theme)
  // The frame's palette follows the page's: dark whenever the page is see-through.
  const mode = pageMode(seeThrough(shell), selected?.mode ?? null)
  const css = buildFrameCss({
    palette: mode ? soundCloudPaletteCss(mode) : '',
    theme: selected ? contentCssOf(selected.sections) : '',
    glass: seeThrough(shell) ? glassFrameCss() : ''
  })
  webContents.send(CH.frameCss, css)
}

/**
 * Tell themes what is playing: `--bsc-cover` becomes the track's artwork. Called when the
 * artwork changes, which is once per track, not once per clock tick.
 */
export function setContentCover(shell: Shell, artwork: string): void {
  if (artwork === shell.cover) return
  shell.cover = artwork
  void applyCover(shell)
}

async function applyCover(shell: Shell): Promise<void> {
  const { webContents } = shell.content
  const generation = ++shell.coverGeneration
  if (webContents.isDestroyed()) return
  const previous = shell.coverKey
  const key = await webContents.insertCSS(coverCss(shell.cover)).catch(() => null)
  if (generation !== shell.coverGeneration) {
    if (key) void webContents.removeInsertedCSS(key).catch(() => undefined)
    return
  }
  shell.coverKey = key
  if (previous) await webContents.removeInsertedCSS(previous).catch(() => undefined)
}

/**
 * The background picture changed (or was switched on or off): replace its sheet. '' removes it,
 * so a picture nobody is looking at does not sit in the page's memory.
 */
export function setContentPicture(shell: Shell, dataUri: string): void {
  if (dataUri === shell.picture) return
  shell.picture = dataUri
  void applyPicture(shell)
}

async function applyPicture(shell: Shell): Promise<void> {
  const { webContents } = shell.content
  const generation = ++shell.pictureGeneration
  if (webContents.isDestroyed()) return
  const previous = shell.pictureKey
  const key = shell.picture
    ? await webContents.insertCSS(pictureCss(shell.picture)).catch(() => null)
    : null
  if (generation !== shell.pictureGeneration) {
    if (key) void webContents.removeInsertedCSS(key).catch(() => undefined)
    return
  }
  shell.pictureKey = key
  if (previous) await webContents.removeInsertedCSS(previous).catch(() => undefined)
}

/**
 * Apply both page-appearance settings together.
 *
 * One entry point rather than two, because the overlay and the stylesheet have to agree:
 * the reservation rule only belongs in the page while the overlay actually exists, and
 * both depend on the current zoom factor. Safe to call repeatedly with the same values —
 * `applyLiveSettings` calls it on every settings change.
 */
export function setContentAppearance(
  shell: Shell,
  options: {
    hideMenuBar: boolean
    fullWidth: boolean
    theme: string
    minimalNavigation: boolean
    background: BackgroundOptions | null
    playerButtons: boolean
    /** The glass tint (0xAARRGGBB, `glassTint`) while the Glass setting is on, else null. */
    glass: number | null
    /** "Hide the top bar until you point at it". */
    autoHideHeader: boolean
  }
): void {
  setGlass(shell, options.glass)
  setAutoHideHeader(shell, options.autoHideHeader)
  shell.fullWidthLayout = options.fullWidth
  shell.theme = options.theme
  shell.minimalNavigation = options.minimalNavigation
  shell.background = options.background
  shell.hideMenuBar = options.hideMenuBar
  // After setGlass above: on glass, SoundCloud's bars are dark whatever its own setting says,
  // so the window buttons and player buttons drawn on them must be too.
  setThemeMode(
    shell,
    pageMode(
      seeThrough(shell),
      options.theme === NO_THEME ? null : (findTheme(options.theme)?.mode ?? null)
    )
  )

  // The embedded bar exists exactly while our own bar is hidden — it carries the only
  // way back, so the two states are one thing, not two settings that could disagree.
  setEmbedded(shell, options.hideMenuBar)
  setPlayerButtons(shell, options.playerButtons)
  shell.layout()
  void applyContentCss(shell, options.fullWidth, options.theme)
}

/**
 * Put glass under the window, change its tint, or take it away — and make the window, our bar and
 * SoundCloud's view see-through only while it is there. The page stylesheet follows `shell.glass`
 * (`applyContentCss`, called right after this by `setContentAppearance`).
 *
 * The overlays and the settings panel are see-through already. The lyrics pane and the showcase
 * are not, on purpose: they sit over SoundCloud's page, not over the glass.
 */
/**
 * Rebuild the glass from scratch: the layer, the opt-in and the see-through background colours.
 * Going full screen and back (the showcase does) leaves the window with neither — measured
 * 2026-11-10: after the showcase closed, the glass was black and scrolling smeared stale frames
 * over the page, since nothing valid was under it any more. A no-op while Glass is off.
 */
function refreshGlass(shell: Shell): void {
  const tint = shell.glassTint
  if (!shell.glass || tint === null || shell.window.isDestroyed()) return
  setWindowGlass(shell.window, null)
  shell.glass = setWindowGlass(shell.window, tint)
  setSeeThroughColours(shell)
  for (const view of [shell.header, shell.content]) {
    if (!view.webContents.isDestroyed()) view.webContents.invalidate()
  }
}

/**
 * Whether SoundCloud's page is see-through: on glass, and while the Visualizer is drawn behind it
 * (§22, "Behind the page"), glass or not. The page's own stylesheet then clears its big surfaces
 * and keeps SoundCloud's dark palette (`glassCss`, `pageMode`), as Glass always has.
 */
function seeThrough(shell: Shell): boolean {
  return shell.glass || shell.visualBackdrop !== null
}

/**
 * The window's and our views' own colours under the page. On glass everything is clear, down to
 * the glass. Without it, while the Visualizer is behind the page, SoundCloud's view is clear and
 * the window is SoundCloud's dark page colour: a plain dark ground for MilkDrop's light, under a
 * page that is dark whatever SoundCloud's setting (`pageMode`). Otherwise, as the app's scheme is.
 */
function setSeeThroughColours(shell: Shell): void {
  const solid = nativeTheme.shouldUseDarkColors ? '#121212' : '#f2f2f2'
  const clear = '#00000000'
  shell.window.setBackgroundColor(
    shell.glass ? clear : shell.visualBackdrop ? '#121212' : solid
  )
  if (!shell.header.webContents.isDestroyed())
    shell.header.setBackgroundColor(shell.glass ? clear : solid)
  if (!shell.content.webContents.isDestroyed())
    shell.content.setBackgroundColor(seeThrough(shell) ? clear : solid)
}

function setGlass(shell: Shell, tint: number | null): void {
  if (tint === shell.glassTint && shell.glass === (tint !== null)) return
  shell.glassTint = tint
  shell.glass = setWindowGlass(shell.window, tint)
  setSeeThroughColours(shell)
}

/*
 * ── The top bar, hidden until pointed at ─────────────────────────────────────────────────────
 *
 * A browser's compact mode: SoundCloud's header (which is the window's top bar while ours is
 * hidden) slides out of sight, and comes back when the pointer touches the top edge of the window.
 * Main watches the pointer, because the window buttons are a view of their own that the page's
 * CSS cannot reach; this is polling in our own process, never on SoundCloud's origin (§14), and
 * only while the window is focused and the setting is on: the watcher stops when the window
 * loses focus, minimised or in the tray included, and the window's `focus` starts it again
 * (`resumeAutoHideHeader`). Keyboard focus inside the header keeps it on screen by CSS alone
 * (`headerHiddenCss`), so typing in SoundCloud's search box never chases it away.
 */

/** How often the pointer is looked at while the header is hidden until pointed at. */
const AUTO_HIDE_POLL_MS = 60

function setAutoHideHeader(shell: Shell, on: boolean): void {
  if (on === shell.autoHideHeader) return
  shell.autoHideHeader = on
  if (shell.autoHideTimer) clearTimeout(shell.autoHideTimer)
  shell.autoHideTimer = null
  // Hidden from the start; off, it is simply shown.
  shell.headerRevealed = false
  if (on && shell.windowFocused) watchAutoHideHeader(shell, HIDDEN)
  void applyHeaderHidden(shell)
  shell.layout()
}

/**
 * Look at the pointer, act on `nextReveal`, and look again in a moment — a timeout that re-arms
 * itself, never an interval (eslint holds main to that too), stopped by `setAutoHideHeader` and
 * by the window's `blur` (`pauseAutoHideHeader`).
 */
function watchAutoHideHeader(shell: Shell, state: RevealState): void {
  shell.autoHideTimer = setTimeout(() => {
    shell.autoHideTimer = null
    const { window } = shell
    if (window.isDestroyed() || !shell.autoHideHeader) return
    let next: RevealState
    if (!shell.embeddedShowing) {
      // While our own bar shows instead (a narrow window, a page status), nothing is hidden.
      next = { revealed: true, awaySince: 0 }
    } else {
      const bounds = window.getContentBounds()
      const pointer = screen.getCursorScreenPoint()
      next = nextReveal(state, {
        x: pointer.x - bounds.x,
        y: pointer.y - bounds.y,
        width: bounds.width,
        headerHeight: SC_HEADER_HEIGHT * shell.content.webContents.getZoomFactor(),
        focused: shell.windowFocused,
        now: Date.now()
      })
    }
    setHeaderRevealed(shell, next.revealed)
    watchAutoHideHeader(shell, next)
  }, AUTO_HIDE_POLL_MS)
}

/** The window came to the front: watch the pointer again, if the setting is on and nothing does. */
function resumeAutoHideHeader(shell: Shell): void {
  shell.windowFocused = true
  if (shell.autoHideHeader && !shell.autoHideTimer) watchAutoHideHeader(shell, HIDDEN)
}

/**
 * The window went to the back — another app in front, minimised, or in the tray: nobody is
 * pointing at our top edge. Hide the header and stop looking until it is focused again.
 */
function pauseAutoHideHeader(shell: Shell): void {
  shell.windowFocused = false
  if (shell.autoHideTimer) clearTimeout(shell.autoHideTimer)
  shell.autoHideTimer = null
  if (shell.autoHideHeader) setHeaderRevealed(shell, false)
}

function setHeaderRevealed(shell: Shell, revealed: boolean): void {
  if (revealed === shell.headerRevealed) return
  shell.headerRevealed = revealed
  void applyHeaderHidden(shell)
  shell.layout()
}

/** Put the header-hiding sheet in, or take it out. Like `applyCover`: newest call wins. */
async function applyHeaderHidden(shell: Shell): Promise<void> {
  const { webContents } = shell.content
  const generation = ++shell.headerHiddenGeneration
  if (webContents.isDestroyed()) return
  const previous = shell.headerHiddenKey
  const hidden = shell.autoHideHeader && !shell.headerRevealed && shell.embeddedShowing
  const key = hidden
    ? await webContents.insertCSS(headerHiddenCss(seeThrough(shell))).catch(() => null)
    : null
  if (generation !== shell.headerHiddenGeneration) {
    if (key) void webContents.removeInsertedCSS(key).catch(() => undefined)
    return
  }
  shell.headerHiddenKey = key
  if (previous) await webContents.removeInsertedCSS(previous).catch(() => undefined)
}

function setEmbedded(shell: Shell, enabled: boolean): void {
  if (enabled === !!shell.embedded) return

  if (!enabled) {
    const view = shell.embedded
    shell.embedded = null
    if (view) {
      shell.window.contentView.removeChildView(view)
      view.webContents.close()
    }
    return
  }

  const view = new WebContentsView({
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/chrome.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  })

  hardenSession(view.webContents.session, shell.identity)
  routeNewWindowsToBrowser(view.webContents)
  // Transparent, so SoundCloud's own header shows through behind the glyphs and the two
  // read as a single bar.
  view.setBackgroundColor('#00000000')

  shell.embedded = view
  shell.window.contentView.addChildView(view)
  // Position and visibility are `layout()`'s job — it is called immediately after this, and
  // it owns the "is there room for the overlay" decision. Placing the view here as well would
  // mean two places deciding, which is how the two got out of step in the first place.
  sendPageThemeOnLoad(shell, view)

  void view.webContents.loadURL(rendererUrl('embedded'))
}

/**
 * Position our buttons over the right end of SoundCloud's play controls.
 *
 * Anchored to the bottom of the window rather than the top: the play bar is the last 48 CSS
 * px of the content view, and the content view runs to the window's bottom edge whether or
 * not our own bar is showing. Height follows the zoom factor for the same reason the header
 * overlay's does — SoundCloud's 48 CSS px is 48 * zoom window pixels, and this view is not
 * zoomed.
 */
function fitOverPlayControls(shell: Shell): void {
  const view = shell.player
  if (!view) return

  const { width, height } = shell.window.getContentBounds()
  const zoom = shell.content.webContents.getZoomFactor()
  const barHeight = Math.round(PLAY_CONTROLS_HEIGHT * zoom)

  const buttonsWidth = playerButtonsWidth(shell)
  const bounds = {
    x: Math.round(width - buttonsWidth),
    y: height - barHeight,
    width: buttonsWidth,
    height: barHeight
  }
  view.setBounds(bounds)

  // A new overlay over somebody else's bar is exactly the kind of thing that is easier to
  // check from a number than from a screenshot.
  if (isDev) console.log('[player] buttons at ' + JSON.stringify(bounds))
}

/**
 * Create or destroy the play-control buttons.
 *
 * Deliberately a separate switch from `setEmbedded`. The header overlay exists exactly while
 * our own bar is hidden — the two are one state, because that overlay carries the only way
 * back. These buttons are not part of that: they are their own setting, and they stay put
 * whether the BetterSoundCloud bar is showing or not.
 */
function setPlayerButtons(shell: Shell, enabled: boolean): void {
  if (enabled === !!shell.player) return

  if (!enabled) {
    const view = shell.player
    shell.player = null
    if (view) {
      shell.window.contentView.removeChildView(view)
      view.webContents.close()
    }
    return
  }

  const view = new WebContentsView({
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/chrome.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  })

  hardenSession(view.webContents.session, shell.identity)
  routeNewWindowsToBrowser(view.webContents)
  // Transparent, so SoundCloud's player bar shows through behind the glyphs.
  view.setBackgroundColor('#00000000')

  shell.player = view
  shell.window.contentView.addChildView(view)
  fitOverPlayControls(shell)
  sendPageThemeOnLoad(shell, view)
  view.webContents.once('did-finish-load', () => {
    sendLyricsShown(shell)
    sendVisualViewState(shell)
    sendDownloadButton(shell)
  })

  void view.webContents.loadURL(rendererUrl('player'))
}

/*
 * ── The Visualizer's strip ─────────────────────────────────────────────────────────────────
 *
 * Bars floating just above SoundCloud's player bar, drawing what is heard (§22): a transparent
 * view over the bottom of the page, which leaves room for it at its end (`stripCss`). What is
 * under a view of ours cannot be clicked, and the queue and the volume slider open upward from the
 * bar, right under it, so it steps aside whenever the pointer comes near (`stripAside` in
 * shared/visualizer.ts): main looks at the pointer, as it does for the hidden header, only while
 * the strip is in place and the window focused. This is polling in our own process, never on
 * SoundCloud's origin (§14).
 */

/** How often the pointer is looked at while the strip is in place. */
const STRIP_POINTER_POLL_MS = 60

/**
 * Start or stop looking at the pointer for the strip. Called from `layout()` with whether it should
 * be watched; each look re-arms a timeout (never an interval) and lays out again only when the
 * strip steps aside or comes back.
 */
function watchVisualStrip(shell: Shell, watch: boolean): void {
  if (!watch) {
    if (shell.visualStripTimer) clearTimeout(shell.visualStripTimer)
    shell.visualStripTimer = null
    return
  }
  if (shell.visualStripTimer) return
  shell.visualStripTimer = setTimeout(() => {
    shell.visualStripTimer = null
    const { window } = shell
    if (window.isDestroyed()) return
    const bounds = window.getContentBounds()
    const pointer = screen.getCursorScreenPoint()
    const zoom = shell.content.webContents.getZoomFactor()
    const aside = stripAside(
      shell.visualStripAside,
      { x: pointer.x - bounds.x, y: pointer.y - bounds.y },
      {
        width: bounds.width,
        height: bounds.height,
        stripTop: bounds.height - Math.round(PLAY_CONTROLS_HEIGHT * zoom) - VISUAL_STRIP_HEIGHT,
        zoom
      }
    )
    if (aside !== shell.visualStripAside) {
      shell.visualStripAside = aside
      shell.layout()
    }
    // Look again, unless that layout decided the strip is no longer watched.
    if (shell.visualStripShowing && shell.windowFocused && !shell.visualStripTimer) {
      watchVisualStrip(shell, true)
    }
  }, STRIP_POINTER_POLL_MS)
}

/** The Visualizer plugin chose a look for the strip, or none: make its view, or close it. */
export function setVisualStrip(shell: Shell, enabled: boolean): void {
  if (enabled === !!shell.visualStrip) return

  if (!enabled) {
    const view = shell.visualStrip
    shell.visualStrip = null
    if (view) {
      shell.window.contentView.removeChildView(view)
      view.webContents.close()
    }
    shell.layout()
    return
  }

  const view = new WebContentsView({
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/chrome.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  })
  hardenSession(view.webContents.session, shell.identity)
  routeNewWindowsToBrowser(view.webContents)
  // Transparent, so SoundCloud's own bar shows through around the bars.
  view.setBackgroundColor('#00000000')
  view.setVisible(false)

  shell.visualStrip = view
  const views = shell.window.contentView
  views.addChildView(view)
  // Under everything that floats over the page: a page status (a hang is a dialog over the page),
  // the settings panel, the right-click menu and the showcase stay on top.
  for (const above of [
    shell.status,
    shell.onboarding,
    shell.settings,
    shell.contextMenu,
    shell.showcase
  ]) {
    if (above) views.addChildView(above)
  }
  sendPageThemeOnLoad(shell, view)
  shell.layout()

  if (isDev) enableDevToolsShortcut(view)
  void view.webContents.loadURL(rendererUrl('visual-strip'))
}

/** The plugin chose a look behind the page, or dropped it. */
export function setVisualBackdropWanted(shell: Shell, wanted: boolean): void {
  if (wanted === shell.visualBackdropWanted) return
  shell.visualBackdropWanted = wanted
  syncVisualBackdrop(shell)
}

/**
 * Make or remove the view behind the page. While it exists the page is see-through
 * (`seeThrough`), glass or not, so taking it in or out re-dresses the page: its colours, its
 * stylesheet and the overlays' dark or light.
 */
function syncVisualBackdrop(shell: Shell): void {
  const want = shell.visualBackdropWanted
  if (want === !!shell.visualBackdrop) return
  makeOrRemoveVisualBackdrop(shell, want)
  setSeeThroughColours(shell)
  const selected = shell.theme === NO_THEME ? null : findTheme(shell.theme)
  setThemeMode(shell, pageMode(seeThrough(shell), selected?.mode ?? null))
  void applyContentCss(shell, shell.fullWidthLayout, shell.theme)
  void applyHeaderHidden(shell)
}

function makeOrRemoveVisualBackdrop(shell: Shell, want: boolean): void {
  if (!want) {
    const view = shell.visualBackdrop
    shell.visualBackdrop = null
    if (view) {
      shell.window.contentView.removeChildView(view)
      view.webContents.close()
    }
    shell.layout()
    return
  }

  const view = new WebContentsView({
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/chrome.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  })
  hardenSession(view.webContents.session, shell.identity)
  routeNewWindowsToBrowser(view.webContents)
  // Transparent: what is not MilkDrop's light is the glass under the window.
  view.setBackgroundColor('#00000000')
  view.setVisible(false)
  shell.visualBackdrop = view
  // The bottom of the window, under SoundCloud's page: the page takes every click and scroll.
  shell.window.contentView.addChildView(view, 0)
  shell.layout()

  if (isDev) enableDevToolsShortcut(view)
  void view.webContents.loadURL(rendererUrl('visual-backdrop'))
}

/**
 * Move MilkDrop behind the page on (+1) or back (-1) a preset. Only while it is drawn there: it
 * answers false otherwise, so a shortcut's key goes on to the view it was pressed in.
 */
export function stepBackdropPreset(shell: Shell, by: 1 | -1): boolean {
  const view = shell.visualBackdrop
  if (!view || !shell.visualBackdropDrawn || view.webContents.isDestroyed()) return false
  view.webContents.send(CH.visualBackdropStep, by)
  return true
}

/** Whether the preset showing behind the page is liked, for the menu's words. */
export function backdropPresetLiked(shell: Shell): boolean {
  return shell.visualBackdropPreset !== '' && getLikes().includes(shell.visualBackdropPreset)
}

/**
 * Like the preset showing behind the page, or unlike it: from its shortcut or the right-click menu.
 * Only while it is drawn and has shown one; false otherwise, so the key goes on to its view.
 */
export function likeBackdropPreset(shell: Shell): boolean {
  if (!shell.visualBackdropDrawn || !shell.visualBackdropPreset) return false
  toggleLikedPreset(shell.visualBackdropPreset)
  return true
}

/** Whether SoundCloud has a track loaded, from now-playing: its player bar shows exactly then. */
export function setTrackLoaded(shell: Shell, loaded: boolean): void {
  if (loaded === shell.trackLoaded) return
  shell.trackLoaded = loaded
  shell.layout()
}

/**
 * Whether the audio engine has stepped aside (§21): the strip's band goes while it has, and comes
 * back once it runs again.
 *
 * Laid out on the next turn, not now: the engine can stop while `layout()` is asking it to start
 * (safe mode refuses at once), and a layout inside a layout would re-apply SoundCloud's
 * stylesheet twice over, out of order.
 */
export function setAudioStopped(shell: Shell, stopped: boolean): void {
  if (stopped === shell.audioStopped) return
  shell.audioStopped = stopped
  setImmediate(() => {
    if (!shell.window.isDestroyed()) shell.layout()
  })
}

/*
 * ── The Visualizer's view of its own ───────────────────────────────────────────────────────
 *
 * What is heard, over SoundCloud's page area between its header and play bar (§22), on a colour
 * from the artwork like the showcase. SoundCloud's header and play bar stay usable around it, and
 * the lyrics pane beside it. Opened from its player-bar button or the right-click menu, only while
 * the plugin chose a look for it; Escape or its close button closes it.
 */

export function toggleVisualView(shell: Shell): void {
  if (shell.visualView) closeVisualView(shell)
  else openVisualView(shell)
}

function openVisualView(shell: Shell): void {
  if (!shell.visualViewAvailable) return
  const view = new WebContentsView({
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/chrome.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  })
  hardenSession(view.webContents.session, shell.identity)
  routeNewWindowsToBrowser(view.webContents)
  // Dark Shell Grey, its colour before it knows the artwork's, as the showcase's.
  view.setBackgroundColor('#121212')

  shell.visualView = view
  const views = shell.window.contentView
  views.addChildView(view)
  // A page status (a hang asks over the page), the settings panel, the right-click menu and the
  // showcase stay above it.
  for (const above of [
    shell.status,
    shell.onboarding,
    shell.settings,
    shell.contextMenu,
    shell.showcase
  ]) {
    if (above) views.addChildView(above)
  }
  shell.layout()

  if (isDev) enableDevToolsShortcut(view)
  void view.webContents.loadURL(rendererUrl('visual-view'))
  // Focused, so Escape and the arrow keys work straight away.
  view.webContents.once('did-finish-load', () => {
    if (!view.webContents.isDestroyed()) view.webContents.focus()
  })
  sendVisualViewState(shell)
}

export function closeVisualView(shell: Shell): void {
  const view = shell.visualView
  if (!view) return
  shell.visualView = null
  shell.window.contentView.removeChildView(view)
  // Destroyed rather than hidden, like the lyrics pane: its state lives in main. The look tried
  // in it goes with it; the next one opens on the plugin's.
  view.webContents.close()
  setVisualViewLook(null)
  sendVisualViewState(shell)
  shell.layout()
  // Back to SoundCloud, so the keyboard works there again without a click.
  if (!shell.content.webContents.isDestroyed()) shell.content.webContents.focus()
}

/**
 * Whether the plugin chose a look for the view of its own. Its player-bar button comes and goes
 * with it, so the buttons' reserved width does too; with no look, an open view closes.
 */
export function setVisualViewAvailable(shell: Shell, available: boolean): void {
  if (available === shell.visualViewAvailable) return
  shell.visualViewAvailable = available
  if (!available) closeVisualView(shell)
  void applyContentCss(shell, shell.fullWidthLayout, shell.theme)
  shell.layout()
  sendVisualViewState(shell)
}

/**
 * Whether the player bar shows Download, and whether it is busy. Its coming and going changes the
 * buttons' reserved width, like the Visualizer's button.
 */
export function setDownloadButton(shell: Shell, state: DownloadButtonState): void {
  const widthChanged = state.available !== shell.downloadButton.available
  shell.downloadButton = { ...state }
  if (widthChanged) {
    void applyContentCss(shell, shell.fullWidthLayout, shell.theme)
    shell.layout()
  }
  sendDownloadButton(shell)
}

function sendDownloadButton(shell: Shell): void {
  const view = shell.player
  if (view && !view.webContents.isDestroyed()) {
    view.webContents.send(CH.downloadButtonState, shell.downloadButton)
  }
}

/** Under SoundCloud's header, above its play bar, beside the lyrics pane while that is open. */
function fitVisualView(shell: Shell, strip: number): void {
  const view = shell.visualView
  if (!view) return
  const { width, height } = shell.window.getContentBounds()
  const zoom = shell.content.webContents.getZoomFactor()
  const top = strip + Math.round(SC_HEADER_HEIGHT * zoom)
  const bottom = Math.round(PLAY_CONTROLS_HEIGHT * zoom)
  view.setBounds({
    x: 0,
    y: top,
    width: shell.lyrics ? width - lyricsPaneWidth(width) : width,
    height: Math.max(0, height - top - bottom)
  })
}

/** Tell the player-bar buttons whether the view can be opened and whether it is open. */
function sendVisualViewState(shell: Shell): void {
  const view = shell.player
  if (view && !view.webContents.isDestroyed()) {
    view.webContents.send(CH.visualViewState, {
      available: shell.visualViewAvailable,
      open: shell.visualView !== null
    })
  }
}

/*
 * ── The lyrics pane ────────────────────────────────────────────────────────────────────────
 *
 * Docked at the right of SoundCloud's page, from under its header to above its play bar, so the
 * page stays usable beside it and the player stays reachable below. Opaque and flat: it does not
 * float or take over input, so it has no shadow and no scrim (DESIGN.md "Lyrics pane").
 */

/** The pane's width in window pixels: a column of lines, not a page. */
export const LYRICS_WIDTH = 360

/** Never more than two fifths of a narrow window, so SoundCloud keeps the larger share. */
function lyricsPaneWidth(windowWidth: number): number {
  return Math.round(Math.min(LYRICS_WIDTH, windowWidth * 0.4))
}

export function toggleLyrics(shell: Shell): void {
  if (shell.lyrics) closeLyrics(shell)
  else openLyrics(shell)
}

function openLyrics(shell: Shell): void {
  const view = new WebContentsView({
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/chrome.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  })
  hardenSession(view.webContents.session, shell.identity)
  routeNewWindowsToBrowser(view.webContents)
  // The pane's own colour while its page loads, so it does not flash white in the dark.
  view.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#121212' : '#f2f2f2')

  shell.lyrics = view
  const views = shell.window.contentView
  views.addChildView(view)
  // Adding a view puts it on top; the settings panel and the right-click menu must stay above
  // the pane, and adding a view that is already there only moves it to the top.
  for (const above of [shell.onboarding, shell.settings, shell.contextMenu]) {
    if (above) views.addChildView(above)
  }
  themeChromeView(view, 'lyrics')
  shell.layout()

  if (isDev) enableDevToolsShortcut(view)
  void view.webContents.loadURL(rendererUrl('lyrics'))
  // Focused, so Escape closes it straight away, as it does the settings panel.
  view.webContents.once('did-finish-load', () => {
    if (!view.webContents.isDestroyed()) view.webContents.focus()
  })
  setLyricsWanted('pane', true)
  sendLyricsShown(shell)
}

export function closeLyrics(shell: Shell): void {
  const view = shell.lyrics
  if (!view) return
  shell.lyrics = null
  shell.window.contentView.removeChildView(view)
  // Destroyed rather than hidden, like settings: opened now and then, and a renderer held for
  // the rest of the session is the wrong trade. Its state lives in main.
  view.webContents.close()
  setLyricsWanted('pane', false)
  sendLyricsShown(shell)
  // The strip and the view of its own stopped at the pane; they take the width back.
  shell.layout()
  // Back to SoundCloud, so the keyboard works there again without a click.
  if (!shell.content.webContents.isDestroyed()) shell.content.webContents.focus()
}

/** Under SoundCloud's header, above its play bar, at the right edge. Both bars follow the zoom. */
function fitLyricsPane(shell: Shell, strip: number): void {
  const view = shell.lyrics
  if (!view) return
  const { width, height } = shell.window.getContentBounds()
  const zoom = shell.content.webContents.getZoomFactor()
  const top = strip + Math.round(SC_HEADER_HEIGHT * zoom)
  const bottom = Math.round(PLAY_CONTROLS_HEIGHT * zoom)
  const paneWidth = lyricsPaneWidth(width)
  view.setBounds({
    x: width - paneWidth,
    y: top,
    width: paneWidth,
    height: Math.max(0, height - top - bottom)
  })
}

/*
 * ── The full-screen showcase ───────────────────────────────────────────────────────────────
 *
 * The playing track as a record sleeve: its artwork, title, progress and the line being sung,
 * on one flat colour taken from the artwork (DESIGN.md "Showcase"). It covers the whole window,
 * which goes full screen with it, so it is the one thing on the display. SoundCloud's page keeps
 * playing underneath; nothing about it changes.
 */

export function openShowcase(shell: Shell): void {
  if (shell.showcase) {
    shell.showcase.webContents.focus()
    return
  }
  const view = new WebContentsView({
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/chrome.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  })
  hardenSession(view.webContents.session, shell.identity)
  routeNewWindowsToBrowser(view.webContents)
  // Dark Shell Grey, the showcase's colour before it knows the artwork's.
  view.setBackgroundColor('#121212')

  shell.showcase = view
  // Added last, so it is on top of every other view.
  shell.window.contentView.addChildView(view)
  // Only leave full screen on close if this is what entered it.
  shell.showcaseLeavesFullScreen = !shell.window.isFullScreen()
  if (shell.showcaseLeavesFullScreen) shell.window.setFullScreen(true)
  shell.layout()

  if (isDev) enableDevToolsShortcut(view)
  void view.webContents.loadURL(rendererUrl('showcase'))
  // Focused, so Escape leaves straight away.
  view.webContents.once('did-finish-load', () => {
    if (!view.webContents.isDestroyed()) view.webContents.focus()
  })
  setLyricsWanted('showcase', true)
  // The plugin's visualizer, if it chose one for here, listens only while this is on screen.
  setVisualPlaceShown('showcase', true)
}

export function closeShowcase(shell: Shell): void {
  const view = shell.showcase
  if (!view) return
  shell.showcase = null
  shell.window.contentView.removeChildView(view)
  // Destroyed rather than hidden, like the pane: its state lives in main.
  view.webContents.close()
  setLyricsWanted('showcase', false)
  setVisualPlaceShown('showcase', false)
  if (shell.showcaseLeavesFullScreen && shell.window.isFullScreen()) {
    shell.window.setFullScreen(false)
  }
  shell.showcaseLeavesFullScreen = false
  shell.layout()
  // Back to SoundCloud, so the keyboard works there again without a click.
  if (!shell.content.webContents.isDestroyed()) shell.content.webContents.focus()
}

/** Tell the player-bar buttons whether the pane is open, so the lyrics button shows it. */
function sendLyricsShown(shell: Shell): void {
  const view = shell.player
  if (view && !view.webContents.isDestroyed()) {
    view.webContents.send(CH.lyricsShown, shell.lyrics !== null)
  }
}

/**
 * Give a freshly created overlay the current page theme once it can receive it.
 *
 * `once('did-finish-load')` rather than sending immediately: the view is created and the
 * message would be sent before its renderer exists to hear it, and the overlay would then
 * stay in the default colours until SoundCloud's theme next changed — which for most users
 * is never.
 */
function sendPageThemeOnLoad(shell: Shell, view: WebContentsView): void {
  view.webContents.once('did-finish-load', () => {
    if (!view.webContents.isDestroyed()) {
      view.webContents.send(CH.pageThemeChanged, overlayTheme(shell.pageTheme, shell.themeMode))
    }
  })
}

/**
 * SoundCloud's own light/dark choice, as the content preload reported it. The overlays drawn on
 * top of their page follow it — unless the selected theme has a `@mode`, which wins.
 *
 * Only the overlays: our own header and settings panel are our surfaces and follow the
 * user's `appearance.colorScheme`, not SoundCloud's.
 */
export function setPageTheme(shell: Shell, theme: PageTheme): void {
  if (isDev && theme !== shell.pageTheme) console.log(`[theme] SoundCloud page is ${theme}`)
  const before = overlayTheme(shell.pageTheme, shell.themeMode)
  shell.pageTheme = theme
  sendOverlayTheme(shell, before)
}

/** The selected theme's `@mode` changed (or the theme did): the overlays may need new colours. */
function setThemeMode(shell: Shell, mode: PageTheme | null): void {
  if (mode === shell.themeMode) return
  const before = overlayTheme(shell.pageTheme, shell.themeMode)
  shell.themeMode = mode
  sendOverlayTheme(shell, before)
}

/** Tell the overlays their colours, if they changed from `before`. */
function sendOverlayTheme(shell: Shell, before: PageTheme): void {
  const now = overlayTheme(shell.pageTheme, shell.themeMode)
  if (now === before) return
  if (isDev && shell.themeMode) console.log(`[theme] overlays follow the theme: ${now}`)
  for (const view of [shell.embedded, shell.player, shell.visualStrip]) {
    if (view && !view.webContents.isDestroyed()) {
      view.webContents.send(CH.pageThemeChanged, now)
    }
  }
}

/** The settings panel and the right-click menu occupy exactly the area the content view does. */
export function fitBelowHeader(window: BaseWindow, view: WebContentsView, top: number): void {
  const { width, height } = window.getContentBounds()
  view.setBounds({ x: 0, y: top, width, height: height - top })
}

function wireStateEvents(shell: Shell): void {
  const { window, header, content } = shell
  const sendNav = (): void => {
    const state: NavState = {
      canGoBack: content.webContents.navigationHistory.canGoBack(),
      canGoForward: content.webContents.navigationHistory.canGoForward(),
      // The main frame only: SoundCloud's page loads frames of its own (the sign-in box, embeds)
      // that are not "the page is loading" to the person looking at it.
      loading: content.webContents.isLoadingMainFrame()
    }
    if (!header.webContents.isDestroyed()) header.webContents.send(CH.navStateChanged, state)
  }

  const sendWindow = (): void => {
    const state: WindowState = {
      maximized: window.isMaximized(),
      focused: window.isFocused()
    }
    for (const view of [header, shell.embedded]) {
      if (view && !view.webContents.isDestroyed()) {
        view.webContents.send(CH.windowStateChanged, state)
      }
    }
  }

  content.webContents.on('did-finish-load', () => {
    // Re-apply both sheets to the new document. The saved keys are NOT cleared first: a sheet
    // inserted while the page was still loading already belongs to this document, and clearing
    // its key orphaned it for good — the startup theme then stayed on the page under every theme
    // chosen after it (measured, 2026-10-27). Removing a key the document no longer has is a no-op.
    void applyContentCss(shell, shell.fullWidthLayout, shell.theme)
    void applyCover(shell)
    void applyPicture(shell)
    void applyHeaderHidden(shell)
  })

  content.webContents.on('did-navigate', sendNav)
  content.webContents.on('did-navigate-in-page', sendNav)
  // SoundCloud's `/n/` iframe follows the page around: moving between pages inside the app
  // navigates or replaces it, and a new document in it starts without our sheet (a track opened
  // from a playlist stayed solid while the same track loaded directly was dressed, 2026-11-10).
  // Every frame navigation, in-page ones included, has the preload dress it again. They are rare.
  content.webContents.on('did-frame-navigate', () => sendFrameCss(shell))
  content.webContents.on('did-navigate-in-page', () => sendFrameCss(shell))
  content.webContents.on('did-frame-finish-load', () => sendFrameCss(shell))
  // Reload turns into Stop while the page loads, and back: the bar's only sign that anything
  // is happening, in a frameless window that has no spinner of its own.
  content.webContents.on('did-start-loading', sendNav)
  content.webContents.on('did-stop-loading', sendNav)
  header.webContents.on('did-finish-load', () => {
    sendNav()
    sendWindow()
  })

  window.on('maximize', sendWindow)
  window.on('unmaximize', sendWindow)
  // Full screen is the showcase's, so leaving it any other way (macOS's green button, say)
  // leaves the showcase too, rather than stranding it in a window.
  window.on('leave-full-screen', () => {
    if (shell.showcase) closeShowcase(shell)
    // Once now and once after Windows has finished its own transition, which can undo the first.
    refreshGlass(shell)
    setTimeout(() => refreshGlass(shell), 300)
  })
  window.on('enter-full-screen', () => refreshGlass(shell))
  window.on('focus', sendWindow)
  window.on('focus', () => resumeAutoHideHeader(shell))
  // The strip's pointer watcher runs only while the window is focused; layout() starts and stops it.
  window.on('focus', () => shell.layout())
  window.on('blur', sendWindow)
  window.on('blur', () => pauseAutoHideHeader(shell))
  window.on('blur', () => shell.layout())

  // A failed load, a crash and a hang are page-status.ts's: it tells the user, not the console.
}

/**
 * Dev builds only: F12, or Ctrl/Cmd+Shift+I, opens DevTools for the view under the
 * cursor. The window is frameless and has no menu, so without this there is no way in.
 *
 * This uses `before-input-event` rather than `globalShortcut` on purpose. Global
 * shortcuts are system-wide and fire even when the app is not focused — v0.7.x
 * registered the media keys that way and never released them, so it held them for its
 * whole process lifetime (`main.js:174-192`).
 */
export function enableDevToolsShortcut(...views: WebContentsView[]): void {
  for (const view of views) {
    view.webContents.on('before-input-event', (_event, input) => {
      if (input.type !== 'keyDown') return

      const f12 = input.key === 'F12'
      const inspect = (input.control || input.meta) && input.shift && input.key === 'I'

      if (f12 || inspect) view.webContents.openDevTools({ mode: 'detach' })
    })
  }
}

export function rendererUrl(
  entry:
    | 'header'
    | 'settings'
    | 'onboarding'
    | 'embedded'
    | 'player'
    | 'context-menu'
    | 'status'
    | 'lyrics'
    | 'showcase'
    | 'visual-strip'
    | 'visual-view'
    | 'visual-backdrop'
    | 'audio'
): string {
  const devServer = process.env['ELECTRON_RENDERER_URL']
  return devServer
    ? `${devServer}/${entry}/index.html`
    : `file://${join(import.meta.dirname, `../renderer/${entry}/index.html`)}`
}
