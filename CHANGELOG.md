# Changelog

Each version's entry is also its release notes on GitHub.

## Next (not released yet)

- **BetterSoundCloud can speak your language** (Settings → General → Language,
  [#140](https://github.com/AlirezaKJ/BetterSoundCloud/issues/140)). Its bar, panels, menus and
  built-in plugins can now be translated, and follow your computer's language when there is a
  translation for it. This version has English only; adding a language is one text file, which you
  can try in the installed app without building anything
  ([how](https://github.com/AlirezaKJ/BetterSoundCloud/blob/main/docs/TRANSLATING.md)). Languages
  written from right to left turn the panels round. SoundCloud's own page keeps the language
  SoundCloud gives it.
- **The track downloader is back** (Settings → Plugins → Downloader). Turned on, it puts a
  download button in the play bar, which saves what's playing to your Downloads folder, as MP3
  where SoundCloud offers it and AAC (`.m4a`) otherwise; a notification says it's saved, and
  clicking it shows the file. **Change folder…** under the plugin picks another folder to save
  to. Unlike 0.7.x's, a title with `/`, `:` or `?` in it saves fine, a failed download says why
  instead of staying on "Started downloading", and "Saved" means the whole file is written.
  Tracks protected by DRM and 30-second previews can't be saved, and it says so. It's off until
  you turn it on, and **if SoundCloud starts blocking you, turn it off**: it asks SoundCloud for a
  track in a way SoundCloud's own page doesn't, and stops asking by itself if SoundCloud's bot
  check refuses it. By @ApOTaG in [#133](https://github.com/AlirezaKJ/BetterSoundCloud/pull/133).
- **Play, pause, skip and change the volume in the full-screen showcase**: buttons at the bottom
  that show when you move the pointer, or Space, ← / →, − / + and M. The volume is
  BetterSoundCloud's own, as with the volume shortcuts. By @Jeter361 in
  [#131](https://github.com/AlirezaKJ/BetterSoundCloud/pull/131).
- **Import browser sign-in reads cookies.txt files too**, the format the "Get cookies.txt"
  extensions write, as well as Cookie-Editor's JSON. Choosing one used to do nothing.
  By @Jeter361 in [#130](https://github.com/AlirezaKJ/BetterSoundCloud/pull/130).
- **Fixed: SoundCloud reloading over and over, with no way to sign in.** When SoundCloud stopped
  accepting a saved sign-in and its own sign-out couldn't remove it, the page signed itself out
  every few seconds. The app now clears that sign-in itself and opens SoundCloud signed out, ready
  to sign in again. By @Jeter361 in [#129](https://github.com/AlirezaKJ/BetterSoundCloud/pull/129).
- **Fixed: Last.fm showing "Scrobbling now" but never saving the track**
  ([#132](https://github.com/AlirezaKJ/BetterSoundCloud/issues/132)). It happened while
  SoundCloud's play bar showed the time left instead of the track's length: a click on the time
  at the right of the seek bar switches between the two, and SoundCloud remembers it. The app
  then took every track for 0 seconds long, too short to scrobble. The Discord card lost its
  progress bar the same way, and lyrics could be timed for another version of the song. On
  0.9.0, clicking that time so it shows the length again brings them back.
- **The visualizer behind the page** (Settings → Plugins → Visualizer → Behind the page):
  MilkDrop's patterns float behind SoundCloud's page while music plays, with their black taken
  out, so only the light shows: over the blurred desktop with Glass on, and over dark without it.
  The page stays on top and clickable. **Behind the page, how strongly** makes it softer or
  stronger; **Ctrl+Alt+↓ / ↑**, or right-clicking the page, steps through the presets and shows
  each one's name. By @Jeter361 in [#131](https://github.com/AlirezaKJ/BetterSoundCloud/pull/131).
- **Liked presets**: Ctrl+Shift+L, or right-clicking the page, likes the preset behind the page, and
  **MilkDrop plays → Liked only** (Settings → Plugins → Visualizer) plays just those, wherever
  MilkDrop shows. By @Jeter361 in [#131](https://github.com/AlirezaKJ/BetterSoundCloud/pull/131).
- **472 MilkDrop presets** wherever MilkDrop shows, up from 29. By @Jeter361 in
  [#131](https://github.com/AlirezaKJ/BetterSoundCloud/pull/131).

### Thanks

To @Jeter361, whose pull requests brought cookies.txt files to the browser sign-in import
([#130](https://github.com/AlirezaKJ/BetterSoundCloud/pull/130)), ended the endless sign-out
reload ([#129](https://github.com/AlirezaKJ/BetterSoundCloud/pull/129)) and put the visualizer
behind the page ([#131](https://github.com/AlirezaKJ/BetterSoundCloud/pull/131)); to @ApOTaG,
who brought back the track downloader
([#133](https://github.com/AlirezaKJ/BetterSoundCloud/pull/133)); to @nosoulvalentine, whose report of Last.fm no longer saving plays
([#132](https://github.com/AlirezaKJ/BetterSoundCloud/issues/132)) led to its cause; and to
@ppshhhtam, whose request to translate the app
([#140](https://github.com/AlirezaKJ/BetterSoundCloud/issues/140)) made room for every language.

## 0.9.0 (2026-11-16)

- **Keyboard shortcuts you choose** ([#127](https://github.com/AlirezaKJ/BetterSoundCloud/issues/127)):
  play or pause, next track, previous track, and volume up, down and mute, with keys you set in
  Settings → Shortcuts, and each one can work while another app is in front. They reach SoundCloud
  the way your keyboard's media keys do. The window's own keys can be changed too, and there are new
  ones: reload, back, forward and zoom.
- **The tray menu plays, pauses and skips.**
- **A new icon of our own**: an orange record sleeve with the record drawn out of it, in place of
  SoundCloud's cloud. Each size is drawn for the size it's shown at, so the taskbar and tray icons
  are sharp at every display scale, and the record shows on a dark taskbar too.
- **A welcome on first launch**: one question at a time, with pictures, about blocking ads, light
  or dark, a theme, Discord and Last.fm, where SoundCloud opens, closing to the tray and updates,
  then signing in. Enter keeps the answer shown, and **Skip setup** is always there. Settings →
  About shows it again.
- **Settings is a page now**, not a small box: it fills the window under the top bar, with the
  sections down the side, and every setting says what it does in a sentence or two. **Search**
  at the top of the sidebar (Ctrl+F) finds any setting, theme or plugin and takes you to it.
  **Ctrl+,** opens and closes it from anywhere.
- **Themes are pictures**: each one in Settings → Themes shows the whole app wearing it, and
  once you've tried a theme, the picture is your own window in it. Light or dark, and the Background,
  are picture tiles too, and the layout settings show a small drawing of what they change.
- **Switches** for every on/off setting. A setting you've changed is marked, with **Reset** to put
  it back, and one that waits for a restart or a reload offers to do it now.
- **About** (in Settings): the version and its updates, what's new in it, and where to report a
  problem. **Discord** shows the card your friends see, with what's playing now.
- **Import browser sign-in** (Settings → Advanced): signed in to SoundCloud with Google in your
  browser? Export soundcloud.com's cookies with Cookie-Editor and choose the file; the app takes
  the sign-in from it and nothing else. By @Jeter361 in [#126](https://github.com/AlirezaKJ/BetterSoundCloud/pull/126).
- **Glass** (Settings → Themes, Windows 11): SoundCloud and the bars around it sit on a live,
  blurred view of whatever is behind the window, and stay that way when another window is in
  front. The glass is dark, so SoundCloud shows in its dark colours while it is on, with any
  theme. If it can't show, in safe mode or with hardware acceleration off, Settings says why.
  By @Jeter361 in [#126](https://github.com/AlirezaKJ/BetterSoundCloud/pull/126).
- **Hide the top bar until you point at it** (Settings → Appearance): SoundCloud's header and the
  window buttons slide away, and come back when the pointer touches the top edge of the window.
  The header stays while you type in its search box. By @Jeter361 in [#126](https://github.com/AlirezaKJ/BetterSoundCloud/pull/126).
- Themes now reach SoundCloud's newer pages too, such as a track's page when signed in, which
  SoundCloud draws in a frame of its own. By @Jeter361 in [#126](https://github.com/AlirezaKJ/BetterSoundCloud/pull/126).

- **An equaliser**, like Spotify's: six bands from 60 Hz to 15 kHz, presets, and a curve you drag
  or move with the keyboard. It shapes everything SoundCloud plays, protected tracks included,
  without touching SoundCloud's page. It is a built-in plugin, off until you turn it on in
  **Settings → Plugins**, and turning it off puts SoundCloud's own sound straight back
  ([#101](https://github.com/AlirezaKJ/BetterSoundCloud/issues/101)).
- **Pitch**: move everything SoundCloud plays up or down by up to an octave, a semitone at a time,
  at the same speed. Another built-in plugin, off until you turn it on, and it works alongside the
  equaliser: the key moves first, so a bass boost stays on the bass
  ([#124](https://github.com/AlirezaKJ/BetterSoundCloud/issues/124)). Playback speed is not
  possible: SoundCloud's player can't be reached from outside its page.
- **A visualizer**: what SoundCloud plays, drawn as it plays, in three places. In the full-screen
  view: bars, a fringe around the artwork, or a waveform, in the view's own colours. Standing on
  the player while you browse: bars or a waveform, stepping aside when you point near them. And in
  a view of its own over the page, opened from the player bar, where the arrow keys change the
  look. And MilkDrop: its classic presets, in the full-screen view and in the view of its own,
  changing every 30 seconds, with each track or only when you press ↑ and ↓ (it needs hardware
  acceleration). A built-in plugin, off until you turn it on in **Settings → Plugins**, with a
  choice for each place, and it listens only while one is on screen.
- Plugins can shape the sound too, with the new `audio` permission
  ([guide](docs/CUSTOM_PLUGINS.md)).

### Thanks

To @Jeter361, whose pull request brought the browser sign-in import, Glass, the top bar that hides
until you point at it, and themes on SoundCloud's newer pages
([#126](https://github.com/AlirezaKJ/BetterSoundCloud/pull/126)); and to @funqu, @yamidarkmagician
and @gyatt936, whose requests became the equaliser, Pitch and the shortcuts
([#101](https://github.com/AlirezaKJ/BetterSoundCloud/issues/101),
[#124](https://github.com/AlirezaKJ/BetterSoundCloud/issues/124),
[#127](https://github.com/AlirezaKJ/BetterSoundCloud/issues/127)).

## 0.8.0 (2026-11-05)

### BetterSoundCloud rebuilt from scratch.

The tracks that greyed out and skipped in 0.7.x play now
([#95](https://github.com/AlirezaKJ/BetterSoundCloud/issues/95),
[#105](https://github.com/AlirezaKJ/BetterSoundCloud/issues/105)). Part of SoundCloud's catalogue
uses Widevine copy protection, and 0.8.0 is signed for it.

0.7.x cannot install 0.8.0 for you, so install it by hand this once. From 0.8.0 on, the Windows
installer and the AppImage keep themselves up to date, and the other builds tell you when a new
version is out.

### Which file?

| You have                         | Download                        |
| -------------------------------- | ------------------------------- |
| Windows 10 or 11                 | `-setup.exe` (the usual choice) |
| Windows, without installing      | `-portable.exe`                 |
| Linux, any distribution          | `.AppImage`                     |
| Debian, Ubuntu, Mint and similar | `.deb`                          |
| Fedora, openSUSE and similar     | `.rpm`                          |

Windows may say "Windows protected your PC" on the first start: choose **More info**, then
**Run anyway**. The app is not signed with a code-signing certificate yet; it does carry the
Widevine signature protected tracks need. There is no macOS build in this release. More detail is
in the [README](https://github.com/AlirezaKJ/BetterSoundCloud#download).

### Coming from 0.7.x

- **Windows:** the installer removes 0.7.x once 0.8.0 is in, whether it came from 0.7.x's
  `Setup.exe` or its `.msi` (which asks for permission, since it was installed for every user).
  **You stay signed in. Your 0.7.x settings do not come across**, so choose your theme and options
  again. The portable build removes nothing: uninstall 0.7.x yourself in Settings → Apps.
- **Linux:** 0.8.0 is an ordinary package, where 0.7.x was a copy of the source code set up by an
  install script. **It starts signed out and with default settings**: 0.7.x kept its data in
  `~/.config/bettersoundcloud` and 0.8.0 keeps it in `~/.config/BetterSoundCloud`, and nothing is
  copied across, on purpose. If your script-installed 0.7.x stopped starting or updating some time
  ago, that was its launcher; there is nothing to repair, just install 0.8.0.
  [How to remove the old copy](https://github.com/AlirezaKJ/BetterSoundCloud#linux).
- **Nix:** the flake is not part of 0.8.0. It built with an Electron that has no Widevine, which is
  exactly the skipping bug this release fixes. It stays on the
  [`legacy/0.7.x`](https://github.com/AlirezaKJ/BetterSoundCloud/tree/legacy/0.7.x) branch.

### New

- **Synced lyrics** in a pane beside the page, and a full-screen view of the track with its artwork
  and lyrics, from [LRCLIB](https://lrclib.net).
- **Themes:** five built in (Dark Cloud, Glassmorphism, Hover, Nocturnal, PostMorphic), or your own
  CSS file, which updates in the app as you save it. A background from the playing track's artwork
  or a picture of your own, and Minimal navigation for SoundCloud's header.
- **Discord Rich Presence** and **Last.fm scrobbling** (a built-in plugin: Settings → Plugins).
  Plugins now run apart from the app.
- **The audio ads between tracks are skipped.** Blocking other ads and trackers is a setting, off
  by default.
- **When SoundCloud cannot load,** the window says why and tries again instead of staying blank.
  Safe mode (`--safe-mode`) starts it with hardware acceleration, ad blocking and the theme off.
- **Settings → Advanced** can clear SoundCloud's cookies and cached data, or reset every setting.
- **On startup, open** Home, Feed, Library, or where you left off. **Minimize to tray on close**
  keeps it playing with the window closed.
- **F6** moves keyboard focus between the bar at the top, SoundCloud's page and the lyrics pane.
- Fix macOS window behavior, native controls and packaging by @droptablemustafa in https://github.com/AlirezaKJ/BetterSoundCloud/pull/118

### Not back yet

The track downloader, the CSS and JavaScript editor, proxy settings, playback controls in the tray
icon, the Gruvbox theme, and bringing 0.7.x settings across. The auto-scroll button and the shuffle
fix will not come back.

### Known issues

- SoundCloud can still block signing in, liking or following with a message about unusual
  activity. It is the other bug this rebuild set out to fix, and it is not fixed yet.
  [What to try](https://github.com/AlirezaKJ/BetterSoundCloud#soundcloud-keeps-blocking-you-reset-your-profile).
- Signing in with Google, Apple or Facebook does not work inside the app yet. Sign in with your
  email address instead.
- The `.deb` and `.rpm` are new, and less tested than the AppImage.
- Windows on ARM runs the x64 build through emulation, and protected tracks there are untested
  ([#58](https://github.com/AlirezaKJ/BetterSoundCloud/issues/58)).

### Thanks

To @ULTRA-VAGUE, whose install script and launcher carried Linux users through 0.7.x until there
were packages; to @demenik and @silverhadch for the Nix flake; and to everyone who reported the
skipping and blocking bugs in enough detail to find them.

---

_0.7.1 and everything before it, in the words of their original release notes, from the GitHub
releases and the app's old in-app patch notes. Every one of them was a beta. Some of what they
describe is not in 0.8.0: see its "Not back yet"._

## 0.7.1 (2026-05-08)

[On GitHub](https://github.com/AlirezaKJ/BetterSoundCloud/releases/tag/V0.7.1)

- Migrated to Castlabs Electron to fix soundcloud added DRM conflict with Electron

## 0.7.0 (2026-05-07)

[On GitHub](https://github.com/AlirezaKJ/BetterSoundCloud/releases/tag/V0.7.0)

- Added Glassmorphism Theme By [reoireopit](https://github.com/reoireopit)
- Added Last.fm scrobbling plugin By [zwroee](https://github.com/zwroee)
- Added Last.fm settings UI panel with api key and secret input fields
- Added user agent customization with an input field in the settings
- Added a reset settings button to the loading screen
- Added a copy option to the right click menu
- Added Nix flake support with a desktop entry By [demenik](https://github.com/demenik)
- Added an automated Linux installer with apt, pacman, dnf and zypper support and NVM integration By [ULTRA-VAGUE](https://github.com/ULTRA-VAGUE)
- Added a start.sh launcher for Linux that checks for updates before starting the app
- Added macOS app icon (icon.icns) for cross platform icon support By [droptablemustafa](https://github.com/droptablemustafa)
- Added a theme support button and description inside the themes section for the current theme support situation
- Added a LICENSE file to the repository
- Reworked the DiscordRPC to a modern version By [LudoMinecraft](https://github.com/LudoMinecraft)
- Reworked the glassmorphism theme to use the currently playing song background instead of a static custom bg
- Reworked the themes order based on the current support situation and added the remaining bsc buttons to the glassmorphism theme
- Reworked the header and playbar background to match the new soundcloud theme system
- Reworked the custombg script with a variable bg color for the new soundcloud theme system
- Replaced all audiobar player icons with svgs that color via css variables to match the chosen soundcloud theme
- Replaced all SCI plugin icons with svgs that color via css variables to match the chosen soundcloud theme
- Optimized plugin loading with deferred Last.fm loading and proper error handling
- Optimized the build configuration to use Squirrel and ZIP makers only
- Improved lyric timestamp sync with the music player time
- Improved the lyric page to auto refresh its content on song switch
- Improved lyric sync animation smoothness
- New feature: 1 second delay on lyric search when switching songs to prevent race conditions
- Fixed the DiscordRPC bug by [demenik](https://github.com/demenik)
- Fixed the glassmorphism sync inside the syncsettingsui function
- Fixed the prefrences typo and an unclosed h5 tag inside the loading screen
- Fixed the user agent typo inside the startup config
- Fixed empty user agent input handling on startup
- Fixed the upsell removal logic inside the SCI plugin
- Fixed path joining for cross platform compatibility
- Fixed song downloading by using a separate path for the downloader instead of the actual ASAR path
- Removed old ad plugins (silentad, reloadonads, reloadandplay) since adblocker-electron now handles them
- Removed the premade example file from the download folder
- Removed the paste option from the right click menu until proper implementation

## 0.6.0 (2025-03-23)

[On GitHub](https://github.com/AlirezaKJ/BetterSoundCloud/releases/tag/V0.6.0)

- Added LRCLIB for lyrics api instead of genius.
- Added complete adblock using @cliqz/adblocker-electron
- Reworked the loadingscreen for less screentime and a more debuging optimized version
- Reworked the rightclick menu with the new neumorphism version
- Reworked the settings interface which is all connected to one slide and can be scrolled down and up using the sidebar
- Reworked the themes section for further expansion of the themes list
- Reworked the file system so its possible to make linux distributions work
- Optimized custombg plugin image quality to the highest possible
- Optimized in soundcloud fullscreen and maximize buttons to always be in the right class state

## 0.5.3 (2024-03-12)

[On GitHub](https://github.com/AlirezaKJ/BetterSoundCloud/releases/tag/V0.5.3)

- Added deeplinks, load any url with "bsc://"
- Added native MediaKeys integration (play, next, previous)
- Added Tray menu
- Fixed header icons scrollbar bug in high zoom
- Fixed the lyric page to auto refresh on new song
- New feature: auto scroll down button for lazy loading
- New setting option: overall zoom factor
- New setting option: on startup load last page
- Several settings page tweaks and ui fixes

## 0.5.2 (2023-05-13)

[On GitHub](https://github.com/AlirezaKJ/BetterSoundCloud/releases/tag/V0.5.2)

- Added lyric showcase feature (Super Experimental)
- Added custom background feature to replace the unused background of soundcloud
- Added basic tooltip to each setting options
- From now when you download a song using the downloader the folder will automatically open
- Replaced the header bar buttons with icons instead of text (SCI)
- Replaced all UI scrollbars same as the SCI scrollbar
- Improved the song showcase animations
- Improved Esc keypress functionality
- New setting option: handle Cntrl + R
- New setting option: handle F5
- New setting option: turn custombg on and off
- New setting option: turn discordrpc on and off
- New setting option: clear the whole application cache and data
- New setting option: go to soundcloud settings page from bsc settings
- No more errors on creating the bettersoundcloud root folder
- Removed for artist button recently added to soundcloud header

## 0.5.1 (2023-04-09)

[On GitHub](https://github.com/AlirezaKJ/BetterSoundCloud/releases/tag/V0.5.1)

- Added soundcloud downloader in plugins tab
- added custom css and js editor
- added settings menu to customize the app experience

## 0.5.0 (2023-02-21)

[On GitHub](https://github.com/AlirezaKJ/BetterSoundCloud/releases/tag/V0.5.0)

- SCI Feature: added a custom minimize, maximize and close button to main soundcloud header frame
- SCI Feature: added song showcase feature and the button of it to down right
- SCI Feature: removed upload, notification, tripledot and messages button from main soundcloud header frame (as they were useless)
- SCI Feature: added a custom go back and forward button to main soundcloud header frame
- app will start on fullscreen (custom buttons will help you to get out of it)
- removed discord rpc start timestamp as it was useless and no point on it
- From now everytime the app start caches clear to update any theme and plugin changes (including update checker) this may result in a high load time but a auto plugin and themes latest fetching

## 0.4.0 (2023-02-03)

[On GitHub](https://github.com/AlirezaKJ/BetterSoundCloud/releases/tag/V0.4.0)

- Added SCI (SoundCloudImprovement) Theme And Plugin By [AlirezaKJ](https://github.com/AlirezaKJ)
- SCI Feature: Removed Try GO+ And Try Next Pro (ADs) Buttons
- SCI Feature: Removed All Products And Discounts (ADs) Banners
- SCI Feature: Added Theme And Plugins Setting Button To Play Controls Bar
- SCI Feature: Replaced Default Browser Scrollbar
- Added Go To Url Option To Right Click Menu
- Updated DiscordRPC Download Link To [This](https://bsc.akj.studio/)
- Updated Plugin Retrieving From raw.githubusercontent.com To jsdelivr.com For A Better Load
- Created A Custom Page For BetterSoundCloud At: bsc.alirezakj.com (now [bsc.akj.studio](https://bsc.akj.studio/))

## 0.3.0 (2023-01-26)

[On GitHub](https://github.com/AlirezaKJ/BetterSoundCloud/releases/tag/V0.3.0)

- Added Nocturnal Theme By [Chloe Chantelle](https://userstyles.org/styles/129712/nocturnal-soundcloud-theme)
- Added Post Morphic Theme By [kantraa](https://userstyles.org/styles/253043/post-morphic-soundcloud)
- Added Hover Theme By [TomDom](https://userstyles.org/styles/216317/soundcloud-hover-theme)
- Added Update Checking System
- Added Automatic Patchnotes From CDN
- Added Links To Each Patch Box
- App Dont Automatically Start On Fullscreen Anymore

## 0.2.0 (2023-01-06)

[On GitHub](https://github.com/AlirezaKJ/BetterSoundCloud/releases/tag/V0.2.0)

- Added Themes Menu
- Added Dark Cloud Theme By [AlirezaKJ](https://github.com/AlirezaKJ)
- Added Plugins Menu
- Added SilentAd Plugin By [AlirezaKJ](https://github.com/AlirezaKJ)
- Added ReloadOnAd Plugin By [AlirezaKJ](https://github.com/AlirezaKJ)
- Added ReloadAndPlay Plugin By [AlirezaKJ](https://github.com/AlirezaKJ)
- Added Database Features To Save Settings And Prefrences
- Fixed Discord RPC To Show The Big Image Of The Song And Diffrent States

## 0.1.1 (2022-12-22)

[On GitHub](https://github.com/AlirezaKJ/BetterSoundCloud/releases/tag/V.0.1.1)

- Right Click Menu Added
- Option Menu Added
- Song Cover Added To DiscordRPC

(Design System Update)

## 0.1.0 (2022-12-20)

[On GitHub](https://github.com/AlirezaKJ/BetterSoundCloud/releases/tag/V.0.1.0)

- Added Discord Rich Presence
- Main And First Release
