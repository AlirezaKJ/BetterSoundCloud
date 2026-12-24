# Writing a plugin

## Read this first: what a plugin can do to you

**Installing a plugin means trusting its author with your computer.**

A plugin runs in a process of its own, inside a context with no `require`, no `process` and no
file system — only the `bsc` API described below. Every call through that API is checked
against the permissions you approved when you turned the plugin on. That is real, and it holds
for any plugin that uses the API as written.

It is not a security boundary. Node's `vm`, which provides the context, is documented by Node
itself as not being one, and the process around it is an ordinary program: code written on
purpose to escape can reach it, and from there anything a program on your computer can do. (The
one lock that could have helped — Node's `--permission` flag — has no effect in an Electron
utility process; measured.) The separate process protects the _app_ — a plugin that crashes or
loops forever cannot freeze BetterSoundCloud — not _you_ from a plugin's author.

So: the permission list tells you what an honest plugin will do, and holds it to that. Only add
plugins from people you trust, and read the code of anything you are unsure about. It is plain
JavaScript in a folder.

---

## 1. Where plugins live

| Where                       | What                                                   |
| --------------------------- | ------------------------------------------------------ |
| `resources/plugins/<id>/`   | Shipped with the app. Last.fm is one.                  |
| `<userData>/plugins/<id>/`  | Yours. **Open plugins folder** in Settings → Plugins.  |
| `resources/plugins/lastfm/` | The reference plugin. Read it before writing your own. |

`<userData>` is `%APPDATA%\BetterSoundCloud` on Windows, `~/Library/Application Support/BetterSoundCloud`
on macOS, `~/.config/BetterSoundCloud` on Linux.

A plugin is a folder holding a `plugin.json` and a script. The folder's name must be the
plugin's `id`. A plugin of yours cannot use a built-in plugin's id.

Settings → Plugins looks at the folder each time it opens, so a new plugin appears without a
restart. Turning a plugin off and on again reloads its script.

---

## 2. `plugin.json`

```json
{
  "id": "now-playing-log",
  "name": "Now playing log",
  "version": "1.0.0",
  "author": "You",
  "description": "Logs every track you play.",
  "homepage": "https://example.com",
  "main": "index.js",
  "permissions": ["nowPlaying"],
  "settings": [
    { "key": "verbose", "kind": "boolean", "default": false, "label": "Log the clock too" }
  ]
}
```

| Field         | Required | Rules                                                                    |
| ------------- | -------- | ------------------------------------------------------------------------ |
| `id`          | yes      | Lowercase letters, digits and dashes, up to 40. Equal to the folder name |
| `name`        | yes      | Up to 60 characters                                                      |
| `version`     | yes      | Any short string                                                         |
| `author`      | no       | Up to 60 characters                                                      |
| `description` | no       | Up to 300 characters                                                     |
| `homepage`    | no       | An `https` link                                                          |
| `main`        | no       | A `.js` file inside the folder. Defaults to `index.js`                   |
| `permissions` | no       | See below. An unknown permission makes the whole file invalid            |
| `settings`    | no       | Up to 20. Shown under the plugin in Settings while it is on              |

A plugin with an invalid `plugin.json` is still listed, with the reason, so you can see what to
fix.

### Settings

| `kind`      | Control                       | Notes                                                                                                                                                                                                                                                |
| ----------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `boolean`   | checkbox                      | `default` is `true` or `false`                                                                                                                                                                                                                       |
| `string`    | text box                      | `default` is a string, up to 500 characters                                                                                                                                                                                                          |
| `secret`    | password                      | Stored encrypted by the operating system, never shown again. Read with `bsc.settings.secret(key)`                                                                                                                                                    |
| `equaliser` | a curve with a point per band | `bands` (2 to 10 frequencies in Hz, rising), `range` (dB up or down, 3–24, default 12), `presets` (`[{ "name", "gains" }]`, one gain per band), `default` (`"0,0,0"`). The value is text, one gain per band in half-decibel steps: `"6,4,0,0,1.5,3"` |
| `choice`    | a dropdown                    | `options` (2 to 12 `{ "value", "label" }`, each value lowercase letters, digits or dashes), `default` (one of the values, else the first). The value is the chosen option's `value`                                                                  |
| `pitch`     | a ruler of semitones          | `range` (whole semitones up or down, 1–12, default 12), `default` (`"0"`). The value is text, whole semitones: `"2"`, `"-3"`                                                                                                                         |

Each takes a `key` (letters and digits), a `label` and an optional `help`.

