# CLAUDE.md

BetterSoundCloud v2: a desktop client that wraps soundcloud.com in Electron and adds what a
browser tab cannot. It is a full rewrite, released as 0.8.0 and on `main` since 2026-11-05
(merged from `rewrite`); v0.7.x lives on for good on `legacy/0.7.x` (V0.7.1 plus its later build
fixes, without PR #103).
The two bugs the rewrite exists to fix: DRM tracks that grey out and auto-skip (fixed by VMP
signing), and "unusual activity" blocks on sign-in, like and follow (still open).

**Keep this file current.** When a change adds or alters a view, an IPC method or channel, a
module, a pattern or a rule described here, update this file in the same change. A stale
CLAUDE.md is worse than none, because it gets trusted.

---

## 1. Commands

| Command                                     | What it does                                                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev`                               | electron-vite dev server, renderer HMR. Main and preload do NOT hot-reload — restart after changing them                       |
| `npm run check`                             | The Electron pin check, `tsc` ×4 (node, preload, web, plugins), `svelte-check`, ESLint, Prettier. Run before calling work done |
| `node scripts/verify-electron.mjs --remote` | The pin check plus GitHub: the lockfile's commit is the one the Castlabs tag points at. CI and the release workflow run it     |
| `npm test`                                  | Vitest, once                                                                                                                   |
| `npm run build`                             | `check` then `electron-vite build` into `out/`                                                                                 |
| `npm run pack`                              | Unpacked app into `release/`                                                                                                   |
| `npm run dist:win` etc.                     | Installers. Release builds need `STRICT_VMP_SIGNING=true` (see CONTRIBUTING.md)                                                |
| `npm run smoke:packaged`                    | Launch the packed app on a fresh profile and check it through our views (docs/RELEASE_CHECKLIST.md)                            |
| `npm run blocker:build`                     | Recompile `resources/engine.bin` + `engine.meta.json`; commit both                                                             |
| `npm run languages`                         | What each language file still misses (§24)                                                                                     |
| `npm run todo`                              | `docs/TODO.md` as a page to read at a glance (`docs/todo-overview.html`, gitignored, rebuilt on every run) and open it         |
| `npx prettier --write <files>`              | Fix formatting before `check`                                                                                                  |

- Dev runs from its own profile, `%APPDATA%/BetterSoundCloud (dev)`, set in `src/main/index.ts`.
  **`npm start` does not**: `electron-vite preview` runs the built app on the installed app's own
  profile, with the Electron from `node_modules`, which does not encrypt cookies as the installed
  app does (the `enableCookieEncryption` fuse). The two can then disagree about the sign-in: that
  is how SoundCloud's sign-out loop was first hit (§10).
- **The Windows installer removes v0.7.x** (`build-resources/installer.nsh`, `nsis.include`): its
  Squirrel Setup.exe install (per-user installs only) and its all-users MSI, after this version is
  installed, then remakes the shortcuts Squirrel deletes by their shared name. It must never touch
  the profile, `%APPDATA%\BetterSoundCloud`, which both versions share; `installer-script.test.ts`
  holds it to that.
- **`start.sh` and `install_bettersoundcloud.sh` at the root are stand-ins, not tools.** v0.7.x's
  Linux installer cloned the source and added a menu entry running `~/BetterSoundCloud/start.sh`,
  which updates that copy from `main` on every launch; these two files say where the packages are
  instead of letting those installs die silently, and they run no git and no npm. `npm start` is
  `scripts/start.mjs` for the same reason: the built app through `electron-vite preview`, or with
  nothing built, that message (or, for a developer, how to run from source). Do not delete them,
  or turn them back into launchers, while v0.7.x installs may still pull `main` (docs/TODO.md,
  Milestone 2).
- **The installed app's profile folder is `<appData>/BetterSoundCloud`, from `app.setName`.** Never
  rename it: that signs every user out. It must run before anything resolves `userData`
  (`index.startup.test.ts` pins this). v0.7.x's lowercase `bettersoundcloud` is the same folder on
  Windows and a separate one on Linux, where upgraders start signed out on purpose.
- **On Windows the app's ID is `appId` from electron-builder.yml** (`com.alirezakj.bettersoundcloud`,
  `APP_ID` in `index.ts`, `.dev` appended in dev), set before the first window. The installer
  stamps its shortcuts with the same ID, and notifications go out under it. Since the app sets one,
  a different ID would split a pinned shortcut and the running window into two taskbar buttons
  (with none set, Windows took the shortcut's: measured 2026-10-28). `index.startup.test.ts` reads the yml to keep them equal. Never
  change `appId`: it would also break pins, update continuity and macOS keychain grants.
- **A stale `npm run dev` holds the single-instance lock.** A second one starts on port 5174 and
  its Electron exits silently, leaving the old main-process code running. Check for a listener on
  5173 and running `electron.exe` processes before assuming a build is live.
- `npm install` needs `allow-git=root` (in `.npmrc`) because Electron comes from the Castlabs
  GitHub release (Widevine build). `postinstall` fetches the binary. **After adding a package
  (`npm install -D <name>`) the binary was gone** (2026-11-13: `npm run check` said "not
  downloaded"); `node node_modules/electron/install.js` brings it back.
- **On Linux the Castlabs build dies at startup whenever `CHROME_DESKTOP` is set**, to any value
  (castlabs/electron-releases#165, measured 2026-10-28). Dev clears it in `electron.vite.config.ts`;
  a packaged build started from a VS Code/Orca terminal needs `env -u CHROME_DESKTOP`. Electron
  sets it itself as the app starts, so a relaunched copy inherits it and dies. **Never call
  `app.relaunch()` directly: every restart goes through `relaunchAfterQuit()` (`main/relaunch.ts`)**,
  which drops the variable and, in an AppImage, starts the new copy from a system shell — Electron's
  relaunch helper runs off the AppImage's mount, which vanishes when the app exits (measured).
- **`--safe-mode`** (`SAFE_MODE` in `index.ts`) turns off, for that launch only, hardware
  acceleration, both ad blockers (the engine is never loaded), the theme, Glass (which needs
  acceleration; its status line says so) and the audio engine
  (§21: a plugin's filters are refused, and its status line says why). It writes no setting, and
  the settings panel says it is on (`getSafeMode`). Read the theme through `selectedTheme()`, never
  `settings.get('appearance.theme')`, or safe mode stops covering it. Plugins still run otherwise:
  they cannot touch the window or SoundCloud's page. Users find it in the README's Troubleshooting.
- **Releases are built by `.github/workflows/release.yml`**, on a pushed tag `v<version>` that
  must match `package.json`: Windows code-signed and VMP-signed, and Linux, fuses checked by
  `scripts/verify-fuses.mjs`, all into a draft release. Signing never runs on pushes or pull
  requests. macOS is not built until notarization is funded. Its actions are pinned to commit
  hashes; keep them pinned.
- **Windows code signing is the SignPath Foundation's** (decided 2026-11-20; certificate issued to
  "SignPath Foundation"), from the workflow only. Repository secrets `EVS_ACCOUNT_NAME`,
  `EVS_PASSWD`, `SIGNPATH_API_TOKEN`, variable `SIGNPATH_ORGANIZATION_ID`, and the SignPath GitHub
  App installed on the repository (without it, every request fails). Where it stands and what is
  left: the code-signing item in docs/TODO.md. **The order is fixed**,
  because on Windows the VMP signature must cover the code-signed exe (Castlabs):
  1. Pack with `VMP_SIGN_LATER=true`, which keeps `vmp-after-sign.js` out of the way. This is a
     full NSIS build, never `--dir`: only an NSIS build writes `resources/app-update.yml`.
  2. SignPath signs `BetterSoundCloud.exe`.
  3. VMP-sign the folder.
  4. Build the installers `--prepackaged`.
  5. SignPath signs the installers.
  6. `scripts/refresh-windows-feed.mjs` rewrites `latest.yml`'s hash and rebuilds the blockmap,
     since signing changed the setup's bytes.

  So a release makes two signing requests, each approved by the maintainer in SignPath. A run by
  hand signs with the test certificate and publishes nothing; never publish a test-signed build.
  The artifact configurations' copies are `.signpath/artifact-configurations/`: change them
  together with SignPath. What is left (the Foundation's "Code signing policy" page,
  `publisherName`) is in docs/TODO.md.

- **The icons are The Pull**, an orange sleeve with the record drawn out of it (chosen by the
  maintainer 2026-11-14). Every size is drawn for its pixels by `brand/logos/the-pull/build.mjs` in
  the project website's repository; copy the files from there, never resize or edit them here (a
  1024px icon shrunk to 16 blurred, and its record vanished on a dark taskbar).
  `build-resources/icon.ico` is Windows' (every size at every display scale), `build-resources/icons/`
  Linux's, `resources/icon.icns` macOS's. In `resources/`: `icon.png` (notifications), the tray's
  file for each platform (`tray.ico`, `tray.png` with its @2x, `trayTemplate.png`; `main/tray.ts`),
  `logo.svg` (the mark cropped to its edges, beside words in our views) and `discord-logo.png`. The
  last is the image Discord holds as `PRESENCE_LOGO`, uploaded to the Discord application by hand,
  and the Discord card's preview shows this copy of it: change both together.

---

## 2. Stack

TypeScript strict · Electron (Castlabs Widevine build, `components.whenReady()` before any window)
· Svelte 5 with runes, plain Svelte (no SvelteKit) · electron-vite 5 / Vite 7 · electron-builder ·
electron-store · Vitest (node environment) · ESLint (type-aware) · Prettier.

Path aliases `@shared/*` → `src/shared/*` and `@renderer/*` → `src/renderer/*`. They are declared in
three places that must agree: `tsconfig.base.json`, `electron.vite.config.ts` (per target),
`vitest.config.ts` (`@shared` only). `resources/languages/en.json` is imported by
`shared/language.ts`, so every project's `include` names it (`composite` requires that).

---

## 3. Layout of the source

```
src/main/       Electron main process. ESM. Owns windows, views, session, settings, IPC.
src/preload/    chrome.ts   -> window.bsc for OUR views (contextBridge)
                content.ts  -> soundcloud.com's page, isolated world, exposes NOTHING
                soundcloud-selectors.ts -> every SoundCloud class name we read
src/renderer/   Svelte 5. One folder per view, each with index.html + main.ts + Component.svelte.
                tokens.css (design tokens), lib/ (shared components)
src/shared/     Pure TypeScript shared by main, preload and renderer. No Electron, no DOM.
resources/      Shipped at runtime: engine.bin (ad blocker), languages/ (every text on screen, §24),
                themes/, theme-pictures/ (§17), plugins/, minimal-nav.css, soundcloud-palette-{dark,light}.css (§17), the icons (§1)
scripts/        Blocker engine build, VMP signing hooks, the packaged smoke check, the fuse check,
                the Electron pin check (verify-electron.mjs), the backlog page (todo-overview.mjs),
                the update feed after code signing (refresh-windows-feed.mjs), what a language
                misses (languages.mjs)
.signpath/      Copies of the SignPath artifact configurations (§1)
docs/           TODO.md (the backlog), DESIGN.md (design system), PRODUCT.md, CUSTOM_PLUGINS.md,
                TRANSLATING.md,
                media/ (the README's pictures and animated WebP clips)
```

### Key main-process files

| File                               | Owns                                                                                                                                                                   |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main/index.ts`                    | Startup order, the Widevine wait, single-instance lock, `registerIpc()` (every IPC handler and its sender check), `applyLiveSettings()`, broadcasts                    |
| `main/window.ts`                   | `Shell` type, `createShell()`, `layout()`, every overlay view, `applyContentCss()`, `rendererUrl()`, `enableDevToolsShortcut()`                                        |
| `main/context-menu.ts`             | The right-click menu view and every menu action                                                                                                                        |
| `main/page-status.ts`              | The page-status view: failed loads (and their retries), crashes, hangs, slow starts, and its buttons                                                                   |
| `main/presence.ts`                 | Discord Rich Presence: follows now-playing and the `discord.*` settings, spaces updates, reconnects; `getPresenceStatus` for settings                                  |
| `main/lyrics.ts`                   | Synced lyrics from LRCLIB: looks up only while the pane or the showcase is open, settles on a track first, caches for the session (§18)                                |
| `main/audio.ts`                    | The audio engine: the hidden view that captures SoundCloud's output, every plugin's filters, stepping aside (§21)                                                      |
| `main/visualizer.ts`               | The Visualizer: the look a plugin asked for in each place, which places are on screen, and so whether the engine listens (§22); the strip's view is in window.ts       |
| `main/discord-ipc.ts`              | Our own small client for the Discord app's local pipe (no Electron, tested against a real pipe)                                                                        |
| `main/now-playing.ts`              | The one copy of "what is playing": `getNowPlaying`, `setNowPlaying`, `onNowPlayingChange`                                                                              |
| `main/session.ts`                  | `hardenSession`, permission allowlist, `routeNewWindowsToBrowser`, `isInternalUrl`, `openInBrowser`                                                                    |
| `main/settings-store.ts`           | electron-store wrapper: `get`, `getAll`, `set`, `reset`. Lazy — built on first use                                                                                     |
| `main/content-css.ts`              | `buildContentCss()`: the one stylesheet injected into SoundCloud's page (pure, tested)                                                                                 |
| `main/window-glass.ts`             | Loads the Windows addon and enables or disables the native backdrop (§17)                                                                                              |
| `main/themes.ts`                   | `listThemes()`, `findTheme()`, hot reload (`watchUserThemes`), editable copies, `soundCloudPaletteCss()`; reads `resources/themes/` and `<userData>/themes/` (§17)     |
| `main/languages.ts`                | The language files, shipped and the user's, and which one the app speaks: `startLanguage()` before anything is shown, `listLanguages()`, `openLanguagesFolder()` (§24) |
| `main/theme-pictures.ts`           | A picture of SoundCloud's page wearing each theme for the gallery: shipped ones, then the user's own, taken a few seconds after a theme is on screen (§17)             |
| `main/background.ts`               | The Background setting's own picture: the open dialog, shrinking it to our JPEG in the profile, `pictureDataUri()`, `pictureThumbnail()` (§17)                         |
| `main/chrome-theme.ts`             | A theme's `chrome` sections into our own views: `themeChromeView()`, `setChromeTheme()`                                                                                |
| `main/blocker.ts` + `net-rules.ts` | Ad/tracker blocking and the never-filter allowlist                                                                                                                     |
| `main/diagnostics.ts`              | Dev-only network and page-error log, `whoAnswered()` (SoundCloud vs DataDome)                                                                                          |
| `main/tray.ts`                     | Tray icon and menu; its Play/Pause, Next and Previous go through `main/playback.ts` (§23)                                                                              |
| `main/updater.ts`                  | The auto-updater over electron-updater: when to check, download and install, the notification, `getUpdateStatus` for settings (§20)                                    |
| `main/relaunch.ts`                 | `relaunchAfterQuit()`: every restart, so a relaunched copy can start on Linux and from an AppImage (§1)                                                                |
| `main/go-to-url.ts`                | `resolveGoToUrl()` for the menu's "Go to URL" prompt                                                                                                                   |
| `main/focus-cycle.ts`              | Where F6 / Shift+F6 moves focus (`moveFocusFrom`): the bar, the page and our panels; the keys are `main/shortcuts.ts`'s                                                |
| `main/shortcuts.ts`                | Every shortcut in Settings → Shortcuts: in-window keys in `before-input-event`, opted-in keys via `globalShortcut` (§23)                                               |
| `main/playback.ts`                 | Playback control, the one way to SoundCloud's player from outside its page; the volume keys (§23)                                                                      |
| `main/start-page.ts`               | "On startup, open": `startUrl()` for the first load, `rememberLastPage()` keeps `<userData>/last-page.json` for "Where you left off"                                   |
| `main/sign-out-loop.ts`            | `watchSignOutLoop()`: SoundCloud's page signing itself out over and over on a sign-in it cannot clear; clears that sign-in (§10)                                       |
| `main/onboarding.ts`               | The first-run welcome's record in the profile (`<userData>/onboarding.json`): `shouldOnboard()`, `recordOnboardingFinished()` (§9)                                     |
| `main/plugins.ts`                  | The plugin service: finds plugins, records approvals, runs each in its own process, answers its calls (§16)                                                            |
| `main/plugin-host.ts`              | The entry point of a plugin's own utility process: relays messages, makes its https requests                                                                           |
| `main/plugin-words.ts`             | A plugin's own texts in the app's language, then in English: built-ins' from the app's language files, the user's from the plugin's `languages/` (§16, §24)            |
| `main/plugin-sandbox.ts`           | `runPlugin()`: the `vm` context and the `bsc` API. No Electron, so it is tested directly                                                                               |
| `main/downloads.ts`                | `saveDownload()`: a plugin's `bsc.downloads.save`, every part into a `.part` file, renamed only once all is written (§16)                                              |
| `main/secrets.ts`                  | `safeStorage`-encrypted secrets, namespaced; refuses where there is no real encryption                                                                                 |
| `main/json-file.ts`                | Crash-safe JSON files in the profile: write to a temp file, then rename                                                                                                |
| `main/env.ts`                      | `isDev`                                                                                                                                                                |

### Key shared files

| File                        | Owns                                                                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `shared/ipc.ts`             | `CH` (every channel name), `ChromeApi` (the `window.bsc` type), `NavState`, `WindowState`                                                                                            |
| `shared/language.ts`        | `t()`: every text on screen, by its key in en.json, with `{placeholders}` and plural forms; `setLanguage`, `optionalText`, `splitTags`, `directionOf` (§24)                          |
| `shared/language-file.ts`   | What a language file may hold: `readLanguageFile()` (its mistakes, what it misses), `keysToTranslate()`, `languageCode()`, `pickLanguage()`                                          |
| `shared/setting-words.ts`   | A setting's words from en.json: `settingLabel`, `settingHelp`, `optionLabel`, `sectionLabel`, `groupLabel`, `appliesNote`                                                            |
| `shared/settings-schema.ts` | `SETTINGS`, `SECTIONS`, `Settings`, `SettingKey`, `coerce`, `coerceAll`, `defaults`: what each setting is, none of its words                                                         |
| `shared/changelog.ts`       | `changelogEntry()`: one version's entry of CHANGELOG.md as plain blocks, for Settings → About's "What's new" (never markup)                                                          |
| `shared/theme-pictures.ts`  | `pictureBox()`, `composeLayers()` (our views' captures into one picture of the whole window), `mostlyOneColour()` (a page that has not drawn yet)                                    |
| `shared/settings-search.ts` | Search in Settings: `searchSettings()` (every word, name matches first), `markMatches()`, `otherEntries()` (the buttons and keys that are not schema rows)                           |
| `shared/now-playing.ts`     | `PlayerReading`, `NowPlaying`, `readNowPlaying()` and its cleaners                                                                                                                   |
| `shared/page-theme.ts`      | `PageTheme`, `detectPageTheme()`, `overlayTheme()` (a theme's `@mode` beats SoundCloud's setting)                                                                                    |
| `shared/context-menu.ts`    | `ContextMenuRequest`, `CONTEXT_MENU_ACTIONS`, `cleanUrl`, `shortUrl`, `elide`                                                                                                        |
| `shared/start-page.ts`      | `START_PAGE_URLS`, `startPageUrl()`, `pageToRemember()` (only soundcloud.com pages; never `/logout` or a sign-in step)                                                               |
| `shared/sign-out-loop.ts`   | `isLogoutUrl()`, `noteLogout()`, `SIGN_OUT_LOOP`: when trips to `/logout` are that loop rather than a sign-out                                                                       |
| `shared/onboarding.ts`      | `needsOnboarding()`, `readOnboardingRecord()`: whether a launch opens with the welcome (a profile with no settings yet, or left unfinished)                                          |
| `shared/focus-cycle.ts`     | `focusCycle()`, `nextFocusArea()`: the order F6 moves through                                                                                                                        |
| `shared/shortcuts.ts`       | Keys: `keyName()`, `pressToKeys()`, `normalizeKeys()`, `parseKeys()`, `matchesKeys()`, `refusal()`, `heldBy()`, `keyLabels()`, `ShortcutStatus`, `nextZoom()`                        |
| `shared/playback.ts`        | Linux's half of playback control, pure: `mprisNameFor()`, `ourSinkInputs()`, `nextVolume()`                                                                                          |
| `shared/presence.ts`        | `Activity`, `buildActivity()` (the Discord card), `sameActivity()`, `PRESENCE_LOGO`                                                                                                  |
| `shared/lyrics.ts`          | `LyricsState`, `parseLrc()`, `currentLineIndex()`, `playbackPosition()`, `lyricsQueries()`, `bestMatch()`                                                                            |
| `shared/lyric-clock.ts`     | `lyricClock()`: which lyric line is being sung, one timer per line, for the pane and the showcase                                                                                    |
| `shared/audio.ts`           | `AudioFilter`, `readAudioFilters()`, `readAudioPitch()`, `combinePitch()`, `filterResponseDb()` (Web Audio's own maths), `headroomDb()`, `readAudioReport()`, the no-sound check     |
| `shared/equaliser.ts`       | `graphicEqualiser()` (gains to filters that pass through them), stored gains, `bandLabel()`, `gainLabel()`                                                                           |
| `shared/visualizer.ts`      | `VisualFrame`, `bandLevels()` (log bands, their dB scale), `readVisualFrame()`, `readVisualizerConfig()`, the layouts, `follow()`, `nextPeak()`, MilkDrop's `readPresetPack()` (§22) |
| `shared/pitch.ts`           | A `pitch` setting's stored semitones (`parseSemitones`), and its words: `semitoneWords()`, `semitoneLabel()`                                                                         |
| `shared/showcase.ts`        | `artworkColour()`, `showcaseBackdrop()`, `showcaseInks()` (the showcase colours, contrast-checked), `artworkSources()`, `formatClock()`                                              |
| `shared/page-status.ts`     | `PageStatus`, `describePageStatus()` (every word on that view), `describeLoadFailure()`, `retryDelay()`                                                                              |
| `shared/themes.ts`          | `ThemeSummary`, `parseThemeMetadata()`, `splitThemeTargets()`, `chromeCssFor()`, `contentCssOf()`, `coverCss()`                                                                      |
| `shared/identity.ts`        | `Identity`, `buildUserAgent()`, `leaksAppIdentity()`, `pageLanguages()`, `acceptLanguages()`                                                                                         |
| `shared/plugins.ts`         | `readManifest()`, permissions, `readHostMessage()`, `callAllowed()`, `PluginView`                                                                                                    |
| `shared/downloads.ts`       | `readDownloadRequest()`, `safeFileName()` (no Windows-forbidden characters, paths or device names), `numberedFileName()`                                                             |
| `shared/plugin-api.ts`      | `PluginApi`: the `bsc` object a plugin gets. The contract, for code and for docs                                                                                                     |
| `shared/updates.ts`         | `installKind()`, `updateReach()`, `UpdateStatus`, `describeUpdateStatus()` (every word of the update line), `readUpdateError()`                                                      |

---

## 4. The window: one BaseWindow, stacked views

There is no BrowserWindow. `createShell()` builds a frameless `BaseWindow` and stacks
`WebContentsView`s in it. Our UI is never injected into SoundCloud's page; it is drawn in separate
views composited above it. Everything is held on the `Shell` object (`src/main/window.ts`).

| `Shell` field    | Renderer entry             | Preload       | Lifetime                                                                                                                                                                                                           |
| ---------------- | -------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `header`         | `renderer/header`          | `chrome.cjs`  | Always. Hidden (`setVisible(false)`) while SoundCloud owns the top, except while Settings is open                                                                                                                  |
| `content`        | soundcloud.com             | `content.cjs` | Always. Loads `https://soundcloud.com/discover` once Widevine is ready (`loadSoundCloud`)                                                                                                                          |
| `settings`       | `renderer/settings`        | `chrome.cjs`  | Created on open, destroyed on close (`toggleSettings`/`closeSettings`); a page over everything below our bar, which shows while it is open                                                                         |
| `onboarding`     | `renderer/onboarding`      | `chrome.cjs`  | Exists while the first-run welcome is open (`openOnboarding`/`closeOnboarding`): on a profile's first launch, and from Settings → About; a page below our bar, like Settings, which opens above it                 |
| `embedded`       | `renderer/embedded`        | `chrome.cjs`  | Exists while `appearance.hideMenuBar` is on; window buttons over SoundCloud's header                                                                                                                               |
| `player`         | `renderer/player`          | `chrome.cjs`  | Exists while `appearance.playerButtons` is on; buttons at the right end of SoundCloud's play bar                                                                                                                   |
| `contextMenu`    | `renderer/context-menu`    | `chrome.cjs`  | Created once (`attachContextMenu`), hidden between uses                                                                                                                                                            |
| `status`         | `renderer/status`          | `chrome.cjs`  | Exists while `pageStatus` is set: SoundCloud's page cannot be shown (`showPageStatus`/`clearPageStatus`)                                                                                                           |
| `lyrics`         | `renderer/lyrics`          | `chrome.cjs`  | Exists while the lyrics pane is open (`toggleLyrics`/`closeLyrics`); docked right, between SoundCloud's header and play bar                                                                                        |
| `showcase`       | `renderer/showcase`        | `chrome.cjs`  | Exists while the full-screen showcase is open (`openShowcase`/`closeShowcase`); covers the whole window, which goes full screen with it                                                                            |
| `visualStrip`    | `renderer/visual-strip`    | `chrome.cjs`  | Exists while the Visualizer plugin chose a look for the strip (`setVisualStrip`); stands on SoundCloud's player bar while a track is loaded, and steps aside for the pointer (§22)                                 |
| `visualView`     | `renderer/visual-view`     | `chrome.cjs`  | Exists while the Visualizer's view of its own is open (`toggleVisualView`/`closeVisualView`), and can open only while the plugin chose a look for it; over SoundCloud's page area, beside the lyrics pane (§22)    |
| `visualBackdrop` | `renderer/visual-backdrop` | `chrome.cjs`  | Exists while the Visualizer plugin chose a look behind the page (`setVisualBackdropWanted`); the bottom view of the window, UNDER SoundCloud's page, which is see-through while it exists (§22, "Behind the page") |

One view of ours is not on the `Shell`: the audio engine's (`renderer/audio`), which is never
shown and never added to the window. `main/audio.ts` owns it, makes it only while a plugin asks for
a change to the sound, and closes it when the window closes (§21).

Rules that hold this together:

- **Header auto-hide uses the embedded controls.** `layout()` owns their visibility. A
  main-process pointer watcher reveals the header at the top edge. The page stylesheet slides the
  header away with a transform and keeps its measured height. Three rules, each from a bug found
  in review (2026-11-11): the hiding sheet is re-decided in `layout()` whenever `embeddedShowing`
  flips, since turning the setting on runs before the layout that gives SoundCloud's header the
  window; the watcher runs only while the window is focused, started by the window's `focus` and
  stopped by its `blur` (`shell.windowFocused`, never `isFocused()`, which could still answer
  false just after `focus`); and the header stays while the keyboard is in it
  (`:has(:focus-visible)` in `headerHiddenCss`), so typing in SoundCloud's search box never
  chases it away.

- **`layout()` is the only place that decides where views sit** and whether our 32px bar shows.
  Any new view must be positioned from `layout()`. `window.test.ts` scans the source to pin this.
- **Overlays over SoundCloud reserve their space with CSS.** A transparent view on top of
  SoundCloud's controls would leave them visible but dead to clicks, so `applyContentCss` injects
  padding of at least the overlay's width. Reservation and overlay must always agree.
- **Zoom:** the content view is zoomable and our views are not. SoundCloud CSS pixels × zoom =
  window pixels. Measured constants: `HEADER_HEIGHT` 32, SoundCloud header 46 CSS px, play bar
  48 CSS px, `EMBEDDED_WIDTH` 184 (50 on macOS; 52px of it is a drag handle), `PLAYER_BUTTONS_WIDTH` 92, `MIN_EMBED_WIDTH` 800
  (= window `minWidth`), `COMPACT_HEADER_WIDTH` 1100, `FIT_HEADER_WIDTH` 1000.
- **While a page status hides SoundCloud's page, our own bar comes back** and the `embedded` and
  `player` overlays hide: there is no SoundCloud header or play bar under them. `layout()` derives
  this from `hidesPage(shell.pageStatus)`. A hang is the exception — it is a dialog over a page
  that is still there.
- **While Settings or the first-run welcome is open, our own bar shows above it** whatever the
  bar setting says (`ourPageOpen` in `layout()`; the welcome is laid out exactly as Settings is,
  and stacked above the page status and the overlays, with Settings above it)
  (`barShows` in `layout()`), so the window can always be moved and closed and the gear closes
  it, and Settings always sits at `HEADER_HEIGHT`. The bar is laid over the top of SoundCloud's
  page instead of pushing it down: `content` keeps its bounds, or the page would jump under
  Settings as it fades. The window buttons over SoundCloud's header hide under it, and F6's
  "bar" is ours (`viewFor`). Settings is opaque, so the Visualizer's strip and view of its own
  count as not drawn while it is open, and the engine stops listening for them (§22).
- `BaseWindow` does not own its views: the `closed` handler in `index.ts` closes each view's
  `webContents` explicitly. A new view goes in that list.
- Closing hides the window, keeping playback alive, on macOS always and elsewhere while "Minimize
  to tray on close" is on (`keepsRunningWhenClosed` in index.ts); the tray icon, or starting the
  app again, brings it back. Quit (the tray menu, so `before-quit`) really quits, and so does a
  Windows shutdown or log-off, which sends no `before-quit`, only the window's `session-end`.

**Startup order** (`index.ts`): IPC, the ad-block engine, then the window — and only then the wait
for Widevine (`components.whenReady()`). `createShell` does not load SoundCloud; `loadSoundCloud`
runs once Widevine is ready, because a page making EME calls before that gets no Widevine and its
protected tracks skip. A view created before Widevine is ready does get it once it navigates
(measured), which is what makes this order safe. If Widevine fails, SoundCloud is not loaded and
the page status says why, with Restart, Continue without Widevine and Quit. **Continuing is never
automatic**: it brings back the auto-skip bug on purpose, for that launch only (nothing is saved),
and Settings says so (`getWidevineSkipped`). After one failure every later `whenReady()` returns
the same rejection, but Chromium's updater keeps retrying by itself, and a CDM it installs late
works in the running app, in views made before and after (measured 2026-10-28). So
`watchForLateWidevine` reads `components.status()` every 15s and, when Widevine arrives, opens
SoundCloud from the failure screen or simply ends a launch that went on without it, with no
reload. The window shows when the header paints, or after
3s, a header load failure or a header crash, whichever is first (`showWhenChromeIsReady`): it must
never stay invisible. A failure before any window exists gets `dialog.showErrorBox`.

Every view is created with the same `webPreferences` — copy them, do not loosen them:
`nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, devTools: isDev`
(plus `preload`). Then `hardenSession(view.webContents.session, shell.identity)` and
`routeNewWindowsToBrowser(view.webContents)`. Overlays also call
`view.setBackgroundColor('#00000000')`.

---

## 5. IPC and `window.bsc`

All channel names live in `CH` in `src/shared/ipc.ts`. Never write a channel string inline —
with one exception: `src/preload/content.ts` writes its own channel strings as literals, because
importing `@shared/ipc` from both preloads makes Rollup emit a shared chunk that a sandboxed
preload cannot `require`, and the preload then fails to load silently. `content.test.ts` pins the
literals to `CH`. The same applies to any runtime import shared by `chrome.ts` and `content.ts`;
type-only imports are fine.

`window.bsc` (type `ChromeApi`, implemented in `src/preload/chrome.ts`) exists only in our own
views:

| Method                                                      | Kind           | Main accepts it from (sender check)                                                                                                 |
| ----------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `platform`                                                  | value          | —                                                                                                                                   |
| `language`                                                  | value          | any view of ours, not SoundCloud's page; the one `sendSync`, asked by the preload as a view opens, so main must always answer (§24) |
| `listLanguages`, `openLanguagesFolder`                      | invoke/send    | `fromSettingsUi`; the folder takes no path                                                                                          |
| `minimize`, `maximizeToggle`, `close`                       | send           | `fromChrome` = header, embedded                                                                                                     |
| `back`, `forward`, `reload`, `stop`                         | send           | `fromChrome`; `stop` while `NavState.loading`; `reload` from the settings view too ("Reload SoundCloud")                            |
| `toggleSettings`, `toggleMenuBar`                           | send           | `fromChrome`                                                                                                                        |
| `closeSettings`                                             | send           | the settings view only                                                                                                              |
| `getSettings`, `setSetting`, `listThemes`                   | invoke         | `fromSettingsUi` = header, embedded, settings, onboarding                                                                           |
| `copyTheme`, `openThemesFolder`, `openThemeFile`            | invoke/send    | `fromSettingsUi`; none takes a path                                                                                                 |
| `getBackgroundPicture`, `chooseBackgroundPicture`           | invoke         | `fromSettingsUi`; main shows the dialog, so no path ever crosses IPC                                                                |
| `getThemePictures`, `onThemePicturesChanged`                | invoke/sub     | `fromSettingsUi`; `data:` JPEGs by theme id, pushed to the settings view when one is taken (§17)                                    |
| `onThemesChanged`                                           | subscribe      | pushed to the settings view when the themes folder changes                                                                          |
| `contextMenuAction`, `goToUrl`, `closeContextMenu`          | send/invoke    | the context-menu view only                                                                                                          |
| `getNowPlaying`                                             | invoke         | `fromOurViews` = header, settings, embedded, player, contextMenu, status, lyrics, showcase, visualView                              |
| `onNavState`                                                | subscribe      | pushed to header                                                                                                                    |
| `onWindowState`                                             | subscribe      | pushed to header, embedded                                                                                                          |
| `onSettingsChanged`                                         | subscribe      | pushed to header, settings, onboarding (`broadcastSettings`)                                                                        |
| `onPageTheme`                                               | subscribe      | pushed to embedded, player, the Visualizer strip (and on their load)                                                                |
| `onContextMenu`                                             | subscribe      | pushed to the context-menu view                                                                                                     |
| `onNowPlaying`                                              | subscribe      | pushed to all nine of our views (`broadcastNowPlaying`)                                                                             |
| `toggleLyrics`                                              | send           | `fromChrome`, or the player-bar view                                                                                                |
| `closeLyrics`, `retryLyrics`, `nudgeLyrics`                 | send           | the lyrics view only; a nudge must be exactly ±0.5                                                                                  |
| `getLyrics`                                                 | invoke         | the lyrics view or the showcase                                                                                                     |
| `onLyrics`                                                  | subscribe      | pushed to the lyrics view and the showcase (`onLyricsChange`)                                                                       |
| `onLyricsShown`                                             | subscribe      | pushed to the player view: whether the pane is open                                                                                 |
| `openShowcase`                                              | send           | `fromChrome`, or the player-bar view                                                                                                |
| `closeShowcase`                                             | send           | the showcase view only                                                                                                              |
| `showcasePlayback`, `showcaseVolume`, `getShowcaseControls` | send/invoke    | the showcase view only; through `main/playback.ts` (§19, §23)                                                                       |
| `onAudioConfig`, `reportAudio`                              | subscribe/send | the audio engine's view only (`isAudioView`); reports are shaped by `readAudioReport`                                               |
| `reportVisualFrame`                                         | send           | the audio engine's view only (`isAudioView`); every frame shaped by `readVisualFrame`                                               |
| `onVisualFrame`                                             | subscribe      | to the showcase, the strip, the view of its own and the backdrop while drawn, ~60 a second; channels for MilkDrop                   |
| `getVisualizer`, `onVisualizer`                             | invoke/sub     | the showcase, the strip, the view or the backdrop (`fromShowcase`, `fromVisualStrip`, `fromVisualView`, `fromVisualBackdrop`)       |
| `onVisualBackdropStep`                                      | subscribe      | pushed to the backdrop: step MilkDrop's preset ±1, from its shortcuts or the right-click menu                                       |
| `toggleVisualView`                                          | send           | `fromChrome`, or the player-bar view                                                                                                |
| `closeVisualView`                                           | send           | the view of its own only                                                                                                            |
| `reportVisualViewLook`                                      | send           | the view of its own only; one of its looks, so the engine sends MilkDrop the channels                                               |
| `onVisualViewState`                                         | subscribe      | pushed to the player view: whether the view of its own can open, and whether it is open                                             |
| `downloadPlaying`                                           | send           | the player view only; to the plugin offering Download (`pressDownload`, main/plugins.ts)                                            |
| `onDownloadButton`                                          | subscribe      | pushed to the player view: whether a plugin offers Download, and whether a press is being answered                                  |
| `pageStatusAction`                                          | send           | the status view only; re-checked against `shell.pageStatus`                                                                         |
| `onPageStatus`                                              | subscribe      | pushed to the status view (on its load and on every change)                                                                         |
| `listPlugins`, `setPluginEnabled`, `setPluginSetting`       | invoke         | `fromSettingsUi`; the two setters answer `{ plugins, error }`                                                                       |
| `pluginAction`, `openPluginsFolder`                         | send           | `fromSettingsUi`                                                                                                                    |
| `onPluginsChanged`                                          | subscribe      | pushed to the settings view and the welcome while open (`broadcastPlugins`)                                                         |
| `getSafeMode`                                               | invoke         | `fromSettingsUi`; `true` when started with `--safe-mode`                                                                            |
| `getSettingsAtLaunch`                                       | invoke         | `fromSettingsUi`; the `applies: 'restart'` settings as this launch read them                                                        |
| `restartApp`                                                | send           | the settings view only; `relaunchAfterQuit()` then quit ("Restart now")                                                             |
| `importBrowserSession`                                      | invoke         | the settings view, or the welcome's sign-in step; main shows the file dialog                                                        |
| `finishOnboarding`                                          | send           | the welcome only; closes it, then SoundCloud's sign-in page when asked (`firstPage`)                                                |
| `openOnboarding`                                            | send           | the settings view only ("Show the welcome again" in About)                                                                          |
| `getGlassStatus`                                            | invoke         | `fromSettingsUi`; `GlassStatus`: whether Glass is under the window, or why not                                                      |
| `getShortcutStatus`, `onShortcutStatus`                     | invoke/sub     | `fromSettingsUi`; pushed to the settings view (`broadcastShortcutStatus`)                                                           |
| `recordingShortcut`                                         | send           | the settings view only; no shortcut answers while it records (§23)                                                                  |
| (no method) `CH.focusArrived`                               | pushed         | to the view F6 moved focus into; the chrome preload itself puts focus on a control                                                  |
| `getWidevineSkipped`                                        | invoke         | `fromSettingsUi`; `true` after "Continue without Widevine", until Widevine arrives                                                  |
| `resetSettings`, `clearSiteData`                            | invoke         | the settings view only (`fromSettingsView`); each answers whether it worked                                                         |
| `getPresenceStatus`, `retryPresence`                        | invoke/send    | `fromSettingsUi`                                                                                                                    |
| `onPresenceStatus`                                          | subscribe      | pushed to the settings view while it is open (`broadcastPresenceStatus`)                                                            |
| `getUpdateStatus`, `updateAction`                           | invoke/send    | `fromSettingsUi`; the action must pass `isUpdateAction`                                                                             |
| `onUpdateStatus`                                            | subscribe      | pushed to the settings view while it is open (`broadcastUpdateStatus`)                                                              |

Every `on…` returns an unsubscribe function. A new view that needs one of the gated methods must
be added to that sender check, and to the matching broadcast list if it needs pushes.

**Adding an IPC capability:**

1. Add the channel(s) to `CH`.
2. Add the method to `ChromeApi` with a doc comment saying what it carries and how often.
3. Implement it in `chrome.ts`: `ipcRenderer.send` / `ipcRenderer.invoke` / `subscribe(channel, cb)`.
4. Register the handler in `registerIpc()` in `index.ts` with a sender check. Treat every payload
   as `unknown` and validate it (`coerce`, `isContextMenuAction`, `readNowPlaying`, …).
5. If main pushes it, broadcast with the `for (const view of [...]) if (view && !isDestroyed()) send`
   pattern.
6. `index.test.ts` mocks views' `webContents` (`isDestroyed`, `close`, `setZoomFactor`, `on`,
   `send`). Calling a new `webContents` method from `index.ts` means adding it to that mock.
7. `ipc-channels.test.ts` reads main and both preloads and fails until both ends exist: a channel
   a view sends with no handler, a handler nothing calls, a push nobody listens for, a second
   handler, or a `CH` entry nothing uses. Name channels as `CH.x` (never a variable) so it sees
   them.

---

## 6. Writing a renderer (view)

Each view is `src/renderer/<entry>/{index.html, main.ts, <Name>.svelte}`.

- `main.ts` is always: import `'../tokens.css'`, then `startView(Component)` from
  `lib/start-view.ts`, which sets the language and the direction before it mounts into `#app`
  (§24). The one exception is `renderer/audio`, which has no UI: its `main.ts` is the audio engine's
  graph and mounts nothing (§21).
- **No text in the component.** Every word someone reads or hears is `t('its.key')`, its English in
  `resources/languages/en.json` (§24); `language-texts.test.ts` parses the components for others.
- **Start and end, not left and right**, in our own panels (`margin-inline-start`,
  `inset-inline-end`, `text-align: start`), so they turn round for a language written from right to
  left. What lines up with SoundCloud's page, or is not reading order (the bar, the player buttons,
  graphs, progress, key chips), says `dir="ltr"` instead (DESIGN.md, "Languages").
- `index.html` carries the CSP — copy it exactly:
  `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'`.
  No remote scripts, styles or fonts, ever. **Artwork from `https://*.sndcdn.com` is blocked by
  this CSP**: a view that shows artwork must add exactly that origin to its own `img-src`, nothing
  broader. The audio engine's view adds `'wasm-unsafe-eval'` to `script-src` for its pitch
  shifter (§21), which allows WebAssembly and nothing else; the showcase and the Visualizer's
  view of its own add it too, for MilkDrop's presets (§22). Settings adds the artwork host for the
  Discord card's preview and the Background's tile. `renderer-csp.test.ts` holds every view to the
  standard policy or its one named exception.
- Svelte 5 runes only: `$state`, `$derived`, `$effect`, `$props`. Event attributes (`onclick`), not
  `on:click`. Subscribe in `onMount` and return the cleanup:

  ```svelte
  <script lang="ts">
    import { onMount } from 'svelte'
    import type { NowPlaying } from '@shared/now-playing'

    let nowPlaying = $state<NowPlaying | null>(null)

    onMount(() => {
      // Subscribe first, then read, so no change can slip between the two.
      const stop = window.bsc.onNowPlaying((np) => {
        nowPlaying = np
      })
      void window.bsc.getNowPlaying().then((np) => (nowPlaying = np))
      return stop
    })
  </script>
  ```

- **An `on…` callback has a block body and returns nothing.** The preload calls it across the
  context bridge, which copies the return value back too; `(np) => (nowPlaying = np)` returns the
  `$state` Proxy, which cannot be copied, and threw "An object could not be cloned" on every push
  (found in the packaged build, 2026-10-27). A `.then(...)` on an invoke result is not called by
  the bridge, so it may stay an expression. `src/preload/chrome.test.ts` scans for it.

- Import shared types with `import type` (ESLint enforces it). Shared runtime helpers from
  `@shared/*` are fine in renderers.
- A view drawn over SoundCloud is transparent all the way down:
  `:global(html), :global(body) { background: transparent; overflow: hidden; }`.
- **Two colour sources.** Our own surfaces (header, settings, menu) follow
  `appearance.colorScheme`, which main applies through `nativeTheme.themeSource`, so tokens.css's
  `prefers-color-scheme` block just works — no IPC. Overlays drawn ON SoundCloud's bars follow
  SoundCloud's own light/dark setting instead — or the selected theme's `@mode`, which wins
  (`overlayTheme`, §17): subscribe to `onPageTheme` and switch a class (see `Player.svelte`,
  `Embedded.svelte`). Override tokens locally in that case, e.g. `--bsc-bg-hover`.
- Reuse `lib/WindowControls.svelte` for minimize/maximize/close; it hides itself on macOS.
- Dialog-style views close in two steps: set state so the outro plays, then tell main to destroy
  the view on `onoutroend`, with a timer backstop (`Settings.svelte`).

**Adding a new view, end to end:**

1. `src/renderer/<entry>/` with the three files above.
2. Add the HTML to `renderer.build.rollupOptions.input` in `electron.vite.config.ts`.
3. Add the entry name to the `rendererUrl()` union in `window.ts`.
4. Add a `Shell` field, create the view with the standard `webPreferences` (section 4), harden
   its session, load `rendererUrl('<entry>')`.
5. Position it from `layout()`. Close it in the `closed` handler in `index.ts`.
6. Add it to the sender checks and broadcast lists it needs (section 5). If it sits over
   SoundCloud, call `sendPageThemeOnLoad` and include it in `setPageTheme`'s list.
7. In dev, `enableDevToolsShortcut(view)` so F12 works on it.

### Design rules for our UI (full spec: `docs/DESIGN.md`)

- Colour only through `--bsc-*` tokens in `src/renderer/tokens.css`; each is defined for light and
  dark. A literal hex elsewhere is a bug — except `#fff` on the close button's danger hover and on
  the switch's knob over the accent, the Light or dark pictures (`SettingFigure.svelte`), drawn in
  each mode's own token values whatever the panel is in, and overlays that must match SoundCloud's
  own bar colours.
- Theming contract: `--bsc-*` tokens plus `data-bsc-*` attributes on every themable region are the
  public API for user themes. Add `data-bsc-…` to new regions. Never rely on Svelte's hash classes.
  No Shadow DOM anywhere.
- System font stack only, no webfonts. Nothing larger than 15px, outside the named exceptions
  (lyric lines, the showcase, the welcome's questions). Sizes: 15 title, 14 body, 13 label, 12
  caption, 11 uppercase overline (only for "Not implemented yet").
- Two radii: 6px for controls, 10px for floating surfaces (a switch's knob and a slider's are
  3px, concentric inside the 6px track; the one slider style is tokens.css's). One shadow
  (`0 12px 40px rgb(0 0 0 / 35%), 0 2px 8px rgb(0 0 0 / 20%)`), only on things that float and take
  input; dialogs add the scrim `rgb(0 0 0 / 45%)`, transient menus do not.
- Chrome buttons: 30×26, transparent at rest, `--bsc-bg-hover` wash on hover, no transition,
  `cursor: default`. Focus: `outline: 2px solid var(--bsc-focus); outline-offset: -2px`, never
  the accent directly: `--bsc-focus` follows it, and a theme with a quiet accent sets it apart.
- Icons: 24-unit viewBox drawn at 15×15, `fill: none`, `stroke: currentcolor`, stroke-width 1.6,
  round caps and joins.
- The accent (`#f50` in dark, `#e64d00` in light, where `#f50` is under 3:1) marks state (focus,
  selected, on), never decoration. Tests hold the defaults and every bundled theme's accent and
  focus ring to 3:1 against `--bsc-bg-primary`.
- **Forced colours** (Windows contrast themes): `tokens.css` maps every token to a system colour,
  so draw with tokens and it keeps working. A literal colour sinks into Canvas there.
- **Keyboard between views is F6 / Shift+F6** by default (changeable in Settings → Shortcuts, heard
  by `main/shortcuts.ts`; where focus goes is `main/focus-cycle.ts`, order in
  `shared/focus-cycle.ts`): bar → page → lyrics → player, or bar ↔ Settings while it is open. A new
  view gets it for free (`web-contents-created`); it lands on the control the view last had, the
  one marked `data-bsc-focus-first`, or its first, with the ring drawn by the preload
  (`focusArrived`). A new view with its own focus order adds itself to `focusCycle`/`viewFor`.
- Motion: dialogs 180ms fly (14px) + fade with `cubicOut`; menus 100ms fade-in, no exit.
  `prefers-reduced-motion` sets durations to 0.
- The 32px bar never grows; new affordances go in settings or an overlay.
- **Say what does not work.** An unbuilt feature renders disabled with "Not implemented yet", never
  as a control that silently does nothing.
- Accessibility target is WCAG 2.2 AA: real `<button>`s (scrims and backdrops too), labels, roles,
  full keyboard operation, visible focus.

---

## 7. SoundCloud's page: the content preload contract

`src/preload/content.ts` is the whole of our presence inside soundcloud.com. Rules, each from a bug
already shipped once:

1. **Never write into SoundCloud's DOM.** No `innerHTML`, `insertAdjacentHTML`, `appendChild`,
   `setAttribute`, `.remove()`, no insertion into their containers. Reading is fine.
2. **Read-only, event-driven, isolated world.** `MutationObserver` and passive capture listeners
   only, through the `observe()` / `listen()` helpers (wrapped in try/catch, torn down on
   `pagehide`). **No polling**: no `setInterval`, no `requestAnimationFrame`, no self-recursive
   `setTimeout`. `content.test.ts` scans for these.
3. **Expose nothing to the page.** No `contextBridge`, no globals — the page must not be able to
   detect us. Results go to main over `ipcRenderer.send`, never `console.log`.
4. **Cosmetic changes are CSS only**, injected by main with `webContents.insertCSS()`
   (`applyContentCss` → `buildContentCss`, re-applied on every load). The selected theme goes
   after the overridable basics (and right after SoundCloud's palette for its `@mode`, §17) and
   **before** the overlay reservations and layout settings, so no theme can slide SoundCloud's
   controls under our transparent buttons. Swap a stylesheet by
   inserting the new one before removing the old, or the page flashes unstyled.
5. **No synthetic input on SoundCloud's controls** — no `.click()`, no `dispatchEvent`, no
   `sendInputEvent`. Implicated in the like/follow blocks.
6. **Style only the same-origin `/n/` frame.** Main builds the frame stylesheet and sends it to
   the top-level preload. `watchStyledFrame()` uses Electron's frame CSS API and reapplies it
   on frame loads. Keep the URL allowlist in `shared/frames.ts` and leave subframe preloads off.

Patterns:

- Every SoundCloud class name we read lives in `src/preload/soundcloud-selectors.ts`
  (`PLAYER_BAR`). A redesign should be a one-file fix there. A stale selector reads as empty and
  the feature goes quiet; nothing throws.
- The preload sends **raw readings**; main interprets them with a pure function in `src/shared/`
  (`detectPageTheme`, `readNowPlaying`) that has unit tests. Keep judgement out of the preload.
- Main validates every message from the page: `fromSoundCloudPage` requires the content view's top
  frame on an https soundcloud.com URL.
- Waiting for an element: observe `document.body` (`childList`, `subtree`) and stop as soon as it
  appears. SoundCloud's player bar (`.playControls`) is drawn after DOMContentLoaded and then
  survives in-app navigation (measured).
- **Page lifecycle.** Watchers are torn down only on a real unload: a `pagehide` that is
  `isTrusted` and not `persisted`. Never act on a lifecycle event without checking `isTrusted` —
  the page can dispatch fake ones, and a single fake `pagehide` once switched every watcher off.
  Electron keeps the back/forward cache off and SoundCloud's pages are `Cache-Control: no-store`
  (both measured), so Back to another document is always a fresh load where the preload runs
  again. Each watcher still returns a `ReportAgain`, which the `pageshow` listener in `start()`
  calls on a genuine restore; a new watcher must return one and be added there.

---

## 8. Now playing

```
content.ts watchPlayer()  --CH.trackUpdate (PlayerReading)-->  index.ts fromSoundCloudPage
  --> readNowPlaying()  --> setNowPlaying()  (main/now-playing.ts)
  --> onNowPlayingChange listeners (main-side consumers)
  --> broadcastNowPlaying() --CH.nowPlayingChanged--> window.bsc.onNowPlaying (our views)
```

- `NowPlaying` = `{ title, artist, url, artwork, elapsed, duration, playing, liked }`. `url` is the
  track page with no query; `artwork` is the 500×500 sndcdn image; `elapsed`/`duration` are whole
  seconds; empty string or 0 when unreadable. `null` means nothing is loaded. `url` comes from
  the title's link, else the artwork's, else the uploader's page joined to the rest of the
  title's (`trackLink`): SoundCloud once linked a track as `/undefined/<slug>` (2026-10-29),
  which `trackUrl` refuses rather than send the Discord card to a page that does not exist.
- **`duration` is the seek bar's `aria-valuemax`, never the clock beside it alone**
  (`trackLength`). A click on that clock turns it into the time left, `-3:25`, and SoundCloud
  keeps the choice in its storage, with its volume (`showTimeRemaining`). Read as a clock, that
  was a length of 0: for anyone in that mode the Last.fm plugin announced every track and
  scrobbled none, the Discord card had no end time and lyrics were matched without a length
  (#132; seen in the dev app 2026-12-07 as `0:00 / 0:00`, and `0:00 / 3:25` once fixed). The
  clock stands in when the seek bar says nothing: as the length, or as the time passed plus the
  time left. A consumer must still cope with 0: the Last.fm plugin scrobbles a track of unknown
  length after four minutes heard.
- It updates about once a second while a track plays (the clock ticks). Seeks show up as jumps in
  `elapsed`; there is no separate seek event.
- It resets to `null` on a full page load (`did-navigate`), a renderer crash, and window close.
- Main-side features (tray, Discord, Last.fm, lyrics) subscribe with `onNowPlayingChange` and read
  with `getNowPlaying`. They never talk to the page themselves.
- **Discord presence** (`main/presence.ts`) is the first of them. It uses BetterSoundCloud's own
  Discord application, `1054636117284106270` — the one v0.7.x used, so its name and art assets
  carry over (the corner badge is the asset `bw-icon-bordered-white`). It sends only real changes
  (`sameActivity` ignores clock ticks), at most one update per 4s because Discord accepts about
  five per 20s, and retries a closed or missing Discord after 5s, 15s, 30s, then every minute. It
  talks only to the Discord app on the same computer, never the network. Every field of the card
  was checked against the real Discord on 2026-10-27; Discord rejects a whole update when one
  field is out of range, so `buildActivity` keeps each text field to 2–128 characters.
- Dev log: `[now-playing] playing | Artist — Title | 1:05 / 3:33 | liked | artwork | <url>`, one
  line per change except clock ticks. An empty field there points at a stale selector.
- **Playback control goes through `main/playback.ts` and nowhere else** (decided by the maintainer
  2026-11-15, §23): the system's media controls, pressed for our own media session, so SoundCloud's
  own Media Session handlers run. Play/pause, next and previous only: SoundCloud registers no
  seek-to handler, so seeking is still not possible.
- **SoundCloud's media element is not in the document** (measured 2026-11-10: no `audio` or
  `video` element while a track plays). The content preload cannot reach it, so nothing that needs
  the element itself — seeking, playback speed, `.play()` — can be built from the isolated world;
  the only route that reaches it is a main-world hook (§14). Sound-only changes go through the
  audio engine (§21), which needs no access to the element.

---

## 9. Settings

`src/shared/settings-schema.ts` is the single source of truth. **Adding a setting is one entry in
`SETTINGS`, and its words in `resources/languages/en.json`** (`settings.<key>.label`, `.help`,
`.options.<option>`; `shared/setting-words.ts` reads them) — the type, the settings form, defaults
and validation all follow. A setting with no label does not compile.

- Kinds: `boolean` (drawn as a switch, `Switch.svelte`), `number` (`min`, `max`, `step`; `unit`
  prints "%" beside it, `slider: true` draws the Background's slider instead of a typed field),
  `enum` (`options`; `tiles: true` draws a picture per option instead of a dropdown),
  `string`, and `keys` (a shortcut: up to two key combinations, drawn as key chips you press to
  record new ones, `ShortcutKeys.svelte`; `anywhere` names its "Also in other apps" switch, §23). An
  enum drawn as an ordinary row must have words for every option, or the dropdown shows raw values
  (pinned).
- **Language** (`general.language`, §24) is a `string`, since the languages are the files there are;
  `Settings.svelte` draws it as a dropdown filled by `listLanguages`, with `LanguageStatus.svelte`
  under it (`statusFrom: 'language'`).
- **How a row reads** (the maintainer's choices, 2026-11-14): `group` puts a heading over a run of
  settings in their section (a group's settings must be next to each other in the schema);
  `figure` draws the window beside the row as all the layout settings have it now, the part
  this setting controls in Ink (`SettingFigure.svelte`), so the drawings agree and switching one
  changes them all. A setting changed from its
  default gets a 2px accent mark in the gutter and a "Reset" beside its name. One with `applies`
  offers "Restart now" (`restartApp`, once its value differs from `getSettingsAtLaunch`) or
  "Reload SoundCloud" (changed while Settings is open).
- **Ctrl+, (⌘, on macOS) opens and closes Settings** from any view by default (the
  `shortcuts.openSettings` setting, heard by `main/shortcuts.ts`); while Settings has the keyboard
  it hears the key itself, so it fades out. Ctrl+F searches it (`shortcuts.searchSettings`, Settings'
  own). Both are rows in Settings → Shortcuts, changeable like every other key.
- **About** is a section with no settings (`about` in `SECTIONS`, `About.svelte`): the version and
  the update line, the links, "What's new" from CHANGELOG.md (bundled with `?raw`, read by
  `changelogEntry`), what it is built with. **Discord** opens with a preview of the card friends
  see (`DiscordCard.svelte`), built by the same `buildActivity` that sends it, in our colours.
- `wired: false` while nothing reads the setting yet; the panel shows it disabled with "Not
  implemented yet". When you make main read it, remove `wired: false` and update the pinned list
  in `settings-schema.test.ts`.
- `applies: 'reload' | 'restart'` when the effect is not immediate. Never write timing into `help`
  prose — a test forbids it.
- The **Themes** section is half schema-driven: `Themes.svelte` draws the theme list first (the
  maintainer's order, 2026-11-14), then `Settings.svelte` the schema rows (Minimal navigation,
  Glass, Glass tint) under "With every theme" with the same `settingRow` snippet as every other
  section, then `Background.svelte` the background group. A setting a
  component draws says so with `drawnBy: 'themes' | 'background'` and gets no ordinary row; it is
  still stored, coerced and defaulted from the schema. Only the Themes section may use those
  (pinned); `drawnBy: 'keys'`, a shortcut's "Also in other apps" switch drawn in its row, only
  Shortcuts.
- **Stored values carry a version** (`SETTINGS_VERSION`). When a setting's meaning changes, bump
  it and add one step to `upgradeValues` in `settings-schema.ts` (pure, tested); the store runs
  it once on load and saves the result.
- The **Plugins** section is not schema-driven: plugins are found on disk, so `Settings.svelte`
  renders `Plugins.svelte` for it, fed by `listPlugins` / `onPluginsChanged` (§16).
- **The first-run welcome** (`renderer/onboarding`, asked for by the maintainer 2026-11-15, after
  Zen's and Helium's): one question per screen, a large question and picture tiles, Enter keeps
  the answer shown and moves on, 1–9 pick a tile, Skip setup is always there. **The questions are
  data, in `renderer/onboarding/steps.ts`** (`allSteps()`; their words are en.json's `welcome.`):
  add, remove or reorder one there; each answer lists
  the settings it writes, written at once through `setSetting` (or `setPluginEnabled` for a
  plugin), and the tile shown as chosen is the one matching what is stored. It shows on a
  profile's first launch (no `settings.json` yet: `FIRST_RUN` in index.ts, read before anything
  opens the store) and again while unfinished; a profile that already had settings never sees it
  unasked, and Settings → About opens it again. Its last step hands over to SoundCloud's own
  sign-in page, `https://soundcloud.com/signin`, a page load and never a click (as the first page
  if Widevine is not ready yet), or to the browser sign-in import; a changed page ad blocker
  reloads SoundCloud as it closes. A step with `platforms` shows only there (Glass on Windows,
  the tray on Windows and Linux).
- **Settings is a page** (decided by the maintainer 2026-11-14): a 220px sidebar (search, the
  sections with a 15px line icon each, the version at its foot, which opens About) and one column of rows up to 720px wide, each
  with its name, its `help` at 13px and its control. **A `help` is one or two short sentences**,
  what the setting does and the one thing worth knowing, never a paragraph (the maintainer's
  rule): every one was redrafted to it on that date.
- **Search** (Ctrl+F) finds every setting by its label and `help`, the themes and plugins by
  name and description and each plugin's own settings (read as a search starts; a plugin's
  settings land on its switch while it is off, since they are drawn only while it is on), and
  `otherEntries()` (shared/settings-search.ts) for the buttons and keys components draw. Choosing a match opens its section and focuses the
  row's control, found by a selector: `data-bsc-setting={key}` on schema rows (and Background's
  sliders), `data-bsc-theme`, `data-bsc-plugin`, `data-bsc-plugin-setting`, `data-bsc-theme-list`,
  `data-bsc-background`,
  or an `otherEntries()` target. A row drawn without one of these cannot be found; a new
  component row adds its attribute, and its entry if it is not a schema setting
  (`settings-search-rows.test.ts` reads the components to keep the two equal). Escape clears a
  search first, then closes.
- `statusFrom: 'discord'` puts a live line under the control saying whether the feature behind
  it is working right now (`renderer/settings/DiscordStatus.svelte`, words from
  `describePresenceStatus`). Use it wherever a ticked box can be true while the feature cannot
  work — the panel must not show a control that silently does nothing. `statusFrom: 'updates'`
  is the updater's line, with its one button (`UpdateStatus.svelte`, words from
  `describeUpdateStatus`, §20). `statusFrom: 'glass'` says why there is no glass while the box is
  ticked (`GlassStatus.svelte`, words from `describeGlassStatus`, §17), and nothing otherwise.
  `statusFrom: 'playback' | 'volume'`, on a group's first shortcut, says why those keys cannot reach
  SoundCloud here (words from `describeShortcutStatus`, §23).
- Main reads with `settings.get(key)` / `getAll()`; writes go through `settings.set`, which
  coerces. Live effects are applied in `applyLiveSettings()` in `index.ts`.
- Renderers read with `getSettings()` + `onSettingsChanged()` and write with `setSetting()`, which
  returns the authoritative snapshot (values come back clamped).
- Secrets (Last.fm, tokens) never go in the settings store; they go through `main/secrets.ts`
  (`safeStorage`), which refuses rather than store them where there is no real encryption.
- **Settings → Advanced ends with two buttons** (`Reset.svelte`, DESIGN.md "Reset rows"). **Reset
  settings** is `settings.reset()`: schema values only, so plugins, their settings and secrets,
  the sign-in, theme files and window state stay. **Clear cache and site data** is
  `clearSiteData()` in index.ts: it loads `about:blank` first (SoundCloud's scripts, still
  running, could write back what is being cleared — DataDome's cookie above all), clears every
  storage type and the HTTP cache of the content view's session, taken by reference (§10), then
  reopens the start page with the back/forward history dropped. It never opens SoundCloud while
  Widevine is not ready. Both ask first, inside their row, and both are the settings view's only.
- **"Import browser sign-in"** (Settings → Advanced, `BrowserSession.svelte`) brings a browser's
  SoundCloud sign-in into the content view's session from a cookie export the user picks in main's
  own dialog (`importSignIn`, main/cookie-import.ts); no path or value reaches a renderer, and
  nothing is kept. The export is Cookie-Editor's JSON or a cookies.txt (the Netscape format),
  which `parseCookieExport` reads into the same entries; it never trims the text as a whole, since
  an empty value's line ends in a tab. **It takes the sign-in and nothing else**: `readSignInCookies`
  (shared/sign-in-cookies.ts) picks `oauth_token`, `oauth_refresh_token` and
  `_soundcloud_session` by name and host, sets them host-only as SoundCloud does, after removing
  the app's old ones. Never widen it to the whole file: `datadome` is issued to one client, and
  a browser's in the app is the mismatch the bot check looks for.

---

## 10. Identity, session and network

- **One user agent, set once, at the lowest layer:** `app.userAgentFallback` before `whenReady()`,
  built from `process.versions.chrome` by `buildUserAgent`. Startup throws if it contains
  "Electron" or "BetterSoundCloud". No header rewriting, no `navigator` overrides, no `sec-ch-ua`
  changes, no `--disable-blink-features`. The posture is **parity, not evasion**: look exactly like
  the browser we are.
- **The whole identity is one `Identity` object** (`src/shared/identity.ts`): user agent, the
  page's language list, and the `Accept-Language` list built from it. `browserIdentity()` in
  `index.ts` builds it once after `whenReady`; `createShell` stores it as `shell.identity` and
  every view's session gets it through `hardenSession`.
- **Languages: the header follows the list, never the reverse.** Electron sets
  `navigator.languages` itself (app locale, then the OS languages) and no supported API changes
  it, so `pageLanguages()` recomputes that list and `acceptLanguages()` expands it the way Chrome
  does (`en-US,en-AU,fa` → `en-US,en-AU,en,fa`; Chromium adds the q-values). Both rules are
  pinned by tests built from real Chrome measurements. Dev builds warn at startup if
  `navigator.languages` ever stops matching the list the header was built from.
- **The app's language is not part of the identity.** `general.language` (§24) chooses our own words
  and nothing else: never let it reach `Identity`, the header or `navigator.languages`, which are
  the computer's, as a browser's are. SoundCloud's page keeps the language SoundCloud gives it.
- Take a session **by reference off the view you created** (`view.webContents.session`). Never
  `session.defaultSession`, never a partition string.
- Permissions are default-deny with an allowlist; `mediaKeySystem` (Widevine) must stay on it.
- New windows and off-site navigations go to the system browser (`routeNewWindowsToBrowser`);
  `openInBrowser` only ever opens http(s).
- Electron allows **one listener per `webRequest` event per session**, and a second registration
  silently replaces the first. `blocker.ts` owns `onBeforeRequest`; dev diagnostics own
  `onCompleted` and `onErrorOccurred`. Extend those, never register another.
- Ad blocking: `resources/engine.bin`, loaded synchronously. `neverFilter()` runs before the
  engine; sign-in, DataDome, reCAPTCHA, playback and SoundCloud's own hosts are never filtered.
  Audio ads (`isAudioAdRequest`) have their own setting. The filter-list blocker is off by default.
- **SoundCloud's sign-out loop is broken by main** (`main/sign-out-loop.ts`, PR #129). On a
  sign-in SoundCloud rejects, its page goes to `/logout`, which answers 401 and clears nothing, so
  the page came back on the same dead token every 2.6s and could never be signed in to (measured
  by the contributor, 2026-11-19). Three trips to `/logout` within 30s (`SIGN_OUT_LOOP`) are the
  loop; one, the right-click menu's Sign out included, is left alone. Main then loads `about:blank`
  first (SoundCloud's scripts could write `oauth_token` back, as in `clearSiteData`), removes only
  the three cookies `SIGN_IN_COOKIES` names, host-only and domain-wide alike, and opens the start
  page with the history dropped. Off `did-navigate`, never a timer on SoundCloud's origin.
- Do not send deliberately bot-like requests to SoundCloud from a developer's machine while
  testing; it can hurt that IP's standing with SoundCloud's bot check.

---

## 11. Dev diagnostics

Dev builds log to the terminal running `npm run dev`. Tags:

| Tag                                                                                              | Meaning                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[bsc]`                                                                                          | Chromium version, user agent and language list at startup; a warning if `navigator.languages` and the header disagree                                           |
| `[net]`                                                                                          | A failed request: status, method, layer (`stream`/`licence`/`api`/`auth`/`other`), URL, and who answered (`from SoundCloud: server am/2`, `from CloudFront`, …) |
| `[datadome]`                                                                                     | `blocked …` — SoundCloud's bot check refused a request; `challenge shown` — a captcha page loaded                                                               |
| `[page]`                                                                                         | A console error from SoundCloud's page                                                                                                                          |
| `[now-playing]`                                                                                  | Track, play/pause and like changes; the player bar's three links when the title's is broken                                                                     |
| `[discord]`                                                                                      | Connected, what the card shows, Discord not running (once per outage), and any update Discord refused (all builds)                                              |
| `[plugin:<id>]`, `[plugins]`                                                                     | A plugin's own log (warnings in every build), and the service's                                                                                                 |
| `[updates]`                                                                                      | One line per change of the updater's state: checking, current, available/downloading/ready with versions and install kind, or why it failed (all builds)        |
| `[widevine]`                                                                                     | How long the Widevine wait took, or why it failed; then going on without it, or it arriving late (all builds)                                                   |
| `[page-status]`                                                                                  | What the status view is saying (`load failed -106 ERR_INTERNET_DISCONNECTED`, `cleared`, …)                                                                     |
| `[session]`                                                                                      | SoundCloud's page kept signing out a sign-in it could not clear, so main cleared it (all builds)                                                                |
| `[content]`, `[window]`                                                                          | A failed SoundCloud load; the window shown without its header                                                                                                   |
| `[audio]`                                                                                        | The audio engine starting and running (dev); stepping aside and why (all builds)                                                                                |
| `[playback]`, `[shortcuts]`                                                                      | What playback and volume can do here, each press and its answer (dev); the keys registered for other apps (dev)                                                 |
| `[visualizer]`                                                                                   | The Visualizer's strip: where it is, and whether it is shown, aside for the pointer, or hidden (dev)                                                            |
| `[theme]`, `[background]`, `[lyrics]`, `[player]`, `[context-menu]`, `[blocker]`, `[ad-request]` | Their features                                                                                                                                                  |

F12 or Ctrl/Cmd+Shift+I opens DevTools for the focused view (header, content, settings and
context menu have the shortcut; embedded and player do not).

---

## 12. Code style

- **Readable over clever.** Drive-by contributors read this code. Prefer a plain function, an `if`
  or a small duplicated block over an abstraction. Keep types boring; conditional or mapped types
  need a comment saying why nothing simpler works.
- **Comments explain why**, and usually name the bug or measurement behind a rule. When a value
  was measured on the live site, say so.
- TypeScript is strict, plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `verbatimModuleSyntax` (use `import type`), `noUnusedLocals/Parameters`, `noImplicitReturns`.
- Prettier: no semicolons, single quotes, no trailing commas, print width 96. LF line endings
  everywhere (`.gitattributes`).
- Treat every IPC payload and every reading from SoundCloud's page as hostile `unknown` and
  validate it in a pure, tested function.
- Logging that is only useful while developing goes behind `isDev`.

---

## 13. Testing

- Vitest runs in **node**, over `src/**/*.test.ts`. Anything that imports Electron at runtime
  cannot be loaded, so:
  - put logic in pure modules (`src/shared/*`, `content-css.ts`, `net-rules.ts`, …) and test those;
  - pin structure with source-scanning tests (`content.test.ts`, `window.test.ts`,
    `ipc-channels.test.ts`), which live in `src/main`: `src/shared` is type-checked without Node,
    so a test there cannot read files;
  - or mock `electron` and the main modules, as `index.test.ts` does for startup, the window
    lifecycle and the now-playing IPC path.
- Anything that loads `index.ts` must mock `./presence` and `./updater`: the real ones connect to
  the Discord app and to GitHub from whatever machine runs the tests. And `./shortcuts` and
  `./playback`, which register system-wide keys, load the native media helper and ask Linux's
  D-Bus and sound server. `discord-ipc.test.ts` instead runs a fake Discord on a real
  local pipe, so the bytes on the wire are tested as sent.
- Plugins are tested three ways: `plugin-sandbox.test.ts` runs small scripts in the real sandbox;
  `lastfm-plugin.test.ts` runs the shipped Last.fm plugin against a fake Last.fm, and
  `downloader-plugin.test.ts` the Downloader against a fake SoundCloud (with `downloads.test.ts`
  for main's side), `equaliser-plugin.test.ts`, `pitch-plugin.test.ts` and `visualizer-plugin.test.ts` (with
  `visualizer.test.ts` for main's side, and `milkdrop-presets.test.ts` for the MilkDrop presets
  shipped: WebAssembly only, pinned, licensed) the
  Equaliser, Pitch and the Visualizer against a fake engine; `plugins.test.ts`
  drives the service with real folders and a fake process. Plugin JavaScript is type-checked
  through `tsconfig.plugins.json`, against `resources/plugins/sandbox.d.ts` — which a test keeps
  equal to the sandbox's real globals.
- `content.test.ts` also checks that `out/preload` holds exactly `chrome.cjs` and `content.cjs`
  (no shared chunk) when a build exists — run `npx electron-vite build` after touching preloads.
- **Language files** are checked by `language-texts.test.ts`: every shipped file can be used, a text
  nothing shows fails, and so does one written in a component. A missing translation does not.
- **Renderers in a browser:** open `http://localhost:5173/<entry>/index.html` from the dev server,
  define a mock `window.bsc` (with a `language`: `{ code: 'en', texts: {} }` is English), then `await import('/<entry>/main.ts?remount=1')` to mount against
  the mock. `electron-vite dev --rendererOnly` still starts the app on the dev profile (measured
  2026-11-14); to serve the renderers with no app at all, run Vite's own `createServer` with
  `root: 'src/renderer'`, the svelte plugin (`configFile: svelte.config.js`) and the `@shared` /
  `@renderer` aliases. Note that synthetic Enter does not submit forms there; use `form.requestSubmit()`.
- **Main-process paths in the real app** are verified from the dev log tags above.
- **The packaged app** is checked by `npm run smoke:packaged` (`scripts/smoke-packaged.mjs`): it
  launches `release/win-unpacked` with `--user-data-dir` on a temporary profile — Electron honours
  that switch, so nobody's real profile is touched — and `--remote-debugging-port`, then drives our
  views' `window.bsc` and only reads SoundCloud's page. What it cannot check (sign-in, DRM playback)
  is in `docs/RELEASE_CHECKLIST.md`. Run it before every tag; a dev-only test would not have caught
  #95/#105, which existed only after packing and signing. Its port is 9333, and it refuses to start
  while anything else answers there: it once drove a dev app given that port, on the real dev
  profile. Give a dev app you inspect over CDP another port.
- **A packed `.asar` under the repo can be locked by Orca** (an Electron app's file system opens
  archives as folders): `release/win-unpacked` then cannot be rebuilt (EBUSY). Build elsewhere with
  `npx electron-builder --dir -c.directories.output=<folder outside the repo>`.
- **Live page behaviour** can be measured with a throwaway Electron script run by
  `node_modules/electron/dist/electron.exe`, outside the repo, using its own `userData` and the
  same user agent rule. SoundCloud now requires sign-in before anything plays, so anything that
  needs a playing track has to be checked in the developer's own dev app.
- **Protected tracks never play in `npm run dev`.** Its Electron, from `node_modules`, carries only
  Castlabs' development Widevine signature, and SoundCloud's licence server answers every request
  with 403 (`[net] 403 POST licence …`, measured 2026-11-12). Check DRM in a packed, VMP-signed
  build: pack outside the repo, and run it with `--user-data-dir` on a copy of the dev profile
  (without its caches) to stay signed in without touching the real one.

---

## 14. Not allowed, and why

| Never                                                             | Because                                              |
| ----------------------------------------------------------------- | ---------------------------------------------------- |
| Writes into SoundCloud's DOM                                      | Breaks on their releases; DOM changes are detectable |
| Polling on the SoundCloud origin                                  | Detectable timers; past cause of breakage            |
| Synthetic clicks / `sendInputEvent` on SoundCloud controls        | Implicated in like/follow blocks                     |
| Spoofing UA, client hints, `navigator.webdriver`, `window.chrome` | Creates contradictions a bot check sees              |
| Globals or `contextBridge` in the content preload                 | Lets the page detect the client                      |
| Remote code or fonts in our views                                 | CSP forbids it; nothing loads from a CDN at runtime  |
| Plugin code in SoundCloud's page (the `page` permission)          | Frozen until a clean sign-in baseline (TODO M1)      |
| `session.defaultSession` or partition strings                     | Silently detaches hardening from the real session    |
| A second `webRequest` listener for the same event                 | Silently replaces the first                          |
| Region bypass, captcha solving, rate-limit evasion                | Out of scope: parity, not evasion                    |
| AI / ML features                                                  | Explicitly declined                                  |

---

## 15. Where to look

- `docs/TODO.md` — the working backlog: milestones in order, "Open decisions" (maintainer's call;
  do not invent answers), "Explicitly declined" (do not re-propose).
- `docs/DESIGN.md` — the full design system. `docs/PRODUCT.md` — users, purpose, principles.
- `README.md` — for users: downloads, upgrading from 0.7.x, what is new and what is not back yet,
  known issues, troubleshooting. Its feature lists are promises: change them in the same change as
  the feature, and its pictures (`docs/media/`, "What it looks like") must show the app as it is:
  re-record one when a change makes it wrong. `CONTRIBUTING.md` — building from source, the rules a pull request is checked
  against, VMP signing and the release workflow.
- `CHANGELOG.md` — each version's entry is its release notes, pasted onto the GitHub release. A
  change users will notice adds a line to the next version's entry in the same change. A change
  that came from someone else's pull request credits them on its line, "By @login in [#N](link to
  the pull request)", and the version's entry ends with a "Thanks" section naming them (and whoever
  asked for its features in an issue). Before a release, check that every pull request merged since
  the last tag (`gh pr list --state merged`) is credited.
- `docs/RELEASE_CHECKLIST.md` — what to check before every tag, automated and by hand.
- Themes: `docs/CUSTOM_THEMES.md` is the authors' guide. See §17.

---

## 16. Plugins

A plugin is a folder — `resources/plugins/<id>/` (shipped) or `<userData>/plugins/<id>/` (the
user's) — holding a `plugin.json` and a CommonJS-style script. The author's guide is
`docs/CUSTOM_PLUGINS.md`; the API contract is `src/shared/plugin-api.ts`; the Last.fm plugin
(`resources/plugins/lastfm/`) is the reference, written only against that API.

```
plugins.ts (main)  reads plugin.json + the script, checks approvals
  --utilityProcess.fork--> plugin-host.ts  (one process per plugin)
                             runPlugin() in plugin-sandbox.ts: vm context + the `bsc` API
  <--{ type: 'call', method }--   every call is checked in main by callAllowed(granted)
  --{ type: 'nowPlaying' | 'settings' | 'action' }--> pushed to the plugin
```

Rules that hold this together:

- **A plugin's words are translated too**: `bsc.t(key, values)` and `bsc.language`, from the plugin's
  own `languages/<code>.json`; the built-ins' are in the app's language files, under
  `plugins.<id>.`, so a language stays one file. The panel's texts (name, description, settings) are
  translated in `view()` by `translateManifest`; a built-in's plugin.json keeps the English, equal
  to en.json's (pinned). Everything else goes by id, never by a translated name.
- **The process is the isolation; the sandbox is not security.** A plugin that crashes or loops
  cannot freeze the app. But Node's `vm` is no security boundary, and Node's `--permission` flag
  does nothing in a utility process (measured 2026-10-27) — so permissions bind honest plugins,
  and the UI and the guide say "only add plugins you trust". Never claim more than that.
- **Main reads the script and sends its text.** The plugin's process needs no file access, and
  bundled plugins work from inside `app.asar`.
- **Every message from a plugin's process is hostile** until `readHostMessage` has shaped it and
  `callAllowed` has checked it against what the user approved. Network permission is enforced in
  the sandbox (`bsc.fetch`), everything else in main.
- **Approval is per version.** Turning a plugin on records the permissions it asked for; if a
  later version asks for more, it shows "needs approval" and does not start.
- **A plugin from the user's folder asks before it turns on** (an inline confirmation in its row,
  listing its permissions). A user plugin may not reuse a built-in's id.
- **Settings lists the built-ins in `BUNDLED_ORDER`** (plugins.ts): Last.fm, the Equaliser, Pitch,
  the Visualizer, the Downloader.
  A new built-in goes into that list, or it lands after them alphabetically. The user's plugins
  come after every built-in.
- **The `audio` permission shapes the sound, never the page.** A plugin hands `bsc.audio.set` a
  list of filters (shaped by `readAudioFilters`, at most 16), or `bsc.audio.setPitch` a shift in
  semitones (`readAudioPitch`, within an octave), and the core audio engine applies them (§21).
  `bsc.audio.visualize` asks the app to draw what is heard, a look per place
  (`readVisualizerConfig`, §22): the plugin draws nothing itself.
  Plugin settings gain the `equaliser` kind, a curve the settings panel draws
  (`EqualiserEditor.svelte`) from the same `graphicEqualiser` the sandbox hands plugins, and the
  `pitch` kind, a ruler of semitones (`PitchEditor.svelte`), and the `choice` kind, a dropdown
  of 2 to 12 `{ value, label }` options (`coercePluginSetting` keeps a stored value to one of
  them). A plugin's filters, shift and visualizer are
  cleared whenever it stops, however it stops (`clearAudio` and `clearVisualizer`, from `stop`
  and `exited` in plugins.ts). A built-in plugin's row does not list `audio` (its description says it); a plugin
  from the user's folder lists it like any other permission (`view()` in plugins.ts).
- **The `downloads` permission saves files, never reaches further.** `bsc.downloads.save` hands
  main a name, `mp3` or `m4a`, and https addresses; `callAllowed` lets it through only when every
  address's host is one of the plugin's `network:` hosts, and main fetches them with `net.fetch`
  into the system's Downloads folder (`main/downloads.ts`): a safe name, never overwriting, nothing
  left behind on failure. **Without cookies** (`credentials: 'omit'`): main's `net.fetch` is the
  content view's session, and the parts once carried its cookies along (measured 2026-12-18).
  `bsc.downloads.show` reveals only files that plugin saved this run.
  Where files go is the user's: `bsc.downloads.chooseFolder` opens main's folder picker and main
  keeps the answer in `<userData>/download-folders.json` (never the plugin's own storage, which
  the plugin can write), else Downloads. `bsc.downloads.onRequest` offers a Download button first among the player-bar buttons
  (`setDownloadButton` in window.ts widens the reservation by 34px, like the Visualizer's); a
  press goes to that plugin, the button is busy until it answers (`downloads.done`), and main
  shows a system notification: "Saved" with the file's name (a click shows the file) or the
  plugin's error. Main shows that error only while a press is being answered, so no plugin can
  put a notification up unasked. The offer ends when the plugin stops, however it stops. The
  Downloader (resources/plugins/downloader) is its one user: SoundCloud's `client_id` read from
  its scripts, `/resolve`, MP3 over HLS else AAC over HLS, refusing DRM and previews. In the
  plugin's process and main, never a renderer: v0.7.x's renderer requests all died on CORS.
- **The Downloader is the one exception to §10's parity, and it is a switch.** Its API requests
  are not how SoundCloud's page asks (no cookies, a client id read from SoundCloud's scripts,
  `sec-fetch-site: none`; measured 2026-12-18), from the listener's IP. The maintainer accepted
  that (2026-12-18) on one condition: it can be turned off, so it stays off by default and sends
  nothing until a press. Keep its requests few: the client id is kept between runs
  (`bsc.storage`), and once SoundCloud's bot check refuses one (an answer naming
  `captcha-delivery.com`), it asks nothing more until it is turned off and on, and its line says
  to turn it off if SoundCloud starts blocking the listener. Its description, the README's
  troubleshooting and the CHANGELOG say so too. Its replacement, which asks the API nothing and
  reuses the playlist SoundCloud's own player fetched, is in docs/TODO.md. No other feature may
  call SoundCloud's API from outside its page.
- **No plugin code runs in SoundCloud's page.** The `page` permission exists so such plugins can
  be listed honestly ("can't be turned on"), not so they can run. It waits on the Milestone 1
  baseline, and when it comes it follows §7.
- **Teardown is guaranteed:** after `deactivate`, the sandbox clears every timer and listener the
  plugin made. Main ends a plugin that does not stop within 3s, or does not start within 20s.
- **Secrets** go through `main/secrets.ts`, namespaced `plugin:<id>`, so plugins cannot read each
  other's. A plugin's `secret` settings live there too and are never sent back to the renderer.
- Promises and errors made inside the plugin's context are not `instanceof` this realm's — check
  their shape (`isThenable`, `isErrorLike` in plugin-sandbox.ts) or a rejection goes unreported.

---

## 17. Themes

A theme is one `.css` file in `resources/themes/` (shipped) or `<userData>/themes/` (the user's,
where a file with a built-in's name replaces it). CSS only, so it can never run code. The authors'
guide is `docs/CUSTOM_THEMES.md`.

```
theme file --splitThemeTargets--> sections: content | chrome | header | settings | menu | status | all
  content + all  --> buildContentCss() into SoundCloud's page (after the basics, before the layout rules)
  chrome + <view> + all --> chrome-theme.ts into each of our views that called themeChromeView()
@mode dark|light --> soundcloud-palette-<mode>.css right before the theme's page CSS, and the
                     overlays' colours (overlayTheme)
--bsc-cover  --> a separate tiny sheet on SoundCloud's page (coverCss), replaced once per track
```

Rules that hold this together:

- **Minimal navigation is a switch, not a theme** (`appearance.minimalNavigation`, CSS in
  `resources/minimal-nav.css`, read by `minimalNavigationCss()`). `buildContentCss` puts it right
  after the theme and before the layout rules, so it layers on any theme. It was a theme until
  settings version 2; `upgradeValues` moves a stored `minimal-nav` theme onto the switch.
- **The gallery shows each theme as a picture of SoundCloud wearing it** (the maintainer's choice,
  2026-11-14; `main/theme-pictures.ts`). The built-in themes ship one (`resources/theme-pictures`):
  **the maintainer's own screenshots** (2026-11-15), the app full screen at 1920×1080, shrunk to a
  720px JPEG at quality 82. They replaced generated ones the maintainer did not like; there is no
  script for them. When a built-in theme changes, ask the maintainer for a new screenshot. A
  picture is **the whole window, never a corner of it** (the maintainer, 2026-11-14: "the whole
  interface. not zoomed in"): SoundCloud's page and our bar over it while it shows, each captured
  where `layout()` put it and put together (`composeLayers`); Settings, the panels and overlays
  are left out. Once a theme has been on, the user's own window takes its picture's place: 4 s
  after a theme change or a load, while that theme is still on, the page shows (no page status,
  no glass, a visible window) and its CSS (or the framing, `FRAMING`) differs from the last
  picture's, main captures, skips a page that is still one flat colour, and stores a 720px JPEG
  in `<userData>/theme-pictures`. The pictures never leave the computer. The cards are 16:9.
  A window Windows reports as covered (behind others, the screen locked or asleep) cannot be
  captured, "Current display surface not available for capture" (measured 2026-11-15): that
  picture is taken at the next change instead.
- **One setting, `appearance.theme`, in its own Settings section** (`Themes.svelte`, not a schema
  row). Changing it, or saving any file in the user's themes folder, re-applies everywhere at once:
  `watchUserThemes` (a 150ms trailing debounce) calls `applyLiveSettings`, which re-reads from disk.
- **Our own views get a theme through `themeChromeView(view, kind)`** — the header, settings, the
  right-click menu, the status view and the lyrics pane call it when they are created. The
  showcase does not: it takes its colours from the artwork (§19). A new view of ours that follows
  the app's colours calls it too. The overlays over SoundCloud's bars do not: they follow
  SoundCloud's light/dark setting, or the theme's `@mode` (§6, "Two colour sources").
- **Bundled themes load nothing from the network but SoundCloud's own CDN**; the project's old
  hot-linked icons are embedded as `data:` URIs. Our renderers' CSP blocks remote loads in chrome
  regardless. `themes.test.ts` holds every shipped theme to this, to a lowercase file name, to no
  v0.7.x-markup selectors, and to a `chrome` block that sets `--bsc-*` tokens and nothing else.
- **`tokens.css` declares its defaults on `:where(:root)`**, never `:root`. `insertCSS` puts a sheet
  BEFORE the document's own in Chromium's cascade, so at equal specificity our defaults beat every
  theme (measured: no theme could recolour our windows). `themes.test.ts` pins it.
- **Never forget a stylesheet key on `did-finish-load`.** A sheet inserted while the page was still
  loading belongs to the document that load event reports; dropping its key left the startup theme
  stuck on the page under every later one (measured). Re-apply and let the old key be removed —
  removing a key the document no longer has is a no-op.
- **SoundCloud's light and dark mode are one set of colour variables.** It marks the mode with
  `theme-light` / `theme-dark` on `<body>`, and the difference is ~110 variables declared there
  (`--surface-color`, `--primary-color`, …); its icons are inline SVGs in `currentColor`, so they
  follow too (measured 2026-10-27). A theme says which mode it was written for with `@mode`; while
  SoundCloud shows the other one, `buildContentCss` puts `soundcloud-palette-<mode>.css` (SoundCloud's
  own values, scoped to `body.theme-<other>`) right before the theme, so the theme looks the same in
  both — all five built-ins measured pixel-identical in both modes on the signed-out discover page.
  The overlays then follow the theme's mode, not SoundCloud's (`overlayTheme`; `setThemeMode` in
  window.ts re-sends when the theme changes). The palette files are SoundCloud's values copied on
  that date: if SoundCloud changes its palette, re-measure them (read `.theme-dark` and
  `.theme-light, :root` from its app CSS) rather than hand-editing. Every built-in theme is
  `@mode dark` (pinned).
- **No icon inversion, no mode-specific rules in the built-ins** (pinned). v0.7.x inverted icons
  because SoundCloud then drew them dark; today an inversion turns a light icon dark. A theme that
  sets `color` on `.sc-button` must give `.sc-button.sc-button-selected` one too, or liked and not
  liked look the same; and one that restyles `.sc-button` must keep `.sc-button-play` /
  `.sc-button-pause` a solid round background, which SoundCloud draws the triangle on in the page
  colour (transparent or page-coloured, the play buttons vanished in three ports).
- **No `position: relative; left: …` nudges** (pinned): the box moves without making room, and one
  near the right edge makes the whole page scroll sideways (Hover's sidebar did). Use margins.
- **A theme must not change SoundCloud's header height** (46 CSS px): the embedded window buttons
  and the page below are measured against it. The v0.7.x Nocturnal and Hover themes made it 60px;
  v2's ports do not.
- **`--bsc-cover`**: `url("<500×500 artwork>")` or `none`. The page sheet sets the `none` default on
  `:root`; the cover sheet uses `html:root` so it wins whichever was inserted last. `coverCss` only
  lets an https `i*.sndcdn.com` URL of safe characters through, since it is written into CSS.
- **The Background** (`appearance.background` none | artwork | picture, with blur and strength) is
  v0.7.x's custombg plugin as one stylesheet, not a plugin: plugins cannot touch SoundCloud's page
  (§16). `backgroundCss` in content-css.ts goes after the theme and Minimal navigation (it must beat
  a theme's page colours and `body::before`) and before the layout rules. It is `body::before` at
  `z-index: -1` inside `body { isolation: isolate }` — above the page colour, below everything else,
  nothing repositioned — faded with `opacity` into whatever colour the page is, and it makes `#app`
  and the content column see-through (four of the five built-in themes painted them solid and hid
  it, measured). The picture is ours: main/background.ts decodes the chosen JPEG/PNG, shrinks it
  to 2560px and stores a JPEG in the profile; it reaches the page as `--bsc-picture` in its own
  sheet (`pictureCss`, base64 JPEG only, `none` otherwise), inserted once per picture and re-applied
  on load like the cover. The settings panel never sends a path.
- **A theme that needs a background says `@background required`** (`needsBackground`); it never
  draws its own `body::before` — no shipped theme does (pinned). While one is selected,
  `backgroundSource` (shared/themes.ts, used by main and the panel) turns None into the artwork
  without changing the stored setting; the panel shows None disabled with the reason. Glassmorphism
  is the one: its old backdrop is gone, and the 50% grey veil it laid over the artwork now sits in
  its `<html>` background, which is what the picture fades into — at 40% strength it matches
  v0.7.x's look, measured side by side.
- Never edit a theme into SoundCloud's DOM, and never target Svelte's `svelte-…` classes in our
  views — `data-bsc-*` attributes and the `--bsc-*` tokens are the public API.

### Glass

`native/window-glass` draws a Windows host backdrop brush under the window's views, so the
blur stays active when the window loses focus. Build it with `npm run native:build`. It
requires Windows 11 and hardware acceleration at runtime. The Windows release build requires
the addon, and electron-builder unpacks it for Electron's native module loader.

`setGlass()` clears the view backgrounds after the native layer enables successfully. On
full-screen transitions, `refreshGlass()` rebuilds the native layer and reapplies those
background colors. Glass takes precedence over the saved Background setting.

`glassCss()` runs after the page theme so it can clear large surfaces. The header and play bar
use a darker tint, and the page is clipped at the bars to keep scrolling content from showing
through. `glassFrameCss()` clears the same surfaces inside the `/n/` frame. Bar and layout
rules belong to the top-level page.

- **Kept by the maintainer, 2026-11-11**, native addon and all (PR #126, Jeter361). It is an
  opt-in look, off by default; DESIGN.md's "no glassmorphism" stays the rule for our own chrome.
- **Glass is dark.** Its tint is a near-black, so while it is on the page is SoundCloud's dark
  palette whatever SoundCloud's own setting or the theme's `@mode` says (`pageMode` in
  shared/glass.ts, used for the palette sheet, the `/n/` frame and `setThemeMode`, so the
  overlays on SoundCloud's bars draw for a dark bar too). Our bar gets tokens.css's dark inks
  under a light scheme (`GLASS_BAR_INKS`, pinned equal to tokens.css by a test): with Appearance
  on Light, its title and buttons were all but invisible on the glass.
- **Our bar is cleared only while glass is really there** (`shell.glass`), not merely wanted, so
  `applyChromeTheme()` runs after `setContentAppearance` in `applyLiveSettings`.
- **The switch says when there is no glass** (`statusFrom: 'glass'`, `getGlassStatus`,
  `glassStatus()` in index.ts): safe mode, hardware acceleration off or waiting for a restart, a
  build without the addon, or Windows refusing it (before Windows 11). Not yet seen on a real
  Windows 10 machine.
- In Settings, Glass and its tint sit with Minimal navigation, above the Background they replace
  (DESIGN.md, "Theme rows").

---

## 18. Lyrics

```
now-playing --> main/lyrics.ts (noticeNowPlaying: a different track only)
                  only while the pane or the showcase is open (setLyricsWanted):
                  settle 400ms, then LRCLIB /get, then /search
                  --CH.lyricsChanged (LyricsState)--> renderer/lyrics, renderer/showcase
now-playing --CH.nowPlayingChanged (once a second)--> each keeps time itself (lyricClock)
```

Rules that hold this together:

- **LRCLIB is asked only while the pane or the showcase is open** (`setLyricsWanted('pane' |
'showcase', …)`). Opening either is the listener's choice to send the track's title, artist and
  length to lrclib.net; both credit lines say so on hover. A track
  is looked up once it has been current for 400ms (skipping through a playlist costs nothing),
  answers are cached for the session by track (200 tracks), and one track never costs more than
  four requests.
- **This is the one request that names the app**: `User-Agent: BetterSoundCloud/<version> (…)`, as
  LRCLIB asks of every client. SoundCloud only ever sees the browser's own user agent (§10). Node's
  `fetch` in main, never a renderer, never SoundCloud's session.
- **The judgement is pure and tested** (`src/shared/lyrics.ts`): `lyricsQueries` turns an uploader's
  "Artist - Title (Official Video) [Free DL]" into the likely names, real artist first; `bestMatch`
  takes timed lyrics only when LRCLIB's recording is within 5s of SoundCloud's length (words alone
  within 30s), since another edit's timing puts every line in the wrong place; `parseLrc` keeps
  centiseconds; every query goes through `URLSearchParams`; every answer through `readLrclibRecord`.
  LRCLIB answers an unknown track with 404 or 503 (measured): both mean "search next".
- **Time is kept without polling, by one clock** (`lyricClock`, `src/shared/lyric-clock.ts`,
  tested on fake timers), so the pane and the showcase cannot disagree. SoundCloud's clock is whole
  seconds; `playbackPosition` runs on from the last reading (capped 1.25s past it, so a stalled
  clock makes the lyrics wait), and the clock sets one `setTimeout` for when the next line starts,
  re-planned on every reading, track and nudge. `setInterval` is banned everywhere by ESLint, our
  views included.
- **Lines are text.** The pane never renders LRCLIB's words as markup (v0.7.x used `innerHTML +=`).
- **The timing nudge** (±0.5s per press, ±30s at most) is kept in main per track for the session,
  and IPC accepts exactly ±0.5.
- **Opening it**: the player-bar lyrics button (pressed while open; `appearance.playerButtons` is on
  by default for new profiles), "Show lyrics" in the right-click menu, Escape or ✕ to close.
- Clicking a line to seek would need playback control, which is an open decision (TODO, Milestone
  7, "Seek from the showcase and the lyrics pane"), so lines are not clickable.

---

## 19. The full-screen showcase

```
player-bar button / "Full-screen showcase" in the menu --CH.showcaseOpen--> openShowcase (window.ts)
  window.setFullScreen(true), the showcase view on top of every other, setLyricsWanted('showcase')
renderer/showcase: now-playing + lyrics (as the pane gets them), artwork sampled for its colour
Escape / ✕ --CH.showcaseClose--> closeShowcase: back out of full screen, focus to SoundCloud
```

Rules that hold this together:

- **A view of ours, never SoundCloud's page.** The backlog once planned it as an element appended
  to their `document.body`; §7 forbids that, so it is a `WebContentsView` covering the whole window,
  positioned by `layout()` like every other view. SoundCloud's page plays on underneath, untouched.
- **Full screen belongs to the showcase.** Opening it takes the window full screen only if it was
  not already, and closing it gives that back (`showcaseLeavesFullScreen`). Leaving full screen any
  other way (macOS's green button) closes it; so does a page status that hides SoundCloud's page,
  and closing the window on macOS. `windowStateKeeper` is told `fullScreen: false`, because by
  default it restored full screen on the next launch — with no showcase in it.
- **The backdrop is one flat colour from the artwork** — no blur, no gradient (DESIGN.md). The view
  draws the artwork into a 24px canvas and `artworkColour` takes the hue holding the most colour
  (not the average, which is a muddy olive for most sleeves, measured); `showcaseBackdrop` deepens
  it until the ink has 7:1; `showcaseInks` derives the muted ink as the dimmest mix that keeps
  4.5:1. All pure and tested. Reading the canvas needs CORS: SoundCloud's image host answers
  `Access-Control-Allow-Origin: *` (measured), and a canvas that cannot be read falls back to the
  neutral backdrop rather than breaking.
- **Artwork at 1080px.** `artworkSources` asks for `-t1080x1080` first (served for every artwork
  tried, 2026-10-28), then the 500px one now-playing carries. Its CSP adds exactly
  `https://*.sndcdn.com` to `img-src`, as §6 requires.
- **Its own controls**: previous, play or pause, next, and BetterSoundCloud's own volume (down,
  up, mute, with the level shown a moment), at the bottom centre with the close button's manners.
  Keys: Space, ← / →, − / +, M (↑ / ↓ stay MilkDrop's). They go through `main/playback.ts` and
  nowhere else (§23: the system's media controls; the volume is ours in the mixer, never
  SoundCloud's slider), from the showcase only (`showcasePlayback`, `showcaseVolume`, checked by
  `isShowcasePlayback` / `isShowcaseVolume`). Where playback or volume cannot work on this computer
  (`getShowcaseControls`, from `playbackAvailability`) the buttons are disabled and say so.
  **Seeking still is not possible**: SoundCloud registers no seek-to handler, so the progress stays
  a rule with no knob and lines are not clickable (TODO, Milestone 7).
- **The close button and the cursor hide** 2.5s after the pointer stops (a `setTimeout` reset on
  pointer movement, not polling) and come back on any movement or key; keyboard focus keeps them.
- **With the Visualizer plugin on**, what is heard is drawn behind it all (§22): a canvas under the
  sleeve's layer, in the showcase's own ink.

---

## 20. Updates

```
Widevine settles (ready or failed) --startUpdates()--> main/updater.ts startUpdater()
  10s later, then every 12h while "Update automatically" is on (general.checkForUpdates):
  electron-updater checks latest.yml / latest-linux.yml on GitHub Releases
    install reach (Windows setup .exe, AppImage): download in the background --> ready
    tell reach (portable .exe, .deb, .rpm): available, with a link to the release page
  ready / told --> one system notification per version (none while Settings is open)
  --CH.updateStatusChanged--> renderer/settings/UpdateStatus.svelte (the line under the setting)
"Restart now" --CH.updateAction 'install'--> quitAndInstall; installs on quit while the setting is on
```

Rules that hold this together:

- **What a copy can do depends on how it was installed** (`installKind`, `updateReach` in
  `src/shared/updates.ts`): the Windows installer and the AppImage update themselves; the portable
  build cannot replace itself, and the .deb/.rpm would install as root with signature checks off
  (ours are unsigned), so those three only say a new version exists and link to it; a copy run from
  source, an unpacked folder, Nix or a distro build does nothing. Decided by the maintainer
  2026-10-28. `electron-updater` is never even loaded where the reach is `none`. On Windows an
  installed copy is told from an unpacked folder by `resources/app-update.yml`, which
  electron-builder writes for the installer and not for `--dir` (`hasUpdateConfig`): without the
  check, a `--dir` folder took itself for an installed copy and its updater failed (2026-10-29).
- **We decide when to download** (`autoDownload` off): at once while the setting is on, on
  "Download and install" while it is off. Off means nothing automatic at all — no checks, no
  download, no install on quit. "Check now" works either way.
- **Never before Widevine has settled**, so a first launch's Widevine download has the line to
  itself. A failed Widevine install still starts the updater: an update may be the fix.
- **A newest release without `latest.yml` is "up to date", not an error** (`readUpdateError`):
  every release before 0.8.0 is one, and so is the current newest public release until 0.8.0 is
  published. electron-updater's own codes are matched, not its messages.
- **The words are pure and tested** (`describeUpdateStatus`, `updateNotification`): a status line
  in DESIGN.md's voice with exactly one button, and the percentage in tabular figures.
- **Installing restarts through `relaunchAfterQuit`** (§1). On an AppImage, electron-updater's own
  force-run started the new copy before the old one quit, so it found the single-instance lock held
  and exited; the updater only swaps the file and `relaunch.ts` starts the new one after this copy
  has exited, with the same arguments and none of its open files. Windows' installer waits for the
  app to close and opens the new version itself.
- **Every download is checked against the feed's sha512**, so a Windows differential download is
  byte-identical to the signed installer. The installer is code-signed after electron-builder
  wrote `latest.yml` and the blockmap, so `scripts/refresh-windows-feed.mjs` re-describes it (§1):
  a stale hash would fail every update. No `publisherName` is set yet, so electron-updater checks no
  publisher. Setting it waits for the first release under the real certificate (docs/TODO.md).
- **Verified end to end on Linux** (2026-10-28): a 0.8.0 AppImage fed a local 0.8.1 feed checked,
  downloaded, showed the notification, and on "Restart now" came back as 0.8.1 on its own profile.
  **And on Windows** the same day: installers of 0.8.1 → 0.8.2 → 0.8.3 against a local feed
  downloaded differentially (2.3 MB of 103 MB), installed silently, reopened with `--updated`,
  still signed in, and kept a taskbar pin. Running an installer by hand removes the pin instead:
  with `allowToChangeInstallationDirectory` on, electron-builder keeps shortcuts only on an update.
  The per-release steps are in docs/RELEASE_CHECKLIST.md.

---

## 21. The audio engine and the Equaliser

```
Equaliser plugin --bsc.audio.set(filters)-------> plugins.ts: readAudioFilters
Pitch plugin     --bsc.audio.setPitch(semitones)-> plugins.ts: readAudioPitch
  --> main/audio.ts: every plugin's filters, in plugin-id order; every plugin's shift, added up
      (combinePitch, within ±12); flat filters and no shift = nothing asked
  --> only then: a hidden WebContentsView (renderer/audio), never added to the window
        main: expectTabAudioCapture(content) + content.getMediaSourceId(audio view)
        --CH.audioConfigure { sourceId, pitch, filters, preampDb }--> getUserMedia({ chromeMediaSource: 'tab' })
        capture -> pitch shifter (only while shifted) -> preamp -> BiquadFilters -> output -> speakers
                                                                                     -> tap (§22)
                                                                                     -> left, right
                                                                                        (MilkDrop)
  <--CH.audioReport running | failed | pitch-failed | ended | silence-- (isAudioView, readAudioReport)
engine status --{ type: 'audio' }--> plugins with the permission --> their status line
```

Rules that hold this together:

- **Nothing in SoundCloud's page, and nothing standing in the session.** The engine captures the
  content view's own output from a view of ours. Electron attributes that capture's permission
  request to the view being CAPTURED (measured 2026-11-09: the content view, `media`, no media
  types, our renderer's `file:///` origin), so `session.ts` grants nothing by default: main arms
  one grant (`expectTabAudioCapture`) just before making a capture id, for that one view, for the
  ten seconds an id lives, and the first request matching it in every respect uses it up.
  Permission checks stay denied; the capture does not need them.
- **It cannot break SoundCloud.** The app never mutes SoundCloud: while a capture lives, Chromium
  plays the captured view only into it, and when it ends (the view closed or crashed), SoundCloud
  plays normally again. The engine exists only while some plugin asks for a non-flat change; a flat
  curve or a stopped plugin means no view and no capture. Safe mode never starts it.
- **It steps aside rather than retry what keeps failing**: a refused capture, the view crashing
  twice (it is made again once), the capture ending by itself three times, or SoundCloud's clock
  running six seconds while the capture hears exact digital silence (`noteCaptureClock` counts only
  forward steps of a playing track, so pauses, seeks and new tracks never count — the guard for
  audio that bypasses what capture copies from, such as Windows' hardware DRM path). It stays
  aside until nothing asks for it: turning the plugin off and on retries. Every plugin with the
  permission hears why (`describeAudioStop`, always ending "SoundCloud plays as normal").
- **No plugin can make SoundCloud louder or clip it.** The preamp is minus the largest boost of the
  whole chain anywhere from 20 Hz to 20 kHz (`headroomDb`). Gains are clamped to ±24 dB per filter.
- **Pitch is Signalsmith Stretch** (MIT, npm `signalsmith-stretch`, pinned; its licence ships in
  `resources/licenses/`), WebAssembly in an AudioWorklet. Vite emits its one file as an asset
  (`signalsmith-stretch?url`); main.ts imports the module from that URL and points the library's
  `moduleUrl` at it, because left alone it loads its worklet from a blob: URL, which the CSP
  refuses. The view's CSP adds `'wasm-unsafe-eval'` (§6): without it the WebAssembly is refused
  in the page and in the worklet alike (measured). The shift comes before the filters, so an
  equaliser shapes the sound as heard, and it never changes the level (measured within 0.2 dB),
  so the preamp ignores it. Its 80 ms block is its delay (as accurate as the 120 ms default on
  tones, measured).
- **One graph per shape.** Everything after the capture lives in one AudioContext. Adding or
  removing the shifter builds a fresh one and crossfades: a Signalsmith node keeps working with
  nothing connected, so closing its context is the only way to free it. Changing the shift or the
  filters happens in place. The view reports `running` only once its first graph, shifter
  included, is built, so the packaged smoke check's "On" proves the WebAssembly loaded. Measured
  end to end on the built page (2026-11-10): a 1000 Hz tone at +12 heard at 2001 Hz, and each
  change heard within about 0.1 s.
- **A shifter that fails steps the engine aside only while a shift is asked**: `pitch-failed`
  latches like any failure, but `reconcile` releases it once the added shift is 0, so turning
  Pitch off lets the Equaliser work again.
- **Speed is not possible.** It would have to change SoundCloud's own media element, which is not
  in the document (§8), and a live capture cannot run ahead of its source. Declined in
  docs/TODO.md.
- **The curve is the sound.** `graphicEqualiser` turns band gains into a low shelf, peaks and a high
  shelf, then corrects their gains until the summed response passes within 0.25 dB of every band
  (tested on extremes). The editor draws that response with Web Audio's own coefficients
  (`filterResponseDb`), and the plugin asks for exactly those filters (tested).
- **Measured, not assumed** (2026-11-09, this Electron, Google's Angel One Widevine test stream,
  never SoundCloud): the capture carries Widevine-encrypted audio, and adds about 0.1 s. The view
  needs `backgroundThrottling: false` (its silence check is a timer) and
  `autoplayPolicy: 'no-user-gesture-required'`. Not yet checked by ear: a real SoundCloud
  protected track, the media flyout while captured, an output-device switch (docs/TODO.md).
- Lyrics timing does not yet add the engine's delay: about 0.1 s for the capture, 0.18 s with the
  shifter. Within what the nudge covers, and next in docs/TODO.md.

---

## 22. The Visualizer

```
Visualizer plugin --bsc.audio.visualize({ showcase: 'bars'|'ring'|'wave'|'milkdrop'|'off', strip: …,
                                          view: …, presets: 'timed'|'track'|'still' })-->
  plugins.ts: readVisualizerConfig --> main/visualizer.ts: the look per place (first plugin by id)
a place drawn on screen --setVisualPlaceShown(place)--> main/visualizer.ts
  showcase: openShowcase / closeShowcase
  strip: layout(), while its view exists, a track is loaded, the page is up and nothing covers it
  view: layout(), while it is open, the page is up and no showcase covers it
  a place drawn with a look --> setAudioVisual(true, MilkDrop?) --> main/audio.ts runs the engine
  (even with no filters and no shift), AudioConfig.visual = true, visualWave = MilkDrop drawn
renderer/audio: an AnalyserNode (FFT 4096) on the output, every ~16 ms on a timer:
  bandLevels (+ each channel's 1024 samples, for MilkDrop) --CH.visualFrame--> main: isAudioView,
  readVisualFrame
  --CH.visualFrameChanged--> renderer/showcase, renderer/visual-strip, renderer/visual-view
  --> lib/Visualizer.svelte (canvas, rAF, eased; where it draws from showcaseLayout / stripLayout /
      viewLayout), or lib/MilkDrop.svelte (Butterchurn, WebGL, from the channels)
```

Rules that hold this together:

- **A plugin, so it can be turned off.** The maintainer's requirement: it is the built-in
  "Visualizer" plugin (`resources/plugins/visualizer`), off by default, and off, crashed or removed,
  its request goes (`clearVisualizer`), nothing is drawn, its views and its player-bar button go,
  and the engine stops listening for it. A plugin has no screen, so it only says which look
  it wants where; the app's views draw.
- **It listens only while it is drawn.** `updateDemand` in main/visualizer.ts asks the engine for
  frames only while a place with a look is on screen. While it listens, SoundCloud's sound goes
  through the engine, with its 0.1 s delay and its rules for stepping aside (§21). The strip is on
  screen whenever a track is loaded, so with it chosen, the engine runs for the whole session.
  Starting and stopping it moves the sound 0.1 s later and back; heard with real music in a
  signed build, nobody noticed a skip (the maintainer, 2026-11-13), so it stays on demand.
- **The tap is at the end of the chain**, after Pitch and the Equaliser, so the bars show what is
  heard and stay in step with it. The engine's other analyser, before the shifter, is the silence
  check and nothing else.
- **A timer in the engine's view, animation frames in the drawing view.** The engine's view is
  never shown, so it never gets `requestAnimationFrame` (measured 2026-11-11: none at all, while a
  16 ms timer ran about 56 times a second with `backgroundThrottling: false`). Silence is sent once,
  then nothing until there is sound. The drawing view eases every bar toward its frame on each
  animation frame (`follow`: 40 ms up, 220 ms down; `nextPeak`: hold 320 ms, then fall) and stops
  its loop once everything has fallen, so a paused track costs nothing there either.
- **About 60 frames a second, whatever the screen** (`drawDue`, 12.8 ms between drawn frames, for
  every look, MilkDrop's too). Animation frames come at the screen's refresh, and on a 240 Hz
  screen Bars drew 240 a second: 18% of a core in its view and 32% in the GPU process, against
  11% and 13% capped (measured 2026-11-13, the view of its own). 60 and 75 Hz screens still draw
  every frame; 120 and 240 Hz draw 60, 144 Hz 72, 165 Hz 55, steadily (tested).
- **What a frame holds** (`shared/visualizer.ts`, pure and tested): 64 log-spaced bands from 30 Hz
  to 16 kHz, each band's loudest bin (or, below a bin's width, the spectrum read between the two
  nearest bins, so the bass slopes instead of stepping), tilted +3 dB an octave around 1 kHz so
  music reads level, scaled from −78 to −18 dB. Nothing else: every look is drawn from the bands.
  Main checks every frame.
- **Where each place draws is pure and tested** (`showcaseLayout`, `stripLayout`): the drawing
  view measures (the showcase its sleeve and notes, the strip its own size) and asks on every
  frame, so a resize needs no listener.
- **The looks** (`lib/visualizer-draw.ts`): in the showcase, Bars under the sleeve and its notes,
  across their width; "Around the artwork", a fringe of 2px hairlines standing out from the
  sleeve's four edges (the sleeve is a square print, so a circle would cut into the notes; thick
  bars there read as a chip's pins, seen 2026-11-11), bass at the bottom middle, treble at the top;
  and "Waveform", a flowing line through the bands, mirrored about its middle, over a faint body.
  It began as an oscilloscope of the raw wave, which jumped about with real music (the maintainer,
  2026-11-12), so the frames no longer carry the wave at all. In the strip, Bars are hairlines (2px
  every 6px at half strength, blended between bands, no peak marks: `drawHairlines`), because 64
  blocks in a band that short read as a row of tiles (seen 2026-11-12); Waveform rises from the
  bar's edge (`drawFlow(…, rise)`), since a line across the middle struck through the page's
  text. Flat ink, square ends,
  no glow (DESIGN.md, "Visualizer").
- **Reduced motion removes it.** main/visualizer.ts reads the system's switch
  (`systemPreferences.getAnimationSettings`), draws nothing and runs no engine for it, and
  `visualize` answers `reducedMotion: true` so the plugin's row says why. The drawing view checks
  `prefers-reduced-motion` too.

### The strip above the player

Bars standing on the top edge of SoundCloud's player bar while browsing: the `visualStrip` view
(`renderer/visual-strip`), transparent, 40 window pixels tall (`VISUAL_STRIP_HEIGHT`), over the
bottom of SoundCloud's page. SoundCloud's bar is left exactly as it is.

- **It steps aside for the pointer.** What is under a view of ours cannot be clicked, and the
  queue, the volume slider and the ad panel open upward from SoundCloud's controls, right where
  the strip floats. So main watches the pointer (`watchVisualStrip`, every 60 ms, only while the
  strip is in place and the window focused, like the hidden header's watcher) and hides the view
  once the pointer is within 12 CSS px of it or on the bar under it (`stripAside`, pure and
  tested). It comes back only when the pointer is 160 CSS px clear, past the volume slider, which
  opens on hover: coming back under a pointer moving down the slider would close it. The maintainer
  first asked for it under the controls, inside a grown bar; seen there, they wanted it above
  (2026-11-12).
- **The page makes room, SoundCloud's bar does not.** `stripCss` pads `#app`, so the page's last
  row can scroll clear of the strip, ends the newer pages' frame above it, and lifts the toasts
  (`.announcements.m-offset`) above it so an "Undo" is never under it. Every rule is scoped to
  `html:has(.playControls.m-visible)` and goes after the theme with the other layout rules.
- **`layout()` decides it, like every other view**: wanted while the view exists (the plugin
  chose a look for the strip), a track is loaded (`setTrackLoaded`, from now-playing: SoundCloud
  fills its bar's title exactly while it shows the bar) and the page is up; drawn while no
  showcase covers it; in place while the engine runs (`shell.visualStripShowing`, which the page's
  room, `stripReserve`, also reads); visible while not aside. It spans the page, stopping at the
  lyrics pane while that is open. The page's stylesheet is re-applied only when it flips.
- **No strip the engine cannot fill.** While the engine has stepped aside (`setAudioStopped`, from
  `onAudioStatusChange`: safe mode, a refused capture, the silence guard), the strip goes. It goes
  on asking for sound, so the engine stays aside instead of retrying (§21); turning the plugin or
  the strip off and on retries. `setAudioStopped` lays out on the next turn, since the engine can
  stop while `layout()` is asking it to start. The silence guard counts only before the capture
  has heard a track, since with the strip the engine runs all session: counting a song's silent
  ending once stepped it aside after one song (2026-11-12).
- **Its colours are SoundCloud's icon colours** for the page's light or dark: `onPageTheme`, like
  the player buttons, so a theme's `@mode` or Glass (always dark) too. White on dark, `#333` on
  light: the exception DESIGN.md allows for overlays on SoundCloud's bars. Coming back after
  stepping aside, it fades in over 180 ms (`visibilitychange`); going, it is gone at once.

### The view of its own

What is heard, over SoundCloud's page area between its header and play bar: the `visualView`
(`renderer/visual-view`), opened from a third player-bar button or "Show visualizer" in the
right-click menu, both there only while the plugin chose a look for it (`setVisualViewAvailable`,
from `onVisualizerChange`). Escape or its ✕ closes it.

- **A room painted from the artwork, like the showcase**: one flat colour and its inks
  (`lib/artwork-room.ts`, shared with the showcase, so its CSP adds `https://*.sndcdn.com` to
  `img-src` like the showcase's), the look large across it (`viewLayout`) and drawn at twice the
  strength (`strong`): here the visualizer is the subject, not decoration under text. Nothing
  loaded or paused, it says so in the middle of the room.
- **The plugin chooses the look; the view can try another.** A switch at its top (Bars,
  Waveform, MilkDrop where it can run), or ← and →, change the look for as long as it is open
  (`stepIndex` through the looks on offer); a new choice in the plugin's settings replaces it.
  It tells main the look it draws (`reportVisualViewLook`), since MilkDrop needs the channels. The controls and the cursor go once the pointer
  rests, like the showcase's.
- **The player bar makes room for its button.** The button comes first, so lyrics and the showcase
  never move; the buttons' width is 92px, 126 with it (`playerButtonsWidth`), and the reservation
  in SoundCloud's bar reads the same number, re-applied whenever it can or cannot open. The
  button is pressed while the view is open (`onVisualViewState`).
- **`layout()` places it** under SoundCloud's header and above its bar, stopping at the lyrics
  pane, and hides it with the page. The strip steps back while it is open (the same thing twice);
  the engine listens for it only while it is drawn, not under the showcase. F6 treats it as the
  page it covers (`viewFor`/`areaOf` in main/focus-cycle.ts). It closes when the plugin drops
  its look, and it is focused on opening, so the keys work at once.

### Behind the page

MilkDrop floating behind SoundCloud's page: the `visualBackdrop` view (`renderer/visual-backdrop`),
the bottom of the window, UNDER the content view. The plugin's `backdrop` place takes MilkDrop
only (`LOOKS_FOR`); bars there would be the strip again. Off by default.

- **Light alone** (`lib/glow.ts`, MilkDrop's `glow` prop): MilkDrop draws into a canvas out of the
  document, and one WebGL pass shows it read as light on black, so each pixel's alpha is its
  brightest channel (its colour is then already premultiplied) and black is fully clear. Haze near
  black fades out (`HAZE`), or it greys the glass. What shows is the light over whatever is under.
- **The page is see-through while it exists** (`seeThrough` in window.ts: glass, or the backdrop).
  The page's stylesheet, the `/n/` frame, the dark palette (`pageMode`) and the hidden-header sheet
  follow `seeThrough`, not `shell.glass`; `setSeeThroughColours` clears SoundCloud's view, and the
  window is the glass, or without it `#121212`, a dark ground for the light. The Background steps
  aside while it is chosen, as for Glass (`currentBackground` in index.ts), or its picture would
  cover it. So it works with or without Glass; on glass it floats over the blurred desktop.
- **Never in the way**: under the page, it takes no click, scroll or key. Its preset is stepped from
  outside: `shortcuts.backdropNextPreset` / `backdropPreviousPreset` (Ctrl+Alt+↓ / ↑) and "Next /
  Previous background preset" in the right-click menu (`backdropPresets`), through
  `stepBackdropPreset`, which answers false while it is not drawn so the key goes on. A stepped
  preset's name shows for 3.5 s above the play bar, with no plate or shadow (§17).
- **Drawn** (visible, and sent frames) while a track is loaded and the page is up, not under the
  showcase, Settings or the welcome; but the engine keeps **listening** for it under those
  (`setVisualPlaceShown('backdrop')` follows `backdropListening`, not `backdropDrawn`): stopping
  and starting the engine moves the sound about 0.1 s and back, and opening Settings skipped the
  music each time (2026-12-02). Shown only while SoundCloud plays (`hidden` when paused), at the plugin's strength (`backdropStrength`, 0.2 to 1: Soft 0.35, Medium 0.6, Strong
  0.9) as its canvas's opacity. Without hardware WebGL it is nothing, not Bars (`getVisualizer`).

### Liked presets

The listener likes MilkDrop presets, and "MilkDrop plays" (`presetSet`, the plugin's setting: All
presets / Liked only) plays only those, wherever MilkDrop shows. With nothing liked yet, Liked
only plays every one (`presetOrderFor`), so it never goes dark.

- **Liked from behind the page**: Ctrl+Shift+L (never Ctrl+Alt and a letter: that is AltGr on Windows, which types one on many keyboards) (`shortcuts.backdropLikePreset`) or "Like / Unlike
  this background preset" in the right-click menu, through `likeBackdropPreset`. The backdrop tells
  main the preset it shows (`reportBackdropPreset`, checked by `readPresetName`), so main knows
  what to like without asking. The name pops up with a ♥ when a like changes.
- **Kept by name** in `<userData>/milkdrop-likes.json` (`main/milkdrop-likes.ts`, `readLikes`,
  `toggleLike`): the pack's order is not stable between versions, its names are. Pushed to the
  showcase, the view of its own and the backdrop (`onMilkdropLikes`), each of which re-orders on a
  change and keeps the preset showing when it is still among them.

### MilkDrop

MilkDrop's presets, in the showcase and the view of its own (never the strip, which floats over
SoundCloud's page): Butterchurn's WebGL renderer (`lib/MilkDrop.svelte`, loaded by
`lib/milkdrop.ts`), from the sound's two channels.

- **Butterchurn 3.0.0-beta.5 and the `all` pack of `butterchurn-presets` 3.0.0-beta.4**
  (472 presets, every one EEL, measured 2026-12-02; the `minimal` pack's 29 until then), MIT, pinned devDependencies, bundled into chunks of their own that load only when
  MilkDrop is first drawn. Their licences, and those of what Butterchurn bundles (eel-wasm, MIT;
  AssemblyScript's loader, Apache-2.0; a Math polyfill, MIT), are in
  `resources/licenses/butterchurn.txt`. `milkdrop-presets.test.ts` holds all three to it.
- **WebAssembly, never `new Function`.** 2.6.7, npm's `latest`, compiles every preset with
  `new Function`, which our CSP forbids. 3.0's beta compiles a preset's EEL equations to
  WebAssembly (`onlyUseWASM`), so the two views add `'wasm-unsafe-eval'` and nothing else.
  Measured 2026-11-13 in this Electron: all 29 presets load and draw under that policy, none
  under the standard one, and nothing asked for `'unsafe-eval'`. `readPresetPack` keeps only
  EEL presets; the test fails if the pack holds any other kind.
- **The sound.** Butterchurn gets no AudioContext and reads no AudioNode: each animation frame
  hands it the latest channels (`render({ audioLevels })`, undocumented, read from its source).
  The engine reads them with a channel splitter and two analysers at Butterchurn's size
  (`VISUAL_WAVE`, 1024) and sends them only while MilkDrop is on screen (`AudioConfig.visualWave`,
  from `updateDemand`, which knows the look the view of its own draws through
  `setVisualViewLook`). No channels for 150 ms is drawn as silence. Butterchurn assumes 44.1 kHz
  for its bass/mid/treble split; the capture runs at 48 kHz, a 9% shift nobody can see.
- **Only on the graphics card.** Without hardware acceleration Chromium still offers WebGL, in
  software, at 12 to 112 ms a frame (measured), which would slow the whole app. So main draws
  Bars in MilkDrop's place (`milkdropPossible`: `app.getGPUFeatureStatus().webgl` must start with
  `enabled`; `unavailable_software` without acceleration, measured), and `visualize` answers
  `milkdrop: false` so the plugin's row says why. The views check the renderer too
  (`hardwareWebgl`: no SwiftShader, WARP or llvmpipe) and do not offer it, and a MilkDrop that
  cannot start (no preset compiles) says so (`onfail`) and its place draws Bars.
- **What it costs.** It renders at the room's CSS size, never device pixels, scaled down past
  about a 1080p frame (`milkdropRenderSize`), at most about 60 frames a second like every look,
  and only while SoundCloud plays: paused, it holds its last frame and costs nothing. Closing the
  view frees its WebGL context at once (`loseGLContext`). Measured 2026-11-13 in the view of its
  own at 1280×760 (RTX 3070): about the CPU of Bars, 4 to 6% of the graphics card, and about
  95 MB more memory (its view and the GPU process) while it is open. Both views ask whether WebGL
  is on the graphics card as they start, whatever their look (`hardwareWebgl`): an A/B showed that
  asking only once MilkDrop was wanted made them paint about 20 ms later, not sooner.
- **Presets** come in a shuffled order (`presetOrder`, every one once before any repeats) and
  change by themselves as the plugin's "MilkDrop changes preset" says (`presets`: every 30 s with
  a 2.7 s blend, with each new track, or only when asked); ↑ and ↓ change them in both views
  (1 s blend), and the view of its own shows the name with two buttons. Loads go one at a time,
  so the last key pressed wins.
- **How it sits in each room.** In the showcase it is multiplied into the room's colour
  (`shade`): nothing it draws is lighter than the room, so every word keeps the contrast it has on
  the room alone (7:1 ink), and it reads as moving light and shade in the artwork's colour. In
  the view of its own it is the subject, at full strength; its controls stand on a plate of the
  room's colour; paused, it is shaded like the showcase so "Paused" reads; with nothing loaded it
  is loaded but out of sight (`hidden`), so it shows at once when music starts.
- `[data-bsc-milkdrop]` says `loading`, `ready` (a preset compiled) or `failed`: the packaged
  smoke check reads it in both views.

---

## 23. Shortcuts and playback control

```
Settings → Shortcuts: a `keys` setting per action (up to two combinations, '' for none)
  main/shortcuts.ts
    in the window: `before-input-event` in every view (web-contents-created) --matchesKeys--> action
    from other apps: `globalShortcut`, only the playback and volume keys whose
                     "Also in other apps" switch is on, only while set
  actions (index.ts `shortcutActions`): focus (focus-cycle.ts), Settings, reload/back/forward,
    zoom (the Zoom setting), and through main/playback.ts:
      play/pause, next, previous --> the system's media controls, our own session
          Windows: native/media-controls (C++/WinRT), session found by the app's ID
          Linux:   MPRIS over D-Bus (`dbus-send`), our player found by our pid
      volume up, down, mute --> BetterSoundCloud's own volume in the system mixer
          Windows: the same helper's audio sessions; Linux: `pactl`
tray menu: Play/Pause, Next track, Previous track --> main/playback.ts
```

Rules that hold this together:

- **Playback control has one mechanism and one call site**, `main/playback.ts` (the maintainer's
  decision, 2026-11-15, closing the open decision in docs/TODO.md). It presses the system's media
  buttons for our own media session, which Chromium registers for SoundCloud's playback; the press
  reaches SoundCloud's own Media Session handlers exactly as a keyboard media key or Windows' media
  flyout does. Nothing is typed, clicked or run in SoundCloud's page: §7 and §14 stand. Measured in
  this Electron, 2026-11-15: SoundCloud registers play, pause, next and previous (its next and
  previous call its own `playNext`/`playPrev` with `userInitiated`), skip forward and back, and no
  seek-to; each press takes 1 to 9ms. Until something has played in a launch there is no session,
  and a press does nothing ("no-session").
- **The keyboard's media keys are left to Chromium**, which routes them the same way. There is no
  switch for them: turning Chromium's media-key handling off (`HardwareMediaKeyHandling`) also
  removes the media session itself (measured), and every playback key with it. The maintainer
  removed the old "Respond to media keys" setting for that reason (2026-11-15).
- **Volume is never SoundCloud's slider**, which is in its page. The volume keys move
  BetterSoundCloud's own volume in the system mixer, 5% a press on the step's grid, never past
  100%; turning it up unmutes, as the system's own keys do. Chromium plays sound from its audio
  service process, so main passes every pid `app.getAppMetrics()` has.
- **`globalShortcut` only for what the user turned on.** A key works from other apps only when it
  is a playback or volume key, set, with its "Also in other apps" switch on (on by default: #127
  asks for exactly that), and only while playback control works here. Everything is let go on
  every change and on quit; v0.7.x held the media keys system-wide for its whole life. A key
  another app holds cannot be registered: it still works while our window is in front, and its row
  says so (`ShortcutStatus.taken`). A key registered for other apps is answered by
  `globalShortcut` alone, never also in the window, so it cannot act twice.
- **Keys must be usable.** `refusal` turns down a combination without Ctrl, Alt or ⌘ (unless it is
  an F key: anything else would fire while typing), the media and volume keys, copy/paste/undo, and
  each system's own (Alt+F4, Alt+Tab; ⌘Q, ⌘H, ⌘M, ⌘Tab, ⌘Space). One key belongs to one shortcut
  (`heldBy`); the recorder says which has it and keeps listening. `coerce` applies the rules that
  hold everywhere, so a hand-edited file cannot bind copy.
- **A combination is an Electron accelerator in one spelling** (`normalizeKeys`): modifiers in the
  order CommandOrControl, Control, Alt, Shift. CommandOrControl is Ctrl off the Mac and ⌘ on it, so
  a profile moved between them keeps its keys. A letter is named by what it types when that is a
  Latin letter, else by its place (Persian, Russian layouts); digits and punctuation by their place.
- **While Settings records a key, nothing answers** (`recordingShortcut`): every global key is let
  go and no key acts in the settings view, so the recorder hears even a key that is already set.
  It ends when the recorder stops or its view goes away.
- **Held keys repeat only for volume and zoom.** A held play/pause toggles once.
- **The Windows helper is optional, like Glass's**: built by `npm run native:build`
  (scripts/build-native.mjs builds both addons; the release requires them), loaded from
  `resources/native/media-controls.node`, unpacked from the asar. Without it the playback and
  volume rows say so (`statusFrom`), and nothing is registered for them. Linux needs `dbus-send`
  (playback) and `pactl` (volume); neither part has been seen on a real Linux machine yet, nor
  global keys under Wayland. macOS has neither: there is no macOS build, so those rows are not
  shown there (`platforms`).
- **The page's keys act only where they make sense**: reload, back, forward and zoom from the bar,
  the page and the panels beside it, not from Settings, the welcome, the showcase or the
  right-click menu, where they would reach behind what the user is looking at. An action answering
  false leaves the key to the view.

---

## 24. Languages

```
resources/languages/<code>.json (shipped) + <userData>/languages/<code>.json (the user's, which wins)
  --main/languages.ts startLanguage(general.language)--> setLanguage() in main, first thing at startup
        'system': the first of the computer's languages there is a file for, else English
  --CH.languageGet (sendSync, as each view opens)--> window.bsc.language
        --lib/start-view.ts--> setLanguage(), <html lang dir>, then the component mounts
  --plugin-words.ts, in the start message--> bsc.t / bsc.language in each plugin's process
t('key', values) = that language's text, or en.json's
```

Asked for in issue #140; decided by the maintainer 2026-12-24: keys in one `en.json`, a restart to
switch, a languages folder in the profile, and right-to-left from the start. English is the only
language shipped so far; others come from contributors. The translators' guide is
`docs/TRANSLATING.md`.

Rules that hold this together:

- **One file per language, and nothing else to change.** A language is found by its file's name (a
  BCP 47 code). `en.json` has every key; a file missing some, or still in English in places, works,
  and shows English there. Never make a missing translation fail a test: a feature must not wait for
  its translators. `npm run languages` lists what each one misses.
- **`t` runs inside a function, never while a module loads**, when the language is not known yet: a
  text in a module constant would stay English for good. ESLint refuses it (`no-restricted-syntax`
  in eslint.config.js). In a component's `<script>` it is fine: that runs as the view mounts.
- **Keys are checked by the compiler** (`MessageKey` is en.json's own keys). `optionalText` is only
  for a key put together at run time that may not exist, such as a setting's `help`.
- **Whole sentences, never pieces**: word order and endings differ. `count` picks the plural form by
  the language's own rules (`Intl.PluralRules`; the `_one`, `_few`, `_other` endings translation
  tools know), and `Intl.ListFormat` joins lists.
- **A text is never HTML.** A link inside a sentence is `<link>…</link>` in the text, cut out by
  `splitTags` and drawn by `lib/Sentence.svelte`.
- **A language file is untrusted input**: `readLanguageFile` keeps only texts with known keys and the
  English text's placeholders, and says what it left out (`mistakes`, shown under the setting to
  whoever is writing the file). It never throws, and an unreadable file means English.
- **The language is a synchronous value in the preload**, not something a view asks for later: main
  pushes a view its first state as soon as it has loaded, and a view still waiting to mount would
  miss it. It is the only `sendSync`, so its handler must set `returnValue` on every path.
- **Stay in English**: logs, plugin.json's and language files' own errors, Chromium's and the
  updater's messages quoted inside ours, "What's new" (CHANGELOG.md), theme names, and every text
  on SoundCloud's page, which is not ours to change (§7).
- **The Discord card's buttons are cut at 32 characters** (`MAX_BUTTON`, shared/presence.ts): Discord
  refuses the whole update for a longer one. A test holds shipped languages to it.
- **Seen in** a made-up long language and a made-up right-to-left one, every view, 2026-12-24. Not
  yet seen: a real translation, and the tray and system dialogs in anything but English.
