import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  net: { fetch: vi.fn() },
  safeStorage: { isEncryptionAvailable: () => false }
}))

const {
  chapterFolderName,
  deleteLectureFile,
  isTransientError,
  lectureFileBase,
  pickSubtitles,
  retryDelayMs,
  scanExistingDownloads,
  TransientDownloadError
} = await import('./download')

describe('choosing subtitle languages', () => {
  const captions = [
    { locale_id: 'en_US', title: 'English' },
    { locale_id: 'en_GB', title: 'English (UK)' },
    { locale_id: 'es_ES', title: 'Spanish [Auto]' },
    { locale: 'pt-BR', title: 'Portuguese [Auto]' },
    { title: 'Unknown' }
  ]

  it('keeps every subtitle when no language is chosen', () => {
    expect(pickSubtitles(captions, [])).toHaveLength(5)
    expect(pickSubtitles(captions, undefined)).toHaveLength(5)
  })

  it('keeps each regional variant of a chosen language', () => {
    expect(pickSubtitles(captions, ['en']).map((c) => c.title)).toEqual(['English', 'English (UK)'])
  })

  it('reads the language from locale when locale_id is missing', () => {
    expect(pickSubtitles(captions, ['pt', 'es']).map((c) => c.title)).toEqual([
      'Spanish [Auto]',
      'Portuguese [Auto]'
    ])
  })

  it('saves nothing when the lecture has none of the chosen languages', () => {
    expect(pickSubtitles(captions, ['ja'])).toEqual([])
  })
})

describe('retrying network errors', () => {
  const withCode = (code: string): Error => Object.assign(new Error('boom'), { code })

  it('treats dropped, refused and stalled connections as worth retrying', () => {
    expect(isTransientError(withCode('ECONNRESET'))).toBe(true)
    expect(isTransientError(withCode('ETIMEDOUT'))).toBe(true)
    expect(isTransientError(withCode('EAI_AGAIN'))).toBe(true)
    expect(isTransientError(new Error('socket hang up'))).toBe(true)
    expect(isTransientError(new TransientDownloadError('busy'))).toBe(true)
  })

  it('does not retry errors that another attempt cannot fix', () => {
    expect(isTransientError(new Error('The download server answered HTTP 404'))).toBe(false)
    expect(isTransientError(withCode('ENOSPC'))).toBe(false)
    expect(isTransientError('not an error')).toBe(false)
  })

  it('waits longer after each failed attempt, up to 30 seconds', () => {
    expect([1, 2, 3, 4, 5, 6].map(retryDelayMs)).toEqual([2000, 4000, 8000, 16000, 30000, 30000])
  })
})

describe('Udemy numbering in file names', () => {
  it('starts the chapter folder with the Udemy section number', () => {
    expect(chapterFolderName('Welcome, Welcome, Welcome!', 1)).toBe(
      '01 - Welcome, Welcome, Welcome!'
    )
    expect(chapterFolderName('How React Works Behind the Scenes', 11)).toBe(
      '11 - How React Works Behind the Scenes'
    )
    expect(chapterFolderName('Part 2: Hooks', 12)).toBe('12 - Part 2- Hooks')
  })

  it('keeps the plain title when Udemy gives no section number', () => {
    expect(chapterFolderName('Archived (removed by the instructor)')).toBe(
      'Archived (removed by the instructor)'
    )
    expect(chapterFolderName('')).toBe('Uncategorized')
  })

  it('starts the lecture file with the Udemy lecture number', () => {
    expect(lectureFileBase(7, 'useState', 55, 400)).toBe('07 - useState (7m) [ID_55]')
    expect(lectureFileBase(123, 'Wrap up', 99)).toBe('123 - Wrap up [ID_99]')
  })
})

describe('deleteLectureFile', () => {
  let root: string
  let chapter: string

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'udeler-dl-test-'))
    chapter = path.join(root, 'My Course', '01 Intro')
    fs.mkdirSync(chapter, { recursive: true })
    fs.writeFileSync(path.join(chapter, '01 - Welcome (3m) [ID_101].mp4'), 'video')
    fs.writeFileSync(path.join(chapter, '01 - Welcome (3m) [ID_101]_en_US.vtt'), 'WEBVTT')
    fs.writeFileSync(path.join(chapter, '01 - Welcome (3m) [ID_101]_es_ES.vtt'), 'WEBVTT')
    fs.writeFileSync(path.join(chapter, '02 - Setup (5m) [ID_102].mp4'), 'other video')
  })

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('removes the lecture file together with all of its subtitle files', () => {
    expect(deleteLectureFile(root, 'My Course', 101)).toBe(true)

    const left = fs.readdirSync(chapter)
    expect(left).toEqual(['02 - Setup (5m) [ID_102].mp4'])
  })

  it('reports false when the lecture has no files on disk', () => {
    expect(deleteLectureFile(root, 'My Course', 999)).toBe(false)
    expect(fs.readdirSync(chapter)).toHaveLength(4)
  })

  it('still finds the remaining lecture as downloaded', () => {
    deleteLectureFile(root, 'My Course', 101)
    expect(scanExistingDownloads(root, 'My Course')).toEqual({ 102: 'success' })
  })
})
