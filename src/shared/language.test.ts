import { afterEach, describe, expect, it } from 'vitest'
import { ENGLISH, directionOf, optionalText, setLanguage, splitTags, t } from './language'
import type { Language } from './language'

const RUSSIAN: Language = {
  code: 'ru',
  texts: {
    'common.close': 'Закрыть',
    'lyrics.none.rest': 'В LRCLIB нет текста «{track}», {artist}.',
    'settingsPage.matches_one': '{count} результат',
    'settingsPage.matches_few': '{count} результата',
    'settingsPage.matches_many': '{count} результатов'
  }
}

afterEach(() => setLanguage(ENGLISH))

describe('t', () => {
  it('speaks English until told otherwise', () => {
    expect(t('common.close')).toBe('Close')
  })

  it('speaks the chosen language, and English where that has no text yet', () => {
    setLanguage(RUSSIAN)
    expect(t('common.close')).toBe('Закрыть')
    expect(t('common.cancel')).toBe('Cancel')
  })

  it('fills in the placeholders, whatever order a language puts them in', () => {
    const values = { track: 'Teardrop', artist: 'Massive Attack' }
    expect(t('lyrics.none.rest', values)).toBe(
      'LRCLIB has nothing for “Teardrop” by Massive Attack.'
    )
    setLanguage(RUSSIAN)
    expect(t('lyrics.none.rest', values)).toBe(
      'В LRCLIB нет текста «Teardrop», Massive Attack.'
    )
  })

  it('never reads a value as a placeholder of its own', () => {
    // A track really can be called that.
    expect(t('lyrics.none.rest', { track: '{artist}', artist: '$&' })).toBe(
      'LRCLIB has nothing for “{artist}” by $&.'
    )
  })

  it('picks the plural form by the language’s own rules', () => {
    const matches = (count: number): string => t('settingsPage.matches', { count })
    expect([matches(1), matches(2)]).toEqual(['1 match', '2 matches'])
    setLanguage(RUSSIAN)
    expect([1, 2, 5, 21].map(matches)).toEqual([
      '1 результат',
      '2 результата',
      '5 результатов',
      '21 результат'
    ])
  })

  it('falls back to a whole English plural, not half of one', () => {
    setLanguage({ code: 'ru', texts: {} })
    expect(t('settingsPage.matches', { count: 3 })).toBe('3 matches')
  })
})

describe('optionalText', () => {
  it('answers null for a key that does not exist, even one every object has', () => {
    expect(optionalText('no.such.key')).toBeNull()
    expect(optionalText('constructor')).toBeNull()
  })
})

describe('splitTags', () => {
  it('cuts a text at its element, so nothing is ever rendered as HTML', () => {
    expect(splitTags('They are on <link>GitHub</link>.')).toEqual([
      { words: 'They are on ', tagged: false },
      { words: 'GitHub', tagged: true },
      { words: '.', tagged: false }
    ])
    expect(splitTags('No link here')).toEqual([{ words: 'No link here', tagged: false }])
  })
})

describe('directionOf', () => {
  it('knows which languages are written from right to left', () => {
    for (const code of ['fa', 'ar', 'he', 'ur', 'ckb', 'ku-Arab']) {
      expect(directionOf(code), code).toBe('rtl')
    }
    for (const code of ['en', 'ru', 'pt-BR', 'zh-TW', 'ku', 'az']) {
      expect(directionOf(code), code).toBe('ltr')
    }
  })
})