An `equaliser` setting draws the real response of `bsc.audio.graphicEqualiser(bands, gains)`, so a
plugin that hands those filters to `bsc.audio.set` sounds exactly as the curve looks. The bundled
Equaliser (`resources/plugins/equaliser/`) is the example. A `pitch` setting is what the bundled
Pitch plugin (`resources/plugins/pitch/`) hands to `bsc.audio.setPitch`.

---

## 3. Permissions

| Permission       | Shown as                                 | Lets the plugin                                   |
| ---------------- | ---------------------------------------- | ------------------------------------------------- |
| `nowPlaying`     | See what you’re playing                  | `bsc.nowPlaying.get()` and `.onChange()`          |
| `network:<host>` | Connect to `<host>`                      | `bsc.fetch` to `https://<host>/…`, that host only |
| `browser:<host>` | Open `<host>` in your browser            | `bsc.openInBrowser` for `https://<host>/…`        |
| `secrets`        | Keep secrets on this computer, encrypted | `bsc.secrets`                                     |
| `audio`          | Change how SoundCloud sounds             | `bsc.audio`                                       |
| `downloads`      | Save files to your Downloads folder      | `bsc.downloads`, from hosts listed as `network:`  |
| `page`           | Run code inside SoundCloud’s page        | **Nothing yet** — see below                       |

Hosts are exact: `network:api.example.com` does not cover `www.example.com`. No wildcards.

**`downloads` saves, it does not reach further.** Main fetches the addresses you give
`bsc.downloads.save` into the Downloads folder, or the folder the user picked for your plugin
(`bsc.downloads.chooseFolder`), and every address must be on a host your plugin lists as
`network:<host>`. Main sends no cookies with them, so an address that needs the user's
SoundCloud sign-in will not work. The file is audio only (`mp3` or `m4a`), its name is made safe
for every system, a file already there is never overwritten, and nothing is left behind when a
part fails. The bundled Downloader (`resources/plugins/downloader/`) is the example.

**Ask SoundCloud as little as you can.** Requests from a plugin's `bsc.fetch` carry no cookies
and are not shaped like those SoundCloud's own page makes, and they come from the user's own IP.
SoundCloud's bot check can count them against the user's sign-in. Make no request until the user
asks for one, keep what you can (`bsc.storage`), and stop once you are refused, as the
Downloader does.

**When a plugin of yours is turned on**, Settings lists its permissions and asks first. Built-in
plugins list theirs on their row without asking (all but `audio`, which their descriptions
already cover).

**When a new version asks for more**, it is not started until you approve again. An update
cannot quietly widen what a plugin may do.

**`audio` changes the sound, never the page.** A plugin describes filters, or a key shift; the
app's audio engine captures SoundCloud's own output from a hidden view of its own, shifts its pitch
by every plugin's shift added together, applies every plugin's filters in turn, and plays the
result. It turns everything down by the largest boost first, so no plugin can make SoundCloud
distort or play louder than it does. Nothing runs while no plugin asks for a change, and when your
plugin stops — turned off, crashed, updated — its filters and shift go with it. Speed cannot be
changed: SoundCloud's player is out of reach from outside its page.
If the engine cannot work, it steps aside and SoundCloud plays as normal; your plugin hears why
through `bsc.audio.onStatus`. Safe mode never starts it.

`bsc.audio.visualize` is the other half of `audio`: the app draws what is heard, in the look you
name for each place, while that place is on screen: `showcase`, the full-screen view, and
`strip`, standing on SoundCloud's player while a track is loaded (it steps aside when the pointer
comes near); and `view`, a view of its own over SoundCloud's page, which the user opens from the
player bar while your plugin offers it. The showcase and the view can also take `milkdrop`,
MilkDrop's presets, with `presets` saying when they change by themselves (`timed`, `track` or
`still`); without hardware acceleration Bars are drawn instead and `visualize` answers
`milkdrop: false`, so your status line can say so. Your plugin never sees the sound and draws
nothing itself. The bundled Visualizer (`resources/plugins/visualizer/`) is the example, with a
`choice` setting for each place.

**`page` is not available.** Code inside SoundCloud's page is on hold until the project has a
clean baseline for its sign-in experiments (see `docs/TODO.md`, Milestone 1). A plugin asking for
it is listed as one that cannot be turned on, with that reason. When it arrives it will follow
the rules every in-page code in this project follows: read-only, event-driven, no timers on the
page, no writes into SoundCloud's DOM, no synthetic clicks.

---

## 4. The script

