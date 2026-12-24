import { describe, expect, it } from 'vitest'
import { keysToTranslate, languageCode, pickLanguage, readLanguageFile } from './language-file'

const read = (texts: Record<string, unknown>, code = 'ru') =>
  readLanguageFile(code, JSON.stringify(texts), false)

describe('languageCode', () => {
  it('reads the code off the file’s name, in its usual spelling', () => {
    expect(languageCode('ru.json')).toBe('ru')
    expect(languageCode('pt-br.json')).toBe('pt-BR')
    expect(languageCode('zh-hant.json')).toBe('zh-Hant')
  })

  it('leaves out files that name no language', () => {
    for (const name of ['notes.txt', 'my translation.json', 'r.json', '.json', 'ru.json.bak']) {
      expect(languageCode(name), name).toBeNull()
    }
  })
})

describe('keysToTranslate', () => {
  it('asks for every plural form the language has, not English’s two', () => {
    const matches = (code: string): string[] =>
      keysToTranslate(code).filter((key) => key.startsWith('settingsPage.matches'))
    expect(matches('en').sort()).toEqual([
      'settingsPage.matches_one',
      'settingsPage.matches_other'
    ])
    expect(matches('ru').sort()).toEqual([
      'settingsPage.matches_few',
      'settingsPage.matches_many',
      'settingsPage.matches_one',
      'settingsPage.matches_other'
    ])
    expect(matches('ja')).toEqual(['settingsPage.matches_other'])
  })
})

describe('readLanguageFile', () => {
  it('takes the texts, the language’s own name, and counts what is done', () => {
    const file = read({
      'language.name': 'Русский',
      'common.close': 'Закрыть',
      'settingsPage.matches_few': '{count} результата'
    })
    expect(file).toMatchObject({ code: 'ru', name: 'Русский', translated: 3, mistakes: [] })
    expect(file.missing).toBe(file.total - 3)
  })

  it('does not count a text still in English as translated, nor as missing', () => {
    const file = read({ 'common.close': 'Close', 'common.cancel': '' })
    expect(file.translated).toBe(0)
    expect(file.missing).toBe(file.total - 1)
    expect(file.mistakes).toEqual([])
  })

  it('says which key is wrong, and leaves its text out so English shows', () => {
    const file = read({
      'common.clsoe': 'Закрыть',
      'common.cancel': 5,
      'lyrics.none.rest': 'Нет текста «{trak}», {artist}.',
      'about.notesElsewhere': 'Они на GitHub.',
      'common.loading': '{count} …'
    })
    expect(file.mistakes).toEqual([
      '"common.clsoe" is not a key in en.json.',
      '"common.cancel" must be a text in quotes.',
      '"lyrics.none.rest" must have {artist} and {track}.',
      '"about.notesElsewhere" must have </link> and <link>.',
      '"common.loading" must have no {…}.'
    ])
    expect(file.texts).toEqual({})
  })

  it('lets a plural form say its number in words', () => {
    const file = read({ 'settingsPage.matches_one': 'один результат' })
    expect(file.mistakes).toEqual([])
  })

  it('says where the JSON breaks instead of losing the file without a word', () => {
    const broken = readLanguageFile(
      'ru',
      '{\n  "common.close": "Закрыть"\n  "a": "b"\n}',
      false
    )
    expect(broken.mistakes[0]).toMatch(/^The file is not valid JSON\..*line 3/)
    expect(readLanguageFile('ru', '["a"]', false).mistakes).toHaveLength(1)
  })

  it('reads a file Notepad saved with a byte-order mark', () => {
    expect(readLanguageFile('ru', '\uFEFF{"common.close":"Закрыть"}', false).mistakes).toEqual(
      []
    )
  })
})

describe('pickLanguage', () => {
  it('takes the first of the computer’s languages there is a file for', () => {
    expect(pickLanguage(['fr-FR', 'ru-RU', 'en-US'], ['en', 'ru'])).toBe('ru')
    expect(pickLanguage(['en-GB', 'ru-RU'], ['en', 'ru'])).toBe('en')
    expect(pickLanguage(['fr-FR'], ['en', 'ru'])).toBe('en')
    expect(pickLanguage([], ['en', 'ru'])).toBe('en')
  })

  it('takes another country’s variety over English, the exact one first', () => {
    expect(pickLanguage(['pt-PT'], ['en', 'pt-BR'])).toBe('pt-BR')
    expect(pickLanguage(['pt-PT'], ['en', 'pt-BR', 'pt-PT'])).toBe('pt-PT')
  })

  it('never takes a language in a script its reader may not read', () => {
    expect(pickLanguage(['zh-TW'], ['en', 'zh-CN'])).toBe('en')
    expect(pickLanguage(['zh-TW'], ['en', 'zh-CN', 'zh-Hant'])).toBe('zh-Hant')
  })
})
