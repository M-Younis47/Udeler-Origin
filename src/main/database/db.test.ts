import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addReclaimedBytes,
  checkBlobExists,
  databasePathFor,
  closeDb,
  getAllVolumes,
  getCourseVolumeMappings,
  getStorageStats,
  initDb,
  insertBlob,
  moveDatabase,
  pinCourseToVolume,
  recordLectureLink,
  registerVolume,
  runGarbageCollector,
  setDatabaseDir,
  unpinCourseFromVolume
} from './db'

describe('Database & Blob Manifest Engine', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'udeler-db-test-'))
  const blobsDir = path.join(tempDir, '.blobs')

  beforeAll(() => {
    fs.mkdirSync(blobsDir, { recursive: true })
    initDb(tempDir)
  })

  afterAll(() => {
    closeDb()
    fs.rmSync(tempDir, { recursive: true, force: true })
  })

  it('inserts and verifies blob existence', () => {
    insertBlob('abc123hash', 1048576, '.mp4')
    expect(checkBlobExists('abc123hash')).toBe(true)
    expect(checkBlobExists('nonexistent')).toBe(false)
  })

  it('tracks storage savings and links lectures', () => {
    recordLectureLink(101, 202, 'abc123hash')
    addReclaimedBytes(5242880) // 5MB
    expect(getStorageStats()).toBe(5242880)
  })

  it('purges orphaned blobs with nlink === 1 during garbage collection', () => {
    const dummyBlob = path.join(blobsDir, 'orphan123.mp4')
    fs.writeFileSync(dummyBlob, 'dummy content')
    insertBlob('orphan123', 13, '.mp4')

    const result = runGarbageCollector(tempDir)
    expect(result.purgedCount).toBe(1)
    expect(fs.existsSync(dummyBlob)).toBe(false)
    expect(checkBlobExists('orphan123')).toBe(false)
  })

  it('keeps the open connection when the same download path is initialised again', () => {
    insertBlob('keepme', 1, '.mp4')
    initDb(tempDir)
    initDb(tempDir)
    expect(checkBlobExists('keepme')).toBe(true)
  })

  it('handles volume registration and course pinning', () => {
    registerVolume('vol-1', 'External SSD', '/Volumes/SSD')
    const volumes = getAllVolumes()
    expect(volumes.some((v) => v.id === 'vol-1')).toBe(true)

    pinCourseToVolume(101, 'vol-1')
    const mappings = getCourseVolumeMappings()
    expect(mappings[101]).toBeDefined()
    expect(mappings[101].volumeId).toBe('vol-1')

    unpinCourseFromVolume(101)
    const updatedMappings = getCourseVolumeMappings()
    expect(updatedMappings[101]).toBeUndefined()
  })
})

describe('where the library database is kept', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'udeler-db-home-'))
  const dataDir = path.join(root, 'appdata', 'library')
  const downloads = path.join(root, 'Downloads', 'Udeler')

  beforeAll(() => {
    fs.mkdirSync(downloads, { recursive: true })
  })

  afterAll(() => {
    closeDb()
    setDatabaseDir(null)
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('moves an old database out of the downloads folder and keeps its data', () => {
    // An older version left its database inside the downloads folder.
    initDb(downloads)
    insertBlob('from-old-version', 10, '.mp4')
    closeDb()
    expect(fs.existsSync(path.join(downloads, '.manifest.db'))).toBe(true)

    setDatabaseDir(dataDir)
    initDb(downloads)

    expect(databasePathFor(downloads).startsWith(dataDir)).toBe(true)
    expect(fs.existsSync(databasePathFor(downloads))).toBe(true)
    expect(fs.readdirSync(downloads).filter((f) => f.startsWith('.manifest.db'))).toEqual([])
    expect(checkBlobExists('from-old-version')).toBe(true)
  })

  it('gives each downloads folder its own database', () => {
    expect(databasePathFor(downloads)).not.toBe(databasePathFor(path.join(root, 'Other')))
    expect(databasePathFor(downloads + path.sep)).toBe(databasePathFor(downloads))
  })

  it('takes the database along when the downloads folder moves', () => {
    const moved = path.join(root, 'Moved', 'Udeler')
    moveDatabase(downloads, moved)
    expect(fs.existsSync(databasePathFor(downloads))).toBe(false)

    initDb(moved)
    expect(checkBlobExists('from-old-version')).toBe(true)
  })
})
