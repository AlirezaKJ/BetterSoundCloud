import { describe, it, expect } from 'vitest'
import { numberedFileName, readDownloadRequest, safeFileName } from './downloads'

describe('safeFileName', () => {
  it('keeps an ordinary title as it is', () => {
    expect(safeFileName('Forss - Flickermood', 'mp3')).toBe('Forss - Flickermood.mp3')
    expect(safeFileName('Café del Mar — Ибица', 'm4a')).toBe('Café del Mar — Ибица.m4a')
  })

  it('removes every character Windows forbids, and control characters', () => {
    expect(safeFileName('AC/DC: Live <1979> "Remaster" | a\\b ? *', 'mp3')).toBe(
      'AC DC Live 1979 Remaster a b.mp3'
    )
    expect(safeFileName('tab\there\nnew\u0000line', 'mp3')).toBe('tab here new line.mp3')
  })

  it('cannot name a path, a hidden file or a device', () => {
    expect(safeFileName('../../etc/passwd', 'mp3')).toBe('etc passwd.mp3')
    expect(safeFileName('...dots...', 'mp3')).toBe('dots.mp3')
    expect(safeFileName('CON', 'mp3')).toBe('track CON.mp3')
    expect(safeFileName('lpt1', 'mp3')).toBe('track lpt1.mp3')
    expect(safeFileName('  ', 'mp3')).toBe('track.mp3')
    expect(safeFileName('///', 'mp3')).toBe('track.mp3')
  })

  it('keeps a long title short enough for Windows paths', () => {
    expect(safeFileName('a'.repeat(500), 'mp3')).toBe(`${'a'.repeat(120)}.mp3`)
  })
})

describe('numberedFileName', () => {
  it('numbers from 2, before the extension', () => {
    expect(numberedFileName('x - y.mp3', 1)).toBe('x - y.mp3')
    expect(numberedFileName('x - y.mp3', 2)).toBe('x - y (2).mp3')
    expect(numberedFileName('v1.2 mix.m4a', 3)).toBe('v1.2 mix (3).m4a')
  })
})

describe('readDownloadRequest', () => {
  const good = { name: 'x', extension: 'mp3', urls: ['https://a.example/1'] }

  it('takes a name, an audio extension and https addresses', () => {
    expect(readDownloadRequest(good)).toEqual(good)
    expect(readDownloadRequest({ ...good, extension: 'm4a' })).toMatchObject({
      extension: 'm4a'
    })
  })

  it('refuses anything else', () => {
    expect(readDownloadRequest(null)).toBeNull()
    expect(readDownloadRequest([good])).toBeNull()
    expect(readDownloadRequest({ ...good, name: 3 })).toBeNull()
    expect(readDownloadRequest({ ...good, extension: 'exe' })).toBeNull()
    expect(readDownloadRequest({ ...good, urls: [] })).toBeNull()
    expect(readDownloadRequest({ ...good, urls: ['http://a.example/1'] })).toBeNull()
    expect(readDownloadRequest({ ...good, urls: ['file:///c:/x'] })).toBeNull()
    expect(
      readDownloadRequest({ ...good, urls: new Array(5001).fill(good.urls[0]) })
    ).toBeNull()
  })
})
