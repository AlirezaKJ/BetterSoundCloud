import { EventEmitter } from 'node:events'
import { describe, it, expect, vi } from 'vitest'
import { CH } from '@shared/ipc'
import type * as IdentityModule from '@shared/identity'

const mocks = vi.hoisted(() => {
  return {
    handleAudioReport: vi.fn(),
    handleVisualFrame: vi.fn(),
    setVisualViewLook: vi.fn(),
    audioView: { id: 'the audio engine view' },
    createShell: vi.fn(),
    loadSoundCloud: vi.fn(),
    createTray: vi.fn(),
    attachContextMenu: vi.fn(),
    setContentAppearance: vi.fn(),
    settingsReset: vi.fn(),
    ipcOn: vi.fn(),
    ipcHandle: vi.fn()
  }
})

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    app: Object.assign(new EventEmitter(), {
      setName: vi.fn(),
      // Called on Windows only, so it must exist for these tests to run there too.
      setAppUserModelId: vi.fn(),
      setPath: vi.fn(),
      getPath: () => '/tmp',
      // The values measured on the development machine, so the identity test below
      // exercises the real language rules.
      getLocale: () => 'en-US',
      getPreferredSystemLanguages: () => ['en-AU', 'en-US', 'fa'],
      requestSingleInstanceLock: () => true,
      whenReady: () => Promise.resolve(),
      quit: vi.fn()
    }),
    components: { whenReady: () => Promise.resolve() },
    ipcMain: { on: mocks.ipcOn, handle: mocks.ipcHandle },
    dialog: { showErrorBox: vi.fn() },
    nativeTheme: {}
  }
})
// Only the user agent is faked. The language rules are pure and run for real.
vi.mock('@shared/identity', async (importOriginal) => ({
  ...(await importOriginal<typeof IdentityModule>()),
  buildUserAgent: () => 'test',
  leaksAppIdentity: () => false
}))
vi.mock('./window', () => ({
  rendererUrl: (entry: string) => `file:///renderer/${entry}/index.html`,
  createShell: mocks.createShell,
  loadSoundCloud: mocks.loadSoundCloud,
  toggleSettings: vi.fn(),
  closeSettings: vi.fn(),
  openOnboarding: vi.fn(),
  closeOnboarding: vi.fn(),
  setContentAppearance: mocks.setContentAppearance,
  setPageTheme: vi.fn(),
  setContentCover: vi.fn(),
  setContentPicture: vi.fn(),
  toggleLyrics: vi.fn(),
  closeLyrics: vi.fn(),
  openShowcase: vi.fn(),
  closeShowcase: vi.fn(),
  setVisualStrip: vi.fn(),
  setTrackLoaded: vi.fn(),
  setAudioStopped: vi.fn(),
  setVisualViewAvailable: vi.fn(),
  setDownloadButton: vi.fn(),
  setVisualBackdropWanted: vi.fn(),
  toggleVisualView: vi.fn(),
  closeVisualView: vi.fn()
}))
vi.mock('./audio', () => ({
  startAudioEngine: vi.fn(),
  attachAudioEngine: vi.fn(),
  detachAudioEngine: vi.fn(),
  handleAudioReport: mocks.handleAudioReport,
  handleVisualFrame: mocks.handleVisualFrame,
  onVisualFrame: vi.fn(),
  onAudioStatusChange: vi.fn(),
  // The audio engine's view is the one object it names; nothing else may report.
  isAudioView: (contents: unknown) => contents === mocks.audioView
}))
vi.mock('./visualizer', () => ({
  forgetVisualPlaces: vi.fn(),
  getVisualizer: () => ({ showcase: 'bars', strip: 'bars', view: 'bars', presets: 'timed' }),
  onVisualizerChange: vi.fn(),
  setVisualViewLook: mocks.setVisualViewLook
}))
vi.mock('./lyrics', () => ({
  getLyricsState: () => ({ state: 'idle' }),
  noticeNowPlaying: vi.fn(),
  nudgeLyrics: vi.fn(),
  onLyricsChange: vi.fn(),
  retryLyrics: vi.fn()
}))
vi.mock('./background', () => ({
  choosePicture: vi.fn(),
  pictureDataUri: () => '',
  pictureThumbnail: () => null
}))
vi.mock('./tray', () => ({ createTray: mocks.createTray }))
// The shortcuts and playback control: the real ones register system-wide keys, load the native
// media helper and ask Linux's D-Bus and sound server, none of which a test should do.
vi.mock('./shortcuts', () => ({
  startShortcuts: vi.fn(),
  applyShortcuts: vi.fn(),
  refreshShortcuts: vi.fn(),
  setRecording: vi.fn(),
  shortcutStatus: () => ({ playback: 'ready', volume: 'ready', taken: {} }),
  onShortcutStatusChange: () => () => {}
}))
vi.mock('./playback', () => ({
  startPlayback: () => Promise.resolve(),
  playbackAvailability: () => ({ playback: 'ready', volume: 'ready' }),
  pressPlayback: vi.fn(),
  changeVolume: vi.fn()
}))
// The real one reads and writes a file in the profile, and needs a real webContents.
vi.mock('./start-page', () => ({
  startUrl: () => 'https://soundcloud.com/discover',
  rememberLastPage: vi.fn()
}))
vi.mock('./page-status', () => ({
  attachPageStatus: vi.fn(),
  noticeSlowStart: vi.fn(),
  runPageStatusAction: vi.fn(),
  showPageStatus: vi.fn()
}))
vi.mock('./context-menu', () => ({
  attachContextMenu: mocks.attachContextMenu,
  hideContextMenu: vi.fn(),
  runContextMenuAction: vi.fn(),
  goToUrlFromMenu: vi.fn()
}))
vi.mock('./blocker', () => ({
  loadBlockerEngine: vi.fn(),
  isBlockerAvailable: () => true,
  setBlockingEnabled: vi.fn(),
  setAudioAdBlocking: vi.fn()
}))
vi.mock('./settings-store', () => ({
  get: () => true,
  getAll: () => ({}),
  reset: mocks.settingsReset
}))
vi.mock('./themes', () => ({
  NO_THEME: 'vanilla',
  listThemes: () => [],
  findTheme: () => null,
  copyThemeToUserFolder: vi.fn(),
  openThemesFolder: vi.fn(),
  openThemeFile: vi.fn(),
  themeCss: () => '',
  watchUserThemes: vi.fn()
}))
// Pictures of the page wearing its theme: the real one takes them a few seconds after a load.
vi.mock('./theme-pictures', () => ({
  noteThemeOnPage: vi.fn(),
  themePictures: () => ({})
}))
vi.mock('./plugins', () => ({
  startPlugins: vi.fn(),
  listPlugins: () => [],
  pluginViews: () => [],
  onPluginsChange: vi.fn(),
  setPluginEnabled: vi.fn(),
  setPluginSetting: vi.fn(),
  runPluginAction: vi.fn(),
  openPluginsFolder: vi.fn(),
  getDownloadButton: () => ({ available: false, busy: false }),
  onDownloadButtonChange: vi.fn(),
  pressDownload: vi.fn()
}))
// The real one writes the welcome's record into the profile; the welcome has its own tests.
vi.mock('./onboarding', () => ({
  shouldOnboard: () => false,
  recordOnboardingFinished: vi.fn()
}))
// The real one would connect to the Discord app on whatever machine runs the tests.
vi.mock('./presence', () => ({
  setPresenceOptions: vi.fn(),
  getPresenceStatus: () => ({ state: 'off' }),
  onPresenceStatusChange: vi.fn(),
  retryPresenceNow: vi.fn()
}))
// The real one reads electron-updater and would schedule checks against GitHub.
vi.mock('./updater', () => ({
  startUpdater: vi.fn(),
  setAutoUpdate: vi.fn(),
  getUpdateStatus: () => ({ state: 'idle', current: '0.8.0', auto: true, kind: 'installer' }),
  onUpdateStatusChange: vi.fn(),
  runUpdateAction: vi.fn()
}))

