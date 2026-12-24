import english from '../../resources/languages/en.json'

/**
 * The app's own words, in the language the user chose.
 *
 * WHERE THEY ARE. One file per language, `resources/languages/<code>.json`, each a flat list of
 * `"key": "text"`. English (`en.json`) has every key there is. Another language translates as many
 * of them as it can, and what it leaves out shows in English. The translators' guide is
 * docs/TRANSLATING.md.
 *
 * SHOWING ONE.
 *   t('tray.quit')
 *   t('lyrics.byline', { artist })     fills in {artist}
 *   t('settingsPage.matches', { count })   picks `settingsPage.matches_one` or `…_other`
 * A key that is not in en.json does not compile.
 *
 * WHEN. The language is read once, as the app starts: by main (main/languages.ts), and by each of
 * our views before it draws (renderer/lib/start-view.ts). So `t` must run inside a function, never
 * while a module is loading, when the language is not known yet: `const TITLE = t('…')` at the
 * top of a file would stay English for good. ESLint refuses it.
 *
 * WHAT IT IS NOT. SoundCloud's page keeps the language SoundCloud gives it, and nothing here may
 * reach the browser's identity (shared/identity.ts): the languages SoundCloud sees are the
 * computer's, whatever this setting says.
 */

/** Every key in en.json. */
export type MessageKey = keyof typeof english

/**
 * The keys whose text depends on a number, without their ending: 'settingsPage.matches' for
 * 'settingsPage.matches_other'. The type reads the name before "_other" off each key, so that a
 * misspelled one does not compile either.
 */
type CountKeyOf<Key> = Key extends `${infer Name}_other` ? Name : never
export type CountKey = CountKeyOf<MessageKey>

/** What fills the {placeholders} of a text. `count` also picks its plural form. */
export type Values = Readonly<Record<string, string | number>>

/** One language's texts, as main reads them and hands them to our views and to plugins. */
export type Language = {
  /** A language code as browsers write it: "en", "ru", "pt-BR". */
  readonly code: string
  readonly texts: Readonly<Record<string, string>>
}

export const ENGLISH: Language = { code: 'en', texts: english }

/** English until told otherwise, which is also what the tests see. */
let current: Language = ENGLISH

/** Called once by main and once by each view, before anything is shown. */
export function setLanguage(language: Language): void {
  current = language
}

export function currentLanguage(): Language {
  return current
}

/** A text in the user's language, or in English where that language does not have it. */
export function t(key: MessageKey, values?: Values): string
export function t(key: CountKey, values: Values & { count: number }): string
export function t(key: string, values?: Values): string {
  return optionalText(key, values) ?? key
}

/**
 * The same for a key put together at run time, which may not exist: null when it does not. Use
 * `t` wherever the key is known, so TypeScript can check it.
 */
export function optionalText(key: string, values?: Values): string | null {
  return findText([current, ENGLISH], key, values)
}

/** A text from the first of these languages that has it, filled in; null when none does. */
export function findText(
  languages: readonly Language[],
  key: string,
  values?: Values
): string | null {
  for (const language of languages) {
    const text = textIn(language, key, values)
    if (text !== null) return text
  }
  return null
}

function textIn(language: Language, key: string, values: Values = {}): string | null {
  const { code, texts } = language
  const count = values['count']
  const text =
    typeof count === 'number'
      ? (texts[`${key}_${new Intl.PluralRules(code).select(count)}`] ?? texts[`${key}_other`])
      : texts[key]
  return typeof text === 'string' ? fillIn(text, values) : null
}

/** Put the values into a text's {placeholders}. One nobody gave a value for stays as it is. */
export function fillIn(text: string, values: Values): string {
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : placeholder
  )
}

/** A run of a text: plain words, or the words between `<link>` and `</link>`. */
export type SentencePart = { readonly words: string; readonly tagged: boolean }

/**
 * A text that holds an element, such as a link, in pieces: "Read <link>the guide</link>." is
 * three. renderer/lib/Sentence.svelte draws them; a text is never rendered as HTML.
 */
export function splitTags(text: string): SentencePart[] {
  const parts: SentencePart[] = []
  let end = 0
  for (const match of text.matchAll(/<(\w+)>(.*?)<\/\1>/g)) {
    if (match.index > end) parts.push({ words: text.slice(end, match.index), tagged: false })
    parts.push({ words: match[2] ?? '', tagged: true })
    end = match.index + match[0].length
  }
  if (end < text.length) parts.push({ words: text.slice(end), tagged: false })
  return parts
}

/** The scripts written from right to left. */
const RIGHT_TO_LEFT = ['Arab', 'Hebr', 'Thaa', 'Syrc', 'Nkoo', 'Adlm']

/** Which way a language reads. `maximize` fills in the script a code leaves out: fa is fa-Arab. */
export function directionOf(code: string): 'ltr' | 'rtl' {
  const script = new Intl.Locale(code).maximize().script ?? ''
  return RIGHT_TO_LEFT.includes(script) ? 'rtl' : 'ltr'
}
