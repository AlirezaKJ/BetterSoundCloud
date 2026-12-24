import { ENGLISH } from './language'

/**
 * Language files: what one may hold, what is still missing from it, and which one to use. Pure, so
 * the rules are tested; main/languages.ts reads the files.
 */

/** One language as Settings lists it. */
export type LanguageView = {
  /** "ru", "pt-BR": the file's name without `.json`. */
  code: string
  /** Its own name for itself, "Русский". */
  name: string
  /** Shipped with the app, rather than a file of the user's. */
  builtIn: boolean
  /** Texts that say something other than the English. */
  translated: number
  /** Texts it does not have, which show in English. */
  missing: number
  /** Texts there are to translate, counting each plural form this language has. */
  total: number
  /**
   * What is wrong with the file, for whoever is writing it: a key that does not exist, a
   * placeholder that is not in the English text. In English, like a plugin.json's problems.
   */
  mistakes: string[]
}

/** What Settings → General → Language shows. */
export type LanguageList = {
  /** The language in use since the app started. */
  current: string
  /** The one "System" picks: the first of the computer's languages there is a file for. */
  system: string
  languages: LanguageView[]
}

export type LanguageFile = LanguageView & {
  /** The texts that can be used: known keys, with the English text's placeholders. */
  texts: Record<string, string>
}

/** The plural endings i18next and every translation tool use; Intl.PluralRules names them. */
const PLURAL_ENDING = /_(zero|one|two|few|many|other)$/

/** "pt-br.json" -> "pt-BR", or null for a name that is no language code. */
export function languageCode(fileName: string): string | null {
  if (!fileName.endsWith('.json')) return null
  try {
    return Intl.getCanonicalLocales(fileName.slice(0, -'.json'.length))[0] ?? null
  } catch {
    return null
  }
}

/** Every key a complete translation has. A counted text needs each of the language's forms. */
export function keysToTranslate(code: string): string[] {
  const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories
  return Object.keys(ENGLISH.texts).flatMap((key) => {
    if (!PLURAL_ENDING.test(key)) return [key]
    // English's own two forms stand for all of this language's.
    if (!key.endsWith('_other')) return []
    return forms.map((form) => key.replace(PLURAL_ENDING, `_${form}`))
  })
}

/** Read a language file's text. Never throws: what is wrong with it goes into `mistakes`. */
export function readLanguageFile(
  code: string,
  content: string,
  builtIn: boolean
): LanguageFile {
  const mistakes: string[] = []
  const texts: Record<string, string> = {}

  for (const [key, text] of Object.entries(parse(content, mistakes))) {
    const original = englishFor(key)
    if (original === undefined) {
      mistakes.push(`"${key}" is not a key in en.json.`)
    } else if (typeof text !== 'string') {
      mistakes.push(`"${key}" must be a text in quotes.`)
    } else if (text.trim() === '') {
      // Left empty for later. It shows in English until then.
    } else if (!samePlaceholders(key, original, text)) {
      mistakes.push(`"${key}" must have ${placeholders(original).join(' and ') || 'no {…}'}.`)
    } else {
      texts[key] = text
    }
  }

  const wanted = keysToTranslate(code)
  return {
    code,
    name: texts['language.name'] ?? code,
    builtIn,
    translated: wanted.filter((key) => texts[key] && texts[key] !== englishFor(key)).length,
    missing: wanted.filter((key) => !texts[key]).length,
    total: wanted.length,
    mistakes,
    texts
  }
}

function parse(content: string, mistakes: string[]): Record<string, unknown> {
  try {
    // Notepad may start a file with an invisible byte-order mark, which JSON does not allow.
    const parsed: unknown = JSON.parse(content.replace(/^\uFEFF/, ''))
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    mistakes.push('The file must be one { … } of "key": "text" lines, like en.json.')
  } catch (error) {
    // The parser says where: "Expected ',' or '}' … (line 12 column 3)".
    mistakes.push(`The file is not valid JSON. ${(error as Error).message}`)
  }
  return {}
}

/** The English text a key translates: its own, or `_other` for a form English does not have. */
function englishFor(key: string): string | undefined {
  if (Object.hasOwn(ENGLISH.texts, key)) return ENGLISH.texts[key]
  const other = key.replace(PLURAL_ENDING, '_other')
  return other !== key && Object.hasOwn(ENGLISH.texts, other) ? ENGLISH.texts[other] : undefined
}

/** The {placeholders} and <tags> in a text, each once, in alphabetical order. */
export function placeholders(text: string): string[] {
  return [...new Set(text.match(/\{\w+\}|<\/?\w+>/g) ?? [])].sort()
}

/**
 * Whether a translation can be filled in as the English is. A plural form may leave {count} out:
 * "one match" says it in words.
 */
function samePlaceholders(key: string, original: string, text: string): boolean {
  const counted = PLURAL_ENDING.test(key)
  const names = (from: string): string =>
    placeholders(from)
      .filter((name) => !(counted && name === '{count}'))
      .join(' ')
  return names(original) === names(text)
}

/**
 * The first of the computer's languages, in the user's order, that we have; English if none.
 * "pt-PT" takes a "pt-BR" file over English, but Chinese in one script never takes the other.
 */
export function pickLanguage(wanted: readonly string[], have: readonly string[]): string {
  for (const code of wanted) {
    const exact = have.find((other) => other === code)
    const close = exact ?? have.find((other) => writtenAs(other) === writtenAs(code))
    if (close) return close
  }
  return 'en'
}

/** The language and script of a code: "zh-TW" is zh-Hant, "zh-CN" zh-Hans, "pt-PT" pt-Latn. */
function writtenAs(code: string): string {
  try {
    const { language, script } = new Intl.Locale(code).maximize()
    return `${language}-${script ?? ''}`
  } catch {
    return code
  }
}
