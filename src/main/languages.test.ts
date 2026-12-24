import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ENGLISH, currentLanguage, setLanguage, t } from '@shared/language'
import { listLanguages, openLanguagesFolder, startLanguage } from './languages'

/*
 * Which language the app speaks, against the shipped files and a user's folder on disk.
 */

const mocks = vi.hoisted(() => ({
  userData: '',
  system: ['en-US'],
  openPath: vi.fn(() => Promise.resolve(''))
}))

vi.mock('electron', () => ({
  app: {
    getPath: () => mocks.userData,
    getPreferredSystemLanguages: () => mocks.system
  },
  shell: { openPath: mocks.openPath }
}))

const folder = (): string => join(mocks.userData, 'languages')

function writeUserLanguage(name: string, texts: Record<string, string> | string): void {
  mkdirSync(folder(), { recursive: true })
  writeFileSync(join(folder(), name), typeof texts === 'string' ? texts : JSON.stringify(texts))
}

beforeEach(() => {
  mocks.userData = mkdtempSync(join(tmpdir(), 'bsc-languages-'))
  mocks.system = ['en-US']
})

afterEach(() => {
  setLanguage(ENGLISH)
  rmSync(mocks.userData, { recursive: true, force: true })
})

// Codes no shipped file will ever have, so a language added later cannot change these tests.
const MINE = { 'language.name': 'Mine', 'common.close': 'Mine: close' }

describe('startLanguage', () => {
  it('speaks English with nothing else to go on', () => {
    startLanguage('system')
    expect(currentLanguage().code).toBe('en')
    expect(t('common.close')).toBe('Close')
  })

  it('follows the computer’s language when there is a file for it', () => {
    writeUserLanguage('tlh.json', MINE)
    mocks.system = ['tlh-US', 'en-US']
    startLanguage('system')
    expect(currentLanguage().code).toBe('tlh')
    expect(t('common.close')).toBe('Mine: close')
  })

  it('speaks the chosen one, whatever the computer’s', () => {
    writeUserLanguage('tlh.json', MINE)
    startLanguage('tlh')
    expect(t('common.close')).toBe('Mine: close')
    startLanguage('en')
    expect(t('common.close')).toBe('Close')
  })

  it('falls back to the computer’s when the chosen file is gone or cannot be read', () => {
    startLanguage('tlh')
    expect(currentLanguage().code).toBe('en')
    writeUserLanguage('tlh.json', '{ not json')
    startLanguage('tlh')
    expect(t('common.close')).toBe('Close')
  })
})

describe('listLanguages', () => {
  it('lists English first, then the user’s own, saying whose each is', () => {
    writeUserLanguage('tlh.json', MINE)
    writeUserLanguage('notes.txt', 'not a language')
    const { languages, current, system } = listLanguages()
    expect([current, system]).toEqual(['en', 'en'])
    expect(languages[0]).toMatchObject({ code: 'en', name: 'English', builtIn: true })
    expect(languages.find((one) => one.code === 'tlh')).toMatchObject({
      name: 'Mine',
      builtIn: false,
      translated: 2
    })
    // The texts stay in main: the list only needs their number.
    expect(languages[0]).not.toHaveProperty('texts')
  })

  it('lets a file of the user’s take a shipped one’s place', () => {
    writeUserLanguage('en.json', { 'common.close': 'Shut' })
    const english = listLanguages().languages.filter((one) => one.code === 'en')
    expect(english).toHaveLength(1)
    expect(english[0]?.builtIn).toBe(false)
    startLanguage('system')
    expect(t('common.close')).toBe('Shut')
    expect(t('common.cancel')).toBe('Cancel')
  })

  it('says what is wrong with a file someone is writing', () => {
    writeUserLanguage('tlh.json', { 'common.clsoe': 'x' })
    const mine = listLanguages().languages.find((one) => one.code === 'tlh')
    expect(mine?.mistakes).toEqual(['"common.clsoe" is not a key in en.json.'])
  })
})

describe('openLanguagesFolder', () => {
  it('makes the folder first, so there is one to open', () => {
    openLanguagesFolder()
    expect(existsSync(folder())).toBe(true)
    expect(mocks.openPath).toHaveBeenCalledWith(folder())
  })
})
