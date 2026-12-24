import { readFileSync, readdirSync } from 'node:fs'
import { basename, join, relative } from 'node:path'
import { parse } from 'svelte/compiler'
import { describe, expect, it } from 'vitest'
import { ENGLISH } from '@shared/language'
import { languageCode, readLanguageFile } from '@shared/language-file'
import { readManifest } from '@shared/plugins'
import { parseThemeMetadata } from '@shared/themes'

/*
 * The language files and the code agree: every text on screen comes from en.json, every text in it
 * is on screen, and every shipped translation can be used. A text that is merely missing from a
 * translation is not a failure: it shows in English until someone translates it.
 */

const ROOT = join(import.meta.dirname, '../..')
const LANGUAGES = join(ROOT, 'resources/languages')
const PLUGINS = join(ROOT, 'resources/plugins')
const THEMES = join(ROOT, 'resources/themes')
const read = (path: string): string => readFileSync(path, 'utf8')
const texts = ENGLISH.texts
const keys = Object.keys(texts)

const files = (folder: string, ending: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith(ending) && !name.endsWith('.test.ts'))
    .map((name) => join(folder, name))

const COMPONENTS = files(join(ROOT, 'src/renderer'), '.svelte')
const SOURCE = [...COMPONENTS, ...files(join(ROOT, 'src'), '.ts')].map(read).join('\n')
const plugins = readdirSync(PLUGINS, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)

describe('every shipped language', () => {
  it.each(readdirSync(LANGUAGES))('%s has no mistakes and says its own name', (name) => {
    const code = languageCode(name)
    // The name of the file is the language's code, spelled as Windows and browsers spell it.
    expect(`${code}.json`).toBe(name)
    expect(Intl.PluralRules.supportedLocalesOf([code ?? ''])).toHaveLength(1)

    const file = readLanguageFile(code ?? '', read(join(LANGUAGES, name)), true)
    expect(file.mistakes).toEqual([])
    expect(file.texts['language.name']).toBeTruthy()
    // Discord refuses a button of more than 32 characters; ours would be cut short.
    for (const key of ['discord.card.listen', 'discord.card.getApp']) {
      expect((file.texts[key] ?? '').length, key).toBeLessThanOrEqual(32)
    }
  })
})

describe('en.json', () => {
  it('has both English forms of every counted text', () => {
    for (const key of keys) {
      const other = key.replace(/_(one|other)$/, (_, form) =>
        form === 'one' ? '_other' : '_one'
      )
      expect(keys, key).toContain(other)
    }
  })

  it('has no text nothing shows, so nobody translates one for nothing', () => {
    const unused = keys.filter((key) => {
      const name = key.replace(/_(one|other)$/, '')
      // Looked up by a key put together at run time: a setting's words (shared/setting-words.ts), a
      // theme's description, and a plugin's own, which the tests below hold to its files.
      if (/^(settings|themes|plugins)\./.test(name) || name === 'language.name') return false
      return !SOURCE.includes(`'${name}'`)
    })
    expect(unused).toEqual([])
  })

  it('says of the built-in themes what their files say', () => {
    const described = Object.fromEntries(
      files(THEMES, '.css').map((path) => {
        const id = basename(path, '.css')
        return [`themes.${id}.description`, parseThemeMetadata(read(path), id).description]
      })
    )
    expect(described).toEqual(
      Object.fromEntries(Object.entries(texts).filter(([key]) => key.startsWith('themes.')))
    )
  })
})

