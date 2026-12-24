import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { ENGLISH, currentLanguage } from '@shared/language'
import type { Language } from '@shared/language'
import { languageCode, pickLanguage } from '@shared/language-file'

/**
 * A plugin's own words: its name, description and settings in the panel, and what it looks up
 * with `bsc.t`. In the app's language first, then in English for what that does not have.
 *
 * A built-in plugin's are in the app's language files, under `plugins.<id>.`, so a language is one
 * file. A plugin from the user's folder brings its own, `languages/<code>.json`, with the same
 * keys without that beginning (docs/CUSTOM_PLUGINS.md, "Other languages").
 */
export type PluginWords = readonly [Language, Language]

export function builtInWords(id: string): PluginWords {
  return [under(`plugins.${id}.`, currentLanguage()), under(`plugins.${id}.`, ENGLISH)]
}

/** The texts whose key starts with `prefix`, without it. */
function under(prefix: string, { code, texts }: Language): Language {
  return {
    code,
    texts: Object.fromEntries(
      Object.entries(texts)
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, text]) => [key.slice(prefix.length), text])
    )
  }
}

/** `warn` gets what is wrong with a file, for the plugin's log. */
export function userPluginWords(
  pluginDir: string,
  warn: (message: string) => void
): PluginWords {
  const { code } = currentLanguage()
  const folder = join(pluginDir, 'languages')
  const files = new Map<string, string>()
  try {
    for (const name of readdirSync(folder)) {
      const fileCode = languageCode(name)
      if (fileCode) files.set(fileCode, join(folder, name))
    }
  } catch {
    // No languages folder: a plugin in one language, the usual case.
  }

  const read = (fileCode: string): Record<string, string> => {
    const file = files.get(fileCode)
    if (!file) return {}
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
      return Object.fromEntries(
        Object.entries(parsed).filter((entry): entry is [string, string] => {
          return typeof entry[1] === 'string'
        })
      )
    } catch (error) {
      warn(`could not read languages/${fileCode}.json: ${String(error)}`)
      return {}
    }
  }

  // The code stays the app's own, so `bsc.language` says what the user chose whatever files there
  // are.
  return [
    { code, texts: read(pickLanguage([code], [...files.keys()])) },
    { code: 'en', texts: read('en') }
  ]
}
