/*
 * `npm run languages`: how far each language is, and which texts it still needs.
 *
 * For whoever keeps a translation up to date: texts get added to en.json as the app grows, and
 * show in English until a language has them. `npm run languages ru` lists only that one. What is
 * wrong in a file, rather than missing, is `npm test`'s job (src/main/language-texts.test.ts).
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const FOLDER = join(import.meta.dirname, '../resources/languages')
const read = (name) => JSON.parse(readFileSync(join(FOLDER, name), 'utf8'))
const english = read('en.json')
const only = process.argv[2]

/** The same list as `keysToTranslate` in src/shared/language-file.ts. */
function wanted(code) {
  const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories
  return Object.keys(english).flatMap((key) => {
    if (!/_(one|other)$/.test(key)) return [key]
    if (!key.endsWith('_other')) return []
    return forms.map((form) => key.replace(/other$/, form))
  })
}

const files = readdirSync(FOLDER).filter((name) => name !== 'en.json')
if (files.length === 0) {
  console.log(`Only English so far: ${Object.keys(english).length} texts.`)
  console.log('docs/TRANSLATING.md says how to add a language.')
}

for (const name of files) {
  const code = name.replace('.json', '')
  if (only && only !== code) continue
  const texts = read(name)
  const keys = wanted(code)
  const missing = keys.filter((key) => !texts[key])
  console.log(`${code}: ${keys.length - missing.length} of ${keys.length} texts`)
  for (const key of missing) {
    console.log(
      `  "${key}": ${JSON.stringify(english[key] ?? english[key.replace(/_\w+$/, '_other')])}`
    )
  }
}
