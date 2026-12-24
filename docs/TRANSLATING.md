# Translating BetterSoundCloud

A language is one text file. You need no code and no build to write one, and you can try it in the
installed app as you go.

It covers BetterSoundCloud's own bar, panels, menus and built-in plugins. SoundCloud's page is not
part of it: that keeps whatever language SoundCloud gives it, because the app never changes what is
in SoundCloud's page.

## 1. Start the file

1. In BetterSoundCloud, open **Settings → General → Language** and press **Open languages folder**.
2. Put a copy of [`en.json`](../resources/languages/en.json) there.
3. Rename it to your language's code: `ru.json` for Russian, `fr.json` for French, `pt-BR.json` for
   Brazilian Portuguese. Add the country only when the language is written differently there.

## 2. Translate it

Open it in any text editor. Each line is a key and its text:

```json
"common.close": "Close",
```

Translate the text on the **right**, and leave the key on the left alone:

```json
"common.close": "Закрыть",
```

Begin with the first line, `"language.name"`: your language's own name for itself ("Русский", not
"Russian"). It is what the list in Settings shows.

The keys are grouped by where the text appears: `menu.` is the right-click menu, `lyrics.` the lyrics
pane, `settings.` the settings with their explanations, `plugins.lastfm.` the Last.fm plugin.

You don't have to finish it. A line you delete, leave empty or leave in English shows in English.

### Words in {braces}

They are filled in by the app. Keep them exactly as they are, and put them where your sentence needs
them:

```json
"lyrics.none.rest": "LRCLIB has nothing for “{track}” by {artist}."
```

### Words between `<link>` and `</link>`

They become a link. Translate the words inside, and keep the two marks around them.

### Lines ending in `_one` and `_other`

They say the same thing for different numbers: "1 match", "5 matches". English has two forms; yours
may have more or fewer. Write a line for each form your language has, with these endings:

| Language                                  | Endings                                            |
| ----------------------------------------- | -------------------------------------------------- |
| German, Dutch, Swedish, Turkish, Persian  | `_one`, `_other`                                   |
| Spanish, French, Italian, Portuguese      | `_one`, `_many`, `_other`                          |
| Russian, Ukrainian, Polish, Czech, Slovak | `_one`, `_few`, `_many`, `_other`                  |
| Arabic                                    | `_zero`, `_one`, `_two`, `_few`, `_many`, `_other` |
| Japanese, Chinese, Korean                 | `_other` only                                      |

In Spanish, French, Italian and Portuguese, `_many` is for millions and can say the same as
`_other`. A form you leave out shows the `_other` one.

In Russian, for example:

```json
"settingsPage.matches_one": "{count} результат",
"settingsPage.matches_few": "{count} результата",
"settingsPage.matches_many": "{count} результатов",
"settingsPage.matches_other": "{count} результата"
```

Not sure which forms yours has?
[Unicode's table](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html)
lists every language, under "cardinal".

### What to leave as it is

- Names: BetterSoundCloud, SoundCloud, Discord, Last.fm, LRCLIB, MilkDrop, Widevine, GitHub, and the
  themes' names.
- Keys on a keyboard, such as Ctrl, Esc and F6.
- `discord.card.listen` and `discord.card.getApp` can be at most 32 characters. Discord takes no
  more.

### How it should sound

Plain and short, as you would say it to a friend. Use the words SoundCloud itself uses in your
language for a track, a playlist, a like or a repost.

If your language is written from right to left, there is nothing to set: the panels turn round by
themselves.

## 3. Try it

Go back to **Settings → General → Language**, choose your language ("Русский (yours)") and press
**Restart now**. After more edits, press **Restart to read it again**.

The line under the setting says how many texts are done, and what is wrong with the file, if
anything: a comma missing on line 12, a `{track}` that got lost. A text with a mistake shows in
English until it is fixed.

If the app says that a key "is not a key in en.json", the `en.json` you copied is newer than your
app. Those lines are for the next version, and can stay.

## 4. Send it

Add your file to `resources/languages/` in a pull request. On GitHub's website: open
[that folder](../resources/languages), choose **Add file → Upload files**, drop yours in, and
propose the change. GitHub makes the fork for you. Nothing else has to change: the app finds the
file by its name.

If you know your way around the project, `npm test` checks the file as the app does.

## Keeping one up to date

New features bring new texts, which show in English until they are translated. To see what a
language is missing, with Node.js installed and a copy of the project:

```
npm run languages        every language
npm run languages ru     only Russian
```

## For developers: adding or changing a text

Never write a text in a component or a module. Add it to `resources/languages/en.json`, beside the
ones it belongs with, and show it with `t`:

```ts
import { t } from '@shared/language'

t('lyrics.close')
t('lyrics.none.rest', { track, artist })
t('settingsPage.matches', { count }) // …_one and …_other in en.json
```

- **A misspelled key does not compile**, and `npm test` finds a text written in a component, one that
  nothing shows any more, and a mistake in any language file.
- **Whole sentences.** Never put one together from pieces (`'Turn ' + (on ? 'on' : 'off')`): word
  order and endings differ. Write a text for each.
- **Inside a function, not at the top of a module**: the language is not known while modules load.
  ESLint says so.
- **A link inside a sentence** is `<link>…</link>` in the text, drawn by `lib/Sentence.svelte`.
- **When the English changes its meaning, give it a new key**, so that old translations of it stop
  showing. Leave the key when you only polish the wording.
- **Leave the other languages' files alone.** What they miss shows in English, and
  `npm run languages` lists it for their translators.
- **Left and right:** in our own panels use `margin-inline-start`, `inset-inline-end` and
  `text-align: start`, never `margin-left`, `right` or `left`.
- **Logs stay in English**, and so do a language file's and a plugin.json's own errors, which are for
  whoever is writing one.