describe.each(plugins)('the built-in plugin %s', (id) => {
  const prefix = `plugins.${id}.`
  const own = Object.fromEntries(
    Object.entries(texts)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, text]) => [key.slice(prefix.length), text])
  )
  const script = read(join(PLUGINS, id, 'index.js'))
  const looked = [...script.matchAll(/\bt\(\s*'([^']+)'/g)].map((match) => match[1] ?? '')

  it('says in en.json what its plugin.json says', () => {
    const result = readManifest(JSON.parse(read(join(PLUGINS, id, 'plugin.json'))), id)
    if (!result.ok) throw new Error(result.problem)
    const { name, description, settings } = result.manifest
    const said: Record<string, string> = { name, description }
    for (const setting of settings) {
      const key = `settings.${setting.key}`
      said[`${key}.label`] = setting.label
      if (setting.help) said[`${key}.help`] = setting.help
      if (setting.kind === 'choice') {
        for (const { value, label } of setting.options) said[`${key}.options.${value}`] = label
      }
      if (setting.kind === 'equaliser') {
        for (const preset of setting.presets)
          said[`${key}.presets.${preset.name}`] = preset.name
      }
    }
    const fromManifest = Object.entries(own).filter(([key]) =>
      /^(name$|description$|settings\.)/.test(key)
    )
    expect(Object.fromEntries(fromManifest)).toEqual(said)
  })

  it('looks up only texts en.json has, and every one it has', () => {
    const has = Object.keys(own)
      .filter((key) => !/^(name$|description$|settings\.)/.test(key))
      .map((key) => key.replace(/_(one|other)$/, ''))
    expect([...new Set(looked)].sort()).toEqual([...new Set(has)].sort())
  })
})

/*
 * ── Nothing on screen is written in the code ──────────────────────────────────────────────
 */

/** Words that are the same in every language: names, units, and what a key says on it. */
const NOT_WORDS = ['BetterSoundCloud', 'GitHub', 'px', 'Enter', 'soundcloud.com/…']
/** Attributes someone reads or hears. */
const SPOKEN = ['title', 'aria-label', 'aria-valuetext', 'placeholder', 'alt', 'label']

type Node = { type: string; [field: string]: unknown }
const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && 'type' in value

/** The words an expression can put on screen as they are: 'Yes' in `on ? 'Yes' : t('no')`. */
function wordsIn(expression: unknown): string[] {
  if (!isNode(expression)) return []
  switch (expression.type) {
    case 'Literal':
      return typeof expression['value'] === 'string' ? [expression['value']] : []
    case 'TemplateLiteral':
      return (expression['quasis'] as { value: { cooked: string } }[]).map(
        (q) => q.value.cooked
      )
    case 'ConditionalExpression':
      return [...wordsIn(expression['consequent']), ...wordsIn(expression['alternate'])]
    case 'LogicalExpression':
      return [...wordsIn(expression['left']), ...wordsIn(expression['right'])]
    default:
      return []
  }
}

/** Every text in a template written there rather than looked up. */
function writtenIn(node: unknown, found: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const one of node) writtenIn(one, found)
    return found
  }
  if (!isNode(node)) return found
  if (node.type === 'Attribute') {
    if (!SPOKEN.includes(String(node['name']))) return found
    const value = Array.isArray(node['value']) ? node['value'] : [node['value']]
    return writtenIn(value, found)
  }
  if (node.type === 'Text') found.push(String(node['data']))
  else if (node.type === 'ExpressionTag') found.push(...wordsIn(node['expression']))
  // In English for whoever is writing a language file (LanguageStatus.svelte).
  if ((node['attributes'] as Node[] | undefined)?.some((one) => one['name'] === 'lang')) {
    return found
  }
  for (const field of [
    'attributes',
    'fragment',
    'nodes',
    'body',
    'consequent',
    'alternate',
    'fallback'
  ]) {
    writtenIn(node[field], found)
  }
  return found
}

describe('no component writes its own words', () => {
  it.each(COMPONENTS.map((path) => relative(ROOT, path)))('%s', (path) => {
    const { fragment } = parse(read(join(ROOT, path)), { modern: true })
    const words = writtenIn(fragment)
      .map((text) => text.trim())
      .filter((text) => /\p{L}{2}/u.test(text) && !NOT_WORDS.includes(text))
    expect(words, 'put these in resources/languages/en.json and use t()').toEqual([])
  })
})