function makeShell() {
  const view = () => ({
    webContents: {
      isDestroyed: () => false,
      close: vi.fn(),
      setZoomFactor: vi.fn(),
      on: vi.fn(),
      send: vi.fn()
    }
  })
  return {
    window: Object.assign(new EventEmitter(), {
      isMinimized: () => true,
      isVisible: () => false,
      restore: vi.fn(),
      show: vi.fn(),
      hide: vi.fn(),
      focus: vi.fn()
    }),
    header: view(),
    content: view(),
    settings: view(),
    embedded: view(),
    player: view(),
    contextMenu: view(),
    status: view(),
    pageStatus: null
  }
}

describe('main window lifecycle', () => {
  it('reopens from Dock, tray and second launch with fresh settings and one tray', async () => {
    mocks.createShell.mockImplementation(makeShell)
    await import('./index')
    const { app } = await import('electron')
    await vi.waitFor(() => expect(mocks.createTray).toHaveBeenCalledOnce())
    const showFromTray = mocks.createTray.mock.calls[0]![0] as () => void

    for (const reopen of [
      () => app.emit('activate'),
      showFromTray,
      () => app.emit('second-instance')
    ]) {
      const previous = mocks.createShell.mock.results.at(-1)!.value as ReturnType<
        typeof makeShell
      >
      previous.window.emit('closed')
      for (const key of [
        'header',
        'content',
        'settings',
        'embedded',
        'player',
        'contextMenu',
        'status'
      ] as const) {
        expect(previous[key].webContents.close).toHaveBeenCalledOnce()
      }
      const count = mocks.createShell.mock.calls.length
      reopen()
      expect(mocks.createShell).toHaveBeenCalledTimes(count + 1)
      expect(mocks.setContentAppearance).toHaveBeenLastCalledWith(
        mocks.createShell.mock.results.at(-1)!.value,
        expect.any(Object)
      )
    }

    const current = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    app.emit('activate')
    expect(mocks.createShell).toHaveBeenCalledTimes(4)
    expect(current.window.restore).toHaveBeenCalledOnce()
    expect(current.window.show).toHaveBeenCalledOnce()
    expect(current.window.focus).toHaveBeenCalledOnce()
    expect(mocks.createTray).toHaveBeenCalledOnce()

    // Closing keeps the same renderer alive for background playback: always on macOS, and
    // elsewhere with "Minimize to tray on close", which this file's settings read as on.
    // index.startup.test.ts covers it switched off.
    const preventDefault = vi.fn()
    current.window.emit('close', { preventDefault })
    expect(preventDefault).toHaveBeenCalledOnce()
    expect(current.window.hide).toHaveBeenCalledOnce()
    expect(current.content.webContents.close).not.toHaveBeenCalled()
    app.emit('activate')
    expect(mocks.createShell).toHaveBeenCalledTimes(4)

    // Explicit Quit must bypass hiding and allow normal destruction.
    app.emit('before-quit')
    preventDefault.mockClear()
    current.window.hide.mockClear()
    current.window.emit('close', { preventDefault })
    expect(preventDefault).not.toHaveBeenCalled()
    expect(current.window.hide).not.toHaveBeenCalled()
    current.window.emit('closed')
    expect(current.content.webContents.close).toHaveBeenCalledOnce()
  })

  it('passes what is playing from SoundCloud’s page to our own views, and to nothing else', async () => {
    // Runs after the test above, in the same module instance: that test closed the last
    // window, so open a fresh one.
    const { app } = await import('electron')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const ourViews = [
      shell.header,
      shell.settings,
      shell.embedded,
      shell.player,
      shell.contextMenu,
      shell.status
    ]

    const handlerFor = (method: 'on' | 'handle', channel: string) => {
      const registered = method === 'on' ? mocks.ipcOn : mocks.ipcHandle
      return registered.mock.calls.find(([name]) => name === channel)![1] as (
        event: unknown,
        ...args: unknown[]
      ) => unknown
    }
    const fromPage = {
      sender: shell.content.webContents,
      senderFrame: { parent: null, url: 'https://soundcloud.com/discover' }
    }

    // In from the page, as the content preload sends it.
    handlerFor('on', CH.trackUpdate)(fromPage, {
      title: 'Birahe',
      artworkLabel: '',
      artist: 'Ali Sorena',
      href: 'https://soundcloud.com/first-programmer/birahe',
      artworkHref: 'https://soundcloud.com/first-programmer/birahe',
      uploaderHref: 'https://soundcloud.com/first-programmer',
      artworkStyle: '',
      elapsed: '1:20',
      duration: '3:08',
      seekBarMax: '188',
      playing: false,
      liked: false
    })

    // Out to every one of our views...
    const expected = {
      title: 'Birahe',
      artist: 'Ali Sorena',
      url: 'https://soundcloud.com/first-programmer/birahe',
      artwork: '',
      elapsed: 80,
      duration: 188,
      playing: false,
      liked: false
    }
    for (const view of ourViews) {
      expect(view.webContents.send).toHaveBeenCalledWith(CH.nowPlayingChanged, expected)
    }
    // ...but never back to SoundCloud's.
    expect(shell.content.webContents.send).not.toHaveBeenCalled()

    // A view opening later can read it, and SoundCloud's page cannot.
    const get = handlerFor('handle', CH.nowPlayingGet)
    expect(get({ sender: shell.player.webContents })).toEqual(expected)
    expect(get({ sender: shell.content.webContents })).toBeNull()

    // A message from anywhere but SoundCloud's top frame on soundcloud.com is ignored.
    const send = vi.mocked(shell.player.webContents.send)
    send.mockClear()
    handlerFor('on', CH.trackUpdate)(
      { ...fromPage, senderFrame: { parent: {}, url: 'https://soundcloud.com/embed' } },
      { title: 'From an iframe' }
    )
    handlerFor('on', CH.trackUpdate)(
      { sender: shell.player.webContents, senderFrame: null },
      {
        title: 'From one of our views'
      }
    )
    expect(send).not.toHaveBeenCalled()
  })

  it('lets the settings panel read Discord’s status and ask for a retry, and nothing on the page', async () => {
    const { app } = await import('electron')
    const presence = await import('./presence')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const handlerFor = (method: 'on' | 'handle', channel: string) => {
      const registered = method === 'on' ? mocks.ipcOn : mocks.ipcHandle
      return registered.mock.calls.find(([name]) => name === channel)![1] as (
        event: unknown
      ) => unknown
    }

    const get = handlerFor('handle', CH.presenceStatusGet)
    expect(get({ sender: shell.settings.webContents })).toEqual({ state: 'off' })
    expect(get({ sender: shell.content.webContents })).toBeNull()

    const retry = handlerFor('on', CH.presenceRetry)
    retry({ sender: shell.content.webContents })
    expect(presence.retryPresenceNow).not.toHaveBeenCalled()
    retry({ sender: shell.settings.webContents })
    expect(presence.retryPresenceNow).toHaveBeenCalledOnce()
  })

  it('tells the settings panel whether this is safe mode, and nothing on the page', async () => {
    const { app } = await import('electron')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const get = mocks.ipcHandle.mock.calls.find(([name]) => name === CH.safeModeGet)![1] as (
      event: unknown
    ) => unknown

    // These tests start without `--safe-mode`; index.startup.test.ts covers what it turns off.
    expect(get({ sender: shell.settings.webContents })).toBe(false)
    expect(get({ sender: shell.content.webContents })).toBeNull()
  })

  it('tells the settings panel whether this launch went on without Widevine, and nothing else', async () => {
    const { app } = await import('electron')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const get = mocks.ipcHandle.mock.calls.find(
      ([name]) => name === CH.widevineSkippedGet
    )![1] as (event: unknown) => unknown

    // Widevine installs here; index.startup.test.ts covers going on without it.
    expect(get({ sender: shell.settings.webContents })).toBe(false)
    expect(get({ sender: shell.content.webContents })).toBeNull()
  })

  it('lets only our chrome stop SoundCloud’s page loading', async () => {
    const { app } = await import('electron')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const stop = vi.fn()
    Object.assign(shell.content.webContents, { stop })
    const handler = mocks.ipcOn.mock.calls.find(([name]) => name === CH.navStop)![1] as (
      event: unknown
    ) => void

    handler({ sender: shell.content.webContents })
    expect(stop).not.toHaveBeenCalled()
    handler({ sender: shell.header.webContents })
    expect(stop).toHaveBeenCalledOnce()
  })

  it('lets only the settings view reset the settings, and tells our views the result', async () => {
    const { app } = await import('electron')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const reset = mocks.ipcHandle.mock.calls.find(
      ([name]) => name === CH.settingsReset
    )![1] as (event: unknown) => unknown

    // Not even our own bar: it is the settings view that asked first.
    expect(reset({ sender: shell.header.webContents })).toBe(false)
    expect(reset({ sender: shell.content.webContents })).toBe(false)
    expect(mocks.settingsReset).not.toHaveBeenCalled()

    expect(reset({ sender: shell.settings.webContents })).toBe(true)
    expect(mocks.settingsReset).toHaveBeenCalledOnce()
    expect(shell.settings.webContents.send).toHaveBeenCalledWith(CH.settingsChanged, {})
  })

  describe('clearing cache and site data', () => {
    /** The content view's session and navigation, recording what happens in what order. */
    async function prepare() {
      const { app } = await import('electron')
      app.emit('activate')
      const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
      const order: string[] = []
      /** A stand-in for an Electron call that resolves, noting that it ran. */
      const step = (name: string) => () => {
        order.push(name)
        return Promise.resolve()
      }
      let arrived = (): void => undefined
      const contents = Object.assign(shell.content.webContents, {
        loadURL: vi.fn((url: string) => step(`load ${url}`)()),
        session: {
          clearStorageData: vi.fn(step('clear storage')),
          clearCache: vi.fn(step('clear cache'))
        },
        navigationHistory: { clear: vi.fn() },
        prependOnceListener: vi.fn((_event: string, listener: () => void) => {
          arrived = listener
        })
      })
      mocks.loadSoundCloud.mockImplementationOnce((_shell: unknown, url: string) => {
        order.push(`open ${url}`)
      })
      const clear = mocks.ipcHandle.mock.calls.find(
        ([name]) => name === CH.siteDataClear
      )![1] as (event: unknown) => Promise<boolean>
      return { shell, order, contents, clear, pageArrives: () => arrived() }
    }

    it('stops SoundCloud first, clears, then opens it again with no history', async () => {
      const { shell, order, contents, clear, pageArrives } = await prepare()

      expect(await clear({ sender: shell.header.webContents })).toBe(false)
      expect(order).toEqual([])

      expect(await clear({ sender: shell.settings.webContents })).toBe(true)
      // The blank page first, so SoundCloud's scripts cannot write back what is being cleared.
      expect(order).toEqual([
        'load about:blank',
        'clear storage',
        'clear cache',
        'open https://soundcloud.com/discover'
      ])
      // Every kind of storage, for every site: the sign-in and DataDome's cookie with it.
      expect(contents.session.clearStorageData).toHaveBeenCalledWith()

      expect(contents.navigationHistory.clear).not.toHaveBeenCalled()
      pageArrives()
      expect(contents.navigationHistory.clear).toHaveBeenCalledOnce()
    })

    it('says so when clearing fails, and still opens SoundCloud again', async () => {
      const { shell, order, contents, clear } = await prepare()
      contents.session.clearStorageData.mockRejectedValueOnce(new Error('disk full'))

      expect(await clear({ sender: shell.settings.webContents })).toBe(false)
      expect(order).toEqual(['load about:blank', 'open https://soundcloud.com/discover'])
    })
  })

  it('lets only the settings panel read the updater and press its button', async () => {
    const { app } = await import('electron')
    const updater = await import('./updater')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const handlerFor = (method: 'on' | 'handle', channel: string) => {
      const registered = method === 'on' ? mocks.ipcOn : mocks.ipcHandle
      return registered.mock.calls.find(([name]) => name === channel)![1] as (
        event: unknown,
        ...args: unknown[]
      ) => unknown
    }

    const get = handlerFor('handle', CH.updateStatusGet)
    expect(get({ sender: shell.settings.webContents })).toMatchObject({ state: 'idle' })
    expect(get({ sender: shell.content.webContents })).toBeNull()

    const act = handlerFor('on', CH.updateAction)
    act({ sender: shell.content.webContents }, 'install')
    act({ sender: shell.settings.webContents }, 'format-disk')
    expect(updater.runUpdateAction).not.toHaveBeenCalled()
    act({ sender: shell.settings.webContents }, 'check')
    expect(updater.runUpdateAction).toHaveBeenCalledWith('check')
  })

  it('lets only the settings panel list, switch and configure plugins', async () => {
    const { app } = await import('electron')
    const plugins = await import('./plugins')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const handlerFor = (method: 'on' | 'handle', channel: string) => {
      const registered = method === 'on' ? mocks.ipcOn : mocks.ipcHandle
      return registered.mock.calls.find(([name]) => name === channel)![1] as (
        event: unknown,
        ...args: unknown[]
      ) => unknown
    }
    const fromSettings = { sender: shell.settings.webContents }
    const fromPage = { sender: shell.content.webContents }

    expect(handlerFor('handle', CH.pluginsList)(fromSettings)).toEqual([])
    expect(handlerFor('handle', CH.pluginsList)(fromPage)).toBeNull()

    expect(handlerFor('handle', CH.pluginSetEnabled)(fromPage, 'lastfm', true)).toBeNull()
    expect(handlerFor('handle', CH.pluginSetEnabled)(fromSettings, 'lastfm', 'yes')).toBeNull()
    expect(plugins.setPluginEnabled).not.toHaveBeenCalled()
    expect(handlerFor('handle', CH.pluginSetEnabled)(fromSettings, 'lastfm', true)).toEqual({
      plugins: [],
      error: ''
    })
    expect(plugins.setPluginEnabled).toHaveBeenCalledWith('lastfm', true)

    handlerFor('on', CH.pluginsOpenFolder)(fromPage)
    handlerFor('on', CH.pluginAction)(fromPage, 'lastfm', 'connect')
    expect(plugins.openPluginsFolder).not.toHaveBeenCalled()
    expect(plugins.runPluginAction).not.toHaveBeenCalled()
  })

  it('lets only our settings UI list, copy and open themes, and never with a path', async () => {
    const { app } = await import('electron')
    const themes = await import('./themes')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const handlerFor = (method: 'on' | 'handle', channel: string) => {
      const registered = method === 'on' ? mocks.ipcOn : mocks.ipcHandle
      return registered.mock.calls.find(([name]) => name === channel)![1] as (
        event: unknown,
        ...args: unknown[]
      ) => unknown
    }
    const fromSettings = { sender: shell.settings.webContents }
    const fromPage = { sender: shell.content.webContents }

    expect(handlerFor('handle', CH.themesList)(fromSettings)).toEqual([])
    expect(handlerFor('handle', CH.themesList)(fromPage)).toBeNull()

    expect(handlerFor('handle', CH.themeCopy)(fromPage, 'darkcloud')).toEqual({
      error: 'Not allowed.'
    })
    expect(handlerFor('handle', CH.themeCopy)(fromSettings, { id: 'darkcloud' })).toEqual({
      error: 'Not allowed.'
    })
    handlerFor('on', CH.themesOpenFolder)(fromPage)
    handlerFor('on', CH.themeOpenFile)(fromPage, 'darkcloud')
    handlerFor('on', CH.themeOpenFile)(fromSettings, ['darkcloud'])
    expect(themes.copyThemeToUserFolder).not.toHaveBeenCalled()
    expect(themes.openThemesFolder).not.toHaveBeenCalled()
    expect(themes.openThemeFile).not.toHaveBeenCalled()

    // The service's refusal reaches the panel as words, not as a rejected promise.
    vi.mocked(themes.copyThemeToUserFolder).mockImplementationOnce(() => {
      throw new Error('“Dark Cloud” is already one of yours.')
    })
    expect(handlerFor('handle', CH.themeCopy)(fromSettings, 'darkcloud')).toEqual({
      error: '“Dark Cloud” is already one of yours.'
    })
    handlerFor('on', CH.themesOpenFolder)(fromSettings)
    handlerFor('on', CH.themeOpenFile)(fromSettings, 'darkcloud')
    expect(themes.openThemesFolder).toHaveBeenCalledOnce()
    expect(themes.openThemeFile).toHaveBeenCalledWith('darkcloud')
  })

  it('lets only our settings UI choose a background picture, and takes no path from it', async () => {
    const { app } = await import('electron')
    const background = await import('./background')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const handle = (channel: string) =>
      mocks.ipcHandle.mock.calls.find(([name]) => name === channel)![1] as (
        event: unknown,
        ...args: unknown[]
      ) => unknown
    const fromSettings = { sender: shell.settings.webContents }
    const fromPage = { sender: shell.content.webContents }

    expect(handle(CH.backgroundPicture)(fromPage)).toBeNull()
    expect(await handle(CH.backgroundChoosePicture)(fromPage, 'C:/secret.jpg')).toEqual({
      thumbnail: null,
      error: 'Not allowed.'
    })
    expect(background.choosePicture).not.toHaveBeenCalled()

    // A cancelled dialog is not an error.
    vi.mocked(background.choosePicture).mockResolvedValueOnce({ status: 'cancelled' })
    expect(await handle(CH.backgroundChoosePicture)(fromSettings, 'C:/secret.jpg')).toEqual({
      thumbnail: null,
      error: ''
    })
    // The handler ignores anything the view sends: the dialog is the only way a file is picked.
    expect(background.choosePicture).toHaveBeenCalledWith(shell.window)
  })

  it('takes lyrics commands only from the views they belong to, and only ±0.5s nudges', async () => {
    const { app } = await import('electron')
    const window = await import('./window')
    const lyrics = await import('./lyrics')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const handlerFor = (method: 'on' | 'handle', channel: string) => {
      const registered = method === 'on' ? mocks.ipcOn : mocks.ipcHandle
      return registered.mock.calls.find(([name]) => name === channel)![1] as (
        event: unknown,
        ...args: unknown[]
      ) => unknown
    }
    const fromPage = { sender: shell.content.webContents }
    const fromPlayer = { sender: shell.player.webContents }
    const lyricsView = { webContents: { ...shell.status.webContents } }
    Object.assign(shell, { lyrics: lyricsView })
    const fromLyrics = { sender: lyricsView.webContents }

    // SoundCloud's page can neither open the pane nor read or steer it.
    handlerFor('on', CH.lyricsToggle)(fromPage)
    handlerFor('on', CH.lyricsClose)(fromPage)
    handlerFor('on', CH.lyricsNudge)(fromPage, 0.5)
    expect(handlerFor('handle', CH.lyricsGet)(fromPage)).toBeNull()
    expect(window.toggleLyrics).not.toHaveBeenCalled()
    expect(window.closeLyrics).not.toHaveBeenCalled()
    expect(lyrics.nudgeLyrics).not.toHaveBeenCalled()

    // The player-bar button toggles it; the pane closes, reads and nudges itself.
    handlerFor('on', CH.lyricsToggle)(fromPlayer)
    expect(window.toggleLyrics).toHaveBeenCalledOnce()
    handlerFor('on', CH.lyricsClose)(fromLyrics)
    expect(window.closeLyrics).toHaveBeenCalledOnce()
    expect(handlerFor('handle', CH.lyricsGet)(fromLyrics)).toEqual({ state: 'idle' })

    // Half a second either way is all the pane offers; anything else is refused.
    for (const bad of [5, -30, '0.5', Number.NaN, { seconds: 0.5 }]) {
      handlerFor('on', CH.lyricsNudge)(fromLyrics, bad)
    }
    expect(lyrics.nudgeLyrics).not.toHaveBeenCalled()
    handlerFor('on', CH.lyricsNudge)(fromLyrics, -0.5)
    expect(lyrics.nudgeLyrics).toHaveBeenCalledWith(-0.5)
  })

  it('takes audio reports from the audio engine’s view only, and only well-formed ones', async () => {
    const { app } = await import('electron')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const report = mocks.ipcOn.mock.calls.find(([name]) => name === CH.audioReport)![1] as (
      event: unknown,
      raw: unknown
    ) => void
    mocks.handleAudioReport.mockClear()

    // SoundCloud's page, or any other view, cannot tell the engine anything.
    report({ sender: shell.content.webContents }, { kind: 'failed', message: 'x' })
    report({ sender: shell.header.webContents }, { kind: 'running' })
    expect(mocks.handleAudioReport).not.toHaveBeenCalled()

    // The engine's view can, once its message has been shaped.
    report({ sender: mocks.audioView }, { kind: 'nonsense' })
    expect(mocks.handleAudioReport).not.toHaveBeenCalled()
    report({ sender: mocks.audioView }, { kind: 'silence', silent: true })
    expect(mocks.handleAudioReport).toHaveBeenCalledWith({ kind: 'silence', silent: true })
  })

  it('takes visualizer frames from the audio engine’s view only, and only whole ones', async () => {
    const { app } = await import('electron')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const send = mocks.ipcOn.mock.calls.find(([name]) => name === CH.visualFrame)![1] as (
      event: unknown,
      raw: unknown
    ) => void
    const frame = { bands: new Array<number>(64).fill(0.25) }
    mocks.handleVisualFrame.mockClear()

    send({ sender: shell.content.webContents }, frame)
    send({ sender: shell.header.webContents }, frame)
    expect(mocks.handleVisualFrame).not.toHaveBeenCalled()

    send({ sender: mocks.audioView }, { bands: [1] })
    expect(mocks.handleVisualFrame).not.toHaveBeenCalled()
    send({ sender: mocks.audioView }, frame)
    expect(mocks.handleVisualFrame).toHaveBeenCalledWith({ ...frame, wave: null })

    // MilkDrop's channels come through whole, or the frame does not come through at all.
    const left = new Uint8Array(1024).fill(128)
    const right = new Uint8Array(1024).fill(128)
    send({ sender: mocks.audioView }, { ...frame, wave: { left, right } })
    expect(mocks.handleVisualFrame).toHaveBeenLastCalledWith({
      ...frame,
      wave: { left, right }
    })
    send({ sender: mocks.audioView }, { ...frame, wave: { left, right: new Uint8Array(3) } })
    expect(mocks.handleVisualFrame).toHaveBeenCalledTimes(2)
  })

  it('opens the showcase from our own buttons only, and lets only the showcase close it', async () => {
    const { app } = await import('electron')
    const window = await import('./window')
    const lyrics = await import('./lyrics')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const handlerFor = (method: 'on' | 'handle', channel: string) => {
      const registered = method === 'on' ? mocks.ipcOn : mocks.ipcHandle
      return registered.mock.calls.find(([name]) => name === channel)![1] as (
        event: unknown,
        ...args: unknown[]
      ) => unknown
    }
    const fromPage = { sender: shell.content.webContents }
    const fromPlayer = { sender: shell.player.webContents }
    // Mocks are not reset between tests here, and the lyrics test above nudges.
    for (const fn of [lyrics.nudgeLyrics, lyrics.retryLyrics, window.openShowcase]) {
      vi.mocked(fn).mockClear()
    }
    vi.mocked(window.closeShowcase).mockClear()
    const showcaseView = { webContents: { ...shell.status.webContents } }
    Object.assign(shell, { showcase: showcaseView })
    const fromShowcase = { sender: showcaseView.webContents }

    // SoundCloud's page can neither take the window full screen nor end the showcase.
    handlerFor('on', CH.showcaseOpen)(fromPage)
    handlerFor('on', CH.showcaseClose)(fromPage)
    expect(window.openShowcase).not.toHaveBeenCalled()
    expect(window.closeShowcase).not.toHaveBeenCalled()

    handlerFor('on', CH.showcaseOpen)(fromPlayer)
    expect(window.openShowcase).toHaveBeenCalledOnce()
    // The player bar cannot close it (it is underneath); the showcase can.
    handlerFor('on', CH.showcaseClose)(fromPlayer)
    expect(window.closeShowcase).not.toHaveBeenCalled()
    handlerFor('on', CH.showcaseClose)(fromShowcase)
    expect(window.closeShowcase).toHaveBeenCalledOnce()

    // It reads the lyrics and what is playing, but cannot nudge or retry: those are the pane's.
    expect(handlerFor('handle', CH.lyricsGet)(fromShowcase)).toEqual({ state: 'idle' })
    expect(handlerFor('handle', CH.nowPlayingGet)(fromShowcase)).not.toBeUndefined()
    handlerFor('on', CH.lyricsNudge)(fromShowcase, 0.5)
    handlerFor('on', CH.lyricsRetry)(fromShowcase)
    expect(lyrics.nudgeLyrics).not.toHaveBeenCalled()
    expect(lyrics.retryLyrics).not.toHaveBeenCalled()
  })

  it('opens the visualizer’s own view from our own buttons only, and lets only it close itself', async () => {
    const { app } = await import('electron')
    const window = await import('./window')
    app.emit('activate')
    const shell = mocks.createShell.mock.results.at(-1)!.value as ReturnType<typeof makeShell>
    const handlerFor = (method: 'on' | 'handle', channel: string) => {
      const registered = method === 'on' ? mocks.ipcOn : mocks.ipcHandle
      return registered.mock.calls.find(([name]) => name === channel)![1] as (
        event: unknown,
        ...args: unknown[]
      ) => unknown
    }
    const fromPage = { sender: shell.content.webContents }
    const fromPlayer = { sender: shell.player.webContents }
    const ownView = { webContents: { ...shell.status.webContents } }
    Object.assign(shell, { visualView: ownView })
    const fromOwnView = { sender: ownView.webContents }

    // SoundCloud's page can neither open it nor close it, nor read what the plugin chose.
    handlerFor('on', CH.visualViewToggle)(fromPage)
    handlerFor('on', CH.visualViewClose)(fromPage)
    expect(window.toggleVisualView).not.toHaveBeenCalled()
    expect(window.closeVisualView).not.toHaveBeenCalled()
    expect(handlerFor('handle', CH.visualizerGet)(fromPage)).toBeNull()

    // The player-bar button toggles it; the player bar cannot close it outright, the view can.
    handlerFor('on', CH.visualViewToggle)(fromPlayer)
    expect(window.toggleVisualView).toHaveBeenCalledOnce()
    handlerFor('on', CH.visualViewClose)(fromPlayer)
    expect(window.closeVisualView).not.toHaveBeenCalled()
    handlerFor('on', CH.visualViewClose)(fromOwnView)
    expect(window.closeVisualView).toHaveBeenCalledOnce()

    // It reads the plugin's looks and what is playing (for the artwork's colour).
    expect(handlerFor('handle', CH.visualizerGet)(fromOwnView)).toEqual({
      showcase: 'bars',
      strip: 'bars',
      view: 'bars',
      presets: 'timed'
    })
    expect(handlerFor('handle', CH.nowPlayingGet)(fromOwnView)).not.toBeUndefined()

    // It says which look it draws, and only a look it can draw; nobody else may say.
    handlerFor('on', CH.visualViewLook)(fromPlayer, 'milkdrop')
    handlerFor('on', CH.visualViewLook)(fromOwnView, 'ring')
    handlerFor('on', CH.visualViewLook)(fromOwnView, { look: 'bars' })
    expect(mocks.setVisualViewLook).not.toHaveBeenCalled()
    handlerFor('on', CH.visualViewLook)(fromOwnView, 'milkdrop')
    expect(mocks.setVisualViewLook).toHaveBeenCalledWith('milkdrop')
  })

  it('gives every window the same identity, its header built from the page’s languages', () => {
    // Every window opened by the tests above. The languages come from the electron mock:
    // locale en-US, system languages en-AU, en-US, fa — the development machine's own.
    const identities = mocks.createShell.mock.calls.map(([identity]) => identity as unknown)
    expect(identities.length).toBeGreaterThan(1)
    for (const identity of identities) {
      expect(identity).toEqual({
        userAgent: 'test',
        languages: ['en-US', 'en-AU', 'fa'],
        acceptLanguages: 'en-US,en-AU,en,fa'
      })
      // Built once, not per window.
      expect(identity).toBe(identities[0])
    }
  })
})
