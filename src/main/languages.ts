import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { app, shell } from 'electron'
import { currentLanguage, setLanguage } from '@shared/language'
import { languageCode, pickLanguage, readLanguageFile } from '@shared/language-file'
import type { LanguageFile, LanguageList } from '@shared/language-file'

/**
 * The language files, and which one the app speaks.
 *
 * Those in `resources/languages/` ship with the app. One in the user's own `languages` folder, in
 * the profile, adds a language or replaces a shipped one of the same name, so a translator can try
 * a file in the installed app without building anything (docs/TRANSLATING.md).
 *
 * The language is chosen once, as the app starts, and everything reads it from there: main, each
 * view as it opens, and each plugin. Changing it takes a restart.
 */

/** The stored value for "the computer's language". */
export const SYSTEM_LANGUAGE = 'system'

const builtInDir = (): string => join(import.meta.dirname, '../../resources/languages')
const userDir = (): string => join(app.getPath('userData'), 'languages')

/** Choose the language, from the `general.language` setting. Before anything is shown. */
export function startLanguage(setting: string): void {
  const files = readAll()
  const chosen =
    // A language whose file is gone falls back to the computer's, like no choice at all.
    files.find((file) => file.code === setting) ??
    files.find((file) => file.code === systemLanguage(files))
  if (chosen) setLanguage({ code: chosen.code, texts: chosen.texts })
}

/** Every language there is, for Settings. Reads the files again, so a new one appears. */
export function listLanguages(): LanguageList {
  const files = readAll()
  return {
    current: currentLanguage().code,
    system: systemLanguage(files),
    languages: files.map(({ texts: _texts, ...view }) => view)
  }
}

/** Open the user's languages folder, creating it if needed. Takes no path on purpose. */
export function openLanguagesFolder(): void {
  mkdirSync(userDir(), { recursive: true })
  void shell.openPath(userDir())
}

function systemLanguage(files: readonly LanguageFile[]): string {
  return pickLanguage(
    app.getPreferredSystemLanguages(),
    files.map((file) => file.code)
  )
}

/** English first, then the others by name. A file of the user's replaces a shipped one. */
function readAll(): LanguageFile[] {
  const byCode = new Map<string, LanguageFile>()
  for (const file of [...readFolder(builtInDir(), true), ...readFolder(userDir(), false)]) {
    byCode.set(file.code, file)
  }
  return [...byCode.values()].sort((a, b) => {
    if (a.code === 'en' || b.code === 'en') return a.code === 'en' ? -1 : 1
    return a.name.localeCompare(b.name)
  })
}

function readFolder(folder: string, builtIn: boolean): LanguageFile[] {
  let names: string[]
  try {
    names = readdirSync(folder)
  } catch {
    return [] // the user has no languages folder, the normal case
  }
  const files: LanguageFile[] = []
  for (const name of names) {
    const code = languageCode(name)
    if (!code) continue
    try {
      files.push(readLanguageFile(code, readFileSync(join(folder, name), 'utf8'), builtIn))
    } catch (error) {
      console.warn(`[language] could not read ${name}:`, error)
    }
  }
  return files
}