```js
// @ts-check
module.exports = {
  /** @param {import('…/src/shared/plugin-api').PluginApi} bsc */
  async activate(bsc) {
    bsc.status.set({ lead: 'Listening' })
    bsc.nowPlaying.onChange((track) => {
      if (track) bsc.log(`${track.artist} — ${track.title}`)
    })
  },

  // Optional. Runs when the plugin is turned off or the app quits.
  async deactivate() {}
}
```

- **`activate` gets the API and has 10 seconds to finish.** If it throws, the plugin's row shows
  "Couldn’t start" with your error message.
- **`deactivate` is optional and also has 10 seconds.** Afterwards every timer and listener the
  plugin left behind is cleared, whether you remembered to or not.
- **The script runs in strict mode.** Assigning to an undeclared name throws.
- **Top-level code has 5 seconds.** An endless loop there ends the plugin instead of hanging it.

### What exists in the script's scope

Exactly what `resources/plugins/sandbox.d.ts` declares, and a test keeps that file honest:

`module`, `exports`, `console` (goes to the app's log), `setTimeout`, `clearTimeout`,
`setInterval` (at least one second apart), `clearInterval`, `URL`, `URLSearchParams` — and
JavaScript's own built-ins. Nothing else: no `require`, `process`, `Buffer`, `fetch` or DOM.

---

## 5. The `bsc` API

The full, typed contract is `src/shared/plugin-api.ts`.

| Call                                        | Needs            | What it does                                                                                                                                                                                                                                                       |
| ------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bsc.plugin`                                |                  | `{ id, version }`                                                                                                                                                                                                                                                  |
| `bsc.language`                              |                  | The language BetterSoundCloud speaks: `"en"`, `"ru"`, `"pt-BR"`                                                                                                                                                                                                    |
| `bsc.t(key, values)`                        |                  | One of your plugin's own texts in that language (see "Other languages")                                                                                                                                                                                            |
| `bsc.log(…)`, `bsc.warn(…)`                 |                  | The app's log, tagged `[plugin:<id>]`. Warnings are kept in every build                                                                                                                                                                                            |
| `bsc.nowPlaying.get()`                      | `nowPlaying`     | The current track, or `null`                                                                                                                                                                                                                                       |
| `bsc.nowPlaying.onChange(fn)`               | `nowPlaying`     | Every change — including the clock, once a second while playing                                                                                                                                                                                                    |
| `bsc.settings.get()`                        |                  | Your non-secret settings' current values                                                                                                                                                                                                                           |
| `bsc.settings.onChange(fn)`                 |                  | When the user changes one                                                                                                                                                                                                                                          |
| `bsc.settings.secret(key)`                  |                  | A `secret` setting's value, or `''`                                                                                                                                                                                                                                |
| `bsc.status.set({ lead, detail, problem })` |                  | The line under your plugin in Settings. `null` clears it                                                                                                                                                                                                           |
| `bsc.actions.set([{ id, label }])`          |                  | Up to four buttons under that line                                                                                                                                                                                                                                 |
| `bsc.actions.onPress(fn)`                   |                  | Called with the button's `id`                                                                                                                                                                                                                                      |
| `bsc.storage.get(key)` / `.set(key, value)` |                  | JSON values kept between runs. Up to 200 keys, 100 KB each                                                                                                                                                                                                         |
| `bsc.secrets.get/set/delete(key)`           | `secrets`        | Strings encrypted by the OS. Rejects where there is no real encryption                                                                                                                                                                                             |
| `bsc.fetch(url, { method, headers, body })` | `network:<host>` | An https request through the app's network stack (proxies apply). Resolves to `{ status, ok, text(), json() }`                                                                                                                                                     |
| `bsc.openInBrowser(url)`                    | `browser:<host>` | Opens an https page in the user's browser                                                                                                                                                                                                                          |
| `bsc.hash.md5(text)`, `.sha256(text)`       |                  | Hex digests, for APIs that sign requests                                                                                                                                                                                                                           |
| `bsc.audio.set(filters)`                    | `audio`          | Replace your filters: up to 16 of `{ type: 'lowshelf' \| 'peaking' \| 'highshelf', frequency, gain, q }` (Hz, dB). Empty or flat asks for nothing                                                                                                                  |
| `bsc.audio.setPitch(semitones)`             | `audio`          | Move everything up or down by this many semitones at the same speed: −12 to 12, fractions allowed. 0 asks for nothing. Adds about 0.08 s of delay while shifted                                                                                                    |
| `bsc.audio.clear()`                         | `audio`          | Remove your filters and shift                                                                                                                                                                                                                                      |
| `bsc.audio.visualize(config)`               | `audio`          | Have the app draw what is heard: `{ showcase: 'bars' \| 'ring' \| 'wave' \| 'off', strip: 'bars' \| 'wave' \| 'off', view: 'bars' \| 'wave' \| 'off' }`, or `null`. A place left out shows nothing. Resolves to `{ reducedMotion }`; `true` means nothing is drawn |
| `bsc.audio.onStatus(fn)`                    | `audio`          | The engine's `{ state: 'off' \| 'starting' \| 'running' \| 'stopped', message }`, now and on every change. `message` says why it stopped, for your status line                                                                                                     |
| `bsc.audio.graphicEqualiser(bands, gains)`  | `audio`          | Filters for a graphic equaliser, tuned so the sound passes through each band's gain. Pure                                                                                                                                                                          |
| `bsc.downloads.save(request)`               | `downloads`      | `{ name, extension, urls }`: fetch `urls` in order into one file in the Downloads folder, `extension` `mp3` or `m4a`. Resolves to `{ file }`, the name it was saved under, once it is all written; rejects, leaving nothing, if a part fails                       |
| `bsc.downloads.folder()`                    | `downloads`      | Where `save` writes: the folder the user chose for your plugin, else Downloads                                                                                                                                                                                     |
| `bsc.downloads.chooseFolder()`              | `downloads`      | Let the user pick another folder in the system's picker. Resolves with it, or `null` when they cancel. Your plugin cannot name one itself                                                                                                                          |
| `bsc.downloads.onRequest(fn)`               | `downloads`      | Offer a Download button in SoundCloud's player bar while `fn` listens. A press calls `fn`; the button is busy until its promise settles, and a rejection's message is shown in a notification. `save` already announces a saved file                               |
| `bsc.downloads.show(file)`                  | `downloads`      | Show a file your plugin saved during this run in the system's file manager                                                                                                                                                                                         |

A track (`NowPlaying`) is `{ title, artist, url, artwork, elapsed, duration, playing, liked }`:
`artist` is the uploader, `url` the track page, `artwork` a 500×500 image, `elapsed` and
`duration` whole seconds. It updates about once a second while playing; a seek is a jump in
`elapsed`.

### The status line

Say what your plugin is doing, the way the app does: the state in two or three words as `lead`
("Connected as akj"), the rest as `detail`, and anything wrong as `problem` on its own line.
A user should never have to guess whether a plugin is working.

### Other languages

A plugin can speak the language the app does. Put its texts in `languages/en.json` in the plugin's
folder, and each translation beside it, named by its code (`languages/ru.json`):

```json
{
  "description": "Logs every track you play.",
  "settings.verbose.label": "Log the clock too",
  "status.on": "Logging",
  "status.logged_one": "{count} track so far.",
  "status.logged_other": "{count} tracks so far."
}
```

```js
bsc.status.set({ lead: bsc.t('status.on'), detail: bsc.t('status.logged', { count }) })
```

- **`bsc.t`** looks in the app's language, then in `en.json`, and answers the key itself if neither
  has it. `{braces}` are filled from `values`, and `count` picks the plural form.
- **What `plugin.json` says is translated by key:** `name`, `description`,
  `settings.<key>.label`, `settings.<key>.help`, `settings.<key>.options.<value>` and
  `settings.<key>.presets.<name>`. Without one, the text in `plugin.json` shows.
- The rules for the files (plural endings, placeholders) are in [TRANSLATING.md](TRANSLATING.md).
  A plugin that ignores all of this keeps working as it is.

The built-in plugins look their texts up the same way, but theirs are in the app's own
`resources/languages/*.json`, under `plugins.<id>.`, so that translating the app is one file.

---

## 6. Testing a plugin

- **Type-check it.** Start the script with `// @ts-check` and type `bsc` with a JSDoc import of
  `src/shared/plugin-api.ts`, as `resources/plugins/lastfm/index.js` does. The bundled plugins
  are checked by `npm run check` through `tsconfig.plugins.json`.
- **Run it in the real sandbox from a test.** `runPlugin` in `src/main/plugin-sandbox.ts` takes
  your script's text and a fake bridge, with no Electron involved. `src/main/lastfm-plugin.test.ts`
  runs the Last.fm plugin against a fake Last.fm that way, `src/main/equaliser-plugin.test.ts`
  checks the Equaliser asks for exactly the filters its curve shows, and
  `src/main/pitch-plugin.test.ts` that Pitch asks for the shift its ruler shows.
- **Watch it run.** In `npm run dev`, its `bsc.log` lines appear in the terminal as
  `[plugin:<id>]`.
