import * as crypto from 'crypto'
import { BrowserWindow, net } from 'electron'
import * as fs from 'fs'
import * as http from 'http'
import type { ClientRequest, IncomingMessage } from 'http'
import * as https from 'https'
import * as path from 'path'
import { z } from 'zod'
import { AppSettings, DownloadRequest } from '../preload/types/ipc-types'
import { addReclaimedBytes, checkBlobExists, insertBlob, recordLectureLink } from './database/db'
import { store } from './database/store'
import { ThrottleStream } from './network/throttle'
import { encryptAndWriteFileSync, getVaultKey, VaultEncryptStream } from './security/vault'
import { getHeaders } from './udemy'

const activeStreams = new Map<
  number,
  { req: ClientRequest; file: fs.WriteStream; filePath: string }
>()
const canceledDownloads = new Set<number>()
// A pause can arrive while a lecture is still resolving its asset (before any
// stream exists), so it is recorded here and honoured at the next checkpoint.
const pausedDownloads = new Set<number>()

type StopReason = 'USER_CANCELED' | 'USER_PAUSED'

function stopReasonFor(lectureId: number): StopReason | null {
  if (canceledDownloads.has(lectureId)) return 'USER_CANCELED'
  if (pausedDownloads.has(lectureId)) return 'USER_PAUSED'
  return null
}

const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308])
const MAX_REDIRECTS = 5

const sanitizeName = (name: string): string => {
  return name.replace(/[<>:"/\\|?*]+/g, '-').trim()
}

/**
 * The chapter folder starts with Udemy's section number ("Section 11: Title" on
 * the website becomes "11 - Title"), so folders sort in course order and match
 * the course page. Windows forbids ":" in names, hence " - ", the same joiner
 * the lecture files use.
 */
export function chapterFolderName(chapterTitle: string, chapterIndex?: number): string {
  const title = sanitizeName(chapterTitle || 'Uncategorized')
  if (!chapterIndex || chapterIndex < 1) return title
  return `${String(chapterIndex).padStart(2, '0')} - ${title}`
}

/**
 * "07 - Lecture title (7m) [ID_123]": Udemy's lecture number, then the title.
 * Two digits at least, as before, so earlier downloads keep matching names.
 */
export function lectureFileBase(
  lectureIndex: number,
  lectureTitle: string,
  lectureId: number,
  timeEstimation?: number
): string {
  const minutes = timeEstimation ? ` (${Math.ceil(timeEstimation / 60)}m)` : ''
  const number = String(lectureIndex).padStart(2, '0')
  return `${number} - ${sanitizeName(lectureTitle)}${minutes} [ID_${lectureId}]`
}

const DownloadUrlSchema = z
  .object({
    file: z.string().optional().nullable(),
    src: z.string().optional().nullable(),
    label: z.string().optional().nullable(),
    type: z.string().optional().nullable()
  })
  .loose()

const CaptionSchema = z
  .object({
    file: z.string().optional().nullable(),
    url: z.string().optional().nullable(),
    locale: z.string().optional().nullable(),
    locale_id: z.string().optional().nullable(),
    video_label: z.string().optional().nullable(),
    title: z.string().optional().nullable()
  })
  .loose()

/** A caption's language code: "en" from locale_id "en_US", or from a locale such as "pt-BR". */
export function captionLanguage(cap: {
  locale_id?: string | null
  locale?: string | null
}): string | null {
  const id = cap.locale_id || cap.locale
  if (!id) return null
  const code = id.split(/[_-]/)[0].trim().toLowerCase()
  return code || null
}

/** The captions in the chosen languages; with no languages chosen, all of them. */
export function pickSubtitles<T extends { locale_id?: string | null; locale?: string | null }>(
  captions: T[],
  languages?: string[]
): T[] {
  if (!languages || languages.length === 0) return captions
  const wanted = new Set(languages.map((l) => l.toLowerCase()))
  return captions.filter((cap) => {
    const lang = captionLanguage(cap)
    return lang !== null && wanted.has(lang)
  })
}

const UdemyAssetResponseSchema = z
  .object({
    asset: z
      .object({
        body: z.string().optional().nullable(),
        filename: z.string().optional().nullable(),
        external_url: z.string().optional().nullable(),
        download_urls: z
          .object({
            Video: z.array(DownloadUrlSchema).optional().nullable(),
            File: z.array(DownloadUrlSchema).optional().nullable(),
            'E-Book': z.array(DownloadUrlSchema).optional().nullable()
          })
          .loose()
          .optional()
          .nullable(),
        stream_urls: z
          .object({
            Video: z.array(DownloadUrlSchema).optional().nullable(),
            File: z.array(DownloadUrlSchema).optional().nullable(),
            'E-Book': z.array(DownloadUrlSchema).optional().nullable()
          })
          .loose()
          .optional()
          .nullable(),
        media_sources: z.array(DownloadUrlSchema).optional().nullable(),
        captions: z.array(CaptionSchema).optional().nullable()
      })
      .loose()
      .optional()
      .nullable(),
    supplementary_assets: z
      .array(
        z
          .object({
            filename: z.string().optional().nullable(),
            download_urls: z
              .object({
                File: z.array(DownloadUrlSchema).optional().nullable()
              })
              .loose()
              .optional()
              .nullable()
          })
          .loose()
      )
      .optional()
      .nullable()
  })
  .loose()

type UdemyAssetResponse = z.infer<typeof UdemyAssetResponseSchema>
type UdemyAsset = NonNullable<UdemyAssetResponse['asset']>

/** The file to fetch for a lecture: the video at the chosen quality, else a file or link. */
function pickDownloadUrl(asset: UdemyAsset, videoQuality: string): string {
  const videoUrls = [
    ...(asset.download_urls?.Video || []),
    ...(asset.stream_urls?.Video || []),
    ...(asset.media_sources || [])
  ].filter((v) => Boolean(v.file || v.src))

  if (videoUrls.length > 0) {
    const sortedVideos = [...videoUrls].sort(
      (a, b) => parseInt(b.label || '0') - parseInt(a.label || '0')
    )

    let selectedVideo: (typeof videoUrls)[0] | undefined
    if (videoQuality === 'Highest' || videoQuality === 'Auto') {
      selectedVideo = sortedVideos[0]
    } else if (videoQuality === 'Lowest') {
      selectedVideo = sortedVideos[sortedVideos.length - 1]
    } else {
      const exactMatch = sortedVideos.find((v) => v.label === videoQuality)
      selectedVideo = exactMatch || sortedVideos[0]
    }
    return selectedVideo ? (selectedVideo.file || selectedVideo.src)! : ''
  }

  const other = asset.download_urls?.File || asset.download_urls?.['E-Book']
  if (other && other.length > 0) return (other[0].file || other[0].src)!
  return asset.external_url || ''
}

/** A failure worth trying again: the connection dropped, stalled, or the server was busy. */
export class TransientDownloadError extends Error {
  constructor(
    message: string,
    /** The link itself may have expired; ask Udemy for a fresh one before retrying. */
    readonly refreshUrl = false
  ) {
    super(message)
    this.name = 'TransientDownloadError'
  }
}

const TRANSIENT_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ECONNABORTED',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ENETUNREACH',
  'ENETDOWN',
  'EHOSTUNREACH',
  'ERR_STREAM_PREMATURE_CLOSE'
])

/** Network failures that usually pass on their own if you wait and try again. */
export function isTransientError(err: unknown): boolean {
  if (err instanceof TransientDownloadError) return true
  if (!(err instanceof Error)) return false
  const code = (err as NodeJS.ErrnoException).code
  if (code && TRANSIENT_CODES.has(code)) return true
  return /socket hang up|aborted|timed? ?out|network|ECONNRESET|ETIMEDOUT/i.test(err.message)
}

/** Attempts at one file: always a few, more with "Auto-Retry on Network Error" on. */
export const TRANSFER_ATTEMPTS = 4
export const TRANSFER_ATTEMPTS_PATIENT = 8
/** A connection that sends nothing for this long is treated as dropped. */
const STALL_TIMEOUT_MS = 60_000

/** 2 s, 4 s, 8 s, 16 s, then 30 s at most. */
export function retryDelayMs(attempt: number): number {
  return Math.min(30_000, 2_000 * 2 ** (attempt - 1))
}

function requestJson<T>(
  targetUrl: string,
  headers: Record<string, string>,
  redirectCount = 0
): Promise<T> {
  return new Promise((resolve, reject) => {
    if (redirectCount > 5) return reject(new Error('Too many redirects'))
    const urlObj = new URL(targetUrl)
    const client = urlObj.protocol === 'http:' ? http : https
    const req = client.get(
      targetUrl,
      {
        headers,
        agent: false
      },
      (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          const redirectUrl = new URL(res.headers.location, targetUrl).href
          return requestJson<T>(redirectUrl, headers, redirectCount + 1).then(resolve, reject)
        }
        if (res.statusCode && (res.statusCode < 200 || res.statusCode >= 300)) {
          return reject(new Error(`HTTP status: ${res.statusCode}`))
        }
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          data += chunk
        })
        res.on('end', () => {
          try {
            resolve(JSON.parse(data))
          } catch (e) {
            reject(e)
          }
        })
      }
    )
    req.on('error', reject)
  })
}

function requestText(
  targetUrl: string,
  headers: Record<string, string> = {},
  redirectCount = 0
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (redirectCount > 5) return reject(new Error('Too many redirects'))
    const urlObj = new URL(targetUrl)
    const client = urlObj.protocol === 'http:' ? http : https
    const req = client.get(
      targetUrl,
      {
        headers,
        agent: false
      },
      (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          const redirectUrl = new URL(res.headers.location, targetUrl).href
          return requestText(redirectUrl, headers, redirectCount + 1).then(resolve, reject)
        }
        if (res.statusCode && (res.statusCode < 200 || res.statusCode >= 300)) {
          return reject(new Error(`HTTP status: ${res.statusCode}`))
        }
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          data += chunk
        })
        res.on('end', () => resolve(data))
      }
    )
    req.on('error', reject)
  })
}

function downloadExtraFile(url: string, destPath: string): Promise<void> {
  return new Promise((resolve): void => {
    const file = fs.createWriteStream(destPath)
    const requestOptions = { agent: false }

    https
      .get(url, requestOptions, (res): void => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          https
            .get(res.headers.location!, requestOptions, (redirectRes) => {
              redirectRes.pipe(file)
              redirectRes.on('end', (): void => {
                file.close()
                resolve()
              })
            })
            .on('error', (): void => {
              file.close()
              resolve()
            })
        } else {
          res.pipe(file)
          res.on('end', (): void => {
            file.close()
            resolve()
          })
        }
      })
      .on('error', (): void => {
        file.close()
        resolve()
      })
  })
}

async function fetchLectureAsset(
  req: DownloadRequest,
  baseUrl: string,
  headers: Record<string, string>
): Promise<unknown> {
  const primaryUrl = `${baseUrl}/api-2.0/users/me/subscribed-courses/${req.courseId}/lectures/${req.lectureId}/?fields[lecture]=asset,supplementary_assets&fields[asset]=@min,download_urls,stream_urls,media_sources,external_url,body,filename,captions`
  const fallbackLectureUrl = `${baseUrl}/api-2.0/courses/${req.courseId}/lectures/${req.lectureId}/?fields[lecture]=asset,supplementary_assets&fields[asset]=@min,download_urls,stream_urls,media_sources,external_url,body,filename,captions`

  // 1. Try net.fetch on primary URL
  try {
    const res = await net.fetch(primaryUrl, { method: 'GET', headers })
    if (res.ok) {
      return await res.json()
    }
    console.warn(`Primary lecture endpoint returned ${res.status} for lecture ${req.lectureId}`)
    if (res.status === 403 || res.status === 404) {
      // 2. Try fallback lecture URL (supported for subscription and standard courses)
      const fbRes = await net.fetch(fallbackLectureUrl, { method: 'GET', headers })
      if (fbRes.ok) {
        return await fbRes.json()
      }
      console.warn(
        `Fallback lecture endpoint returned ${fbRes.status} for lecture ${req.lectureId}`
      )
    }
  } catch (netErr) {
    console.warn(`net.fetch failed for lecture ${req.lectureId}:`, netErr)
  }

  // 3. Fallback to subscriber-curriculum-items query (covers all enrollment types, including subscription/Personal Plan)
  try {
    const curriculumUrl = `${baseUrl}/api-2.0/courses/${req.courseId}/subscriber-curriculum-items/?curriculum_types=lecture&page_size=200&fields[lecture]=title,object_index,asset,supplementary_assets&fields[asset]=@min,download_urls,stream_urls,media_sources,external_url,body,filename,captions`
    let nextUrl: string | null = curriculumUrl
    while (nextUrl) {
      const curRes = await net.fetch(nextUrl, { method: 'GET', headers })
      if (!curRes.ok) break
      const curData = (await curRes.json()) as {
        results?: Array<{ id?: number; asset?: unknown; supplementary_assets?: unknown }>
        next?: string | null
      }
      if (Array.isArray(curData.results)) {
        const matching = curData.results.find((item) => item.id === req.lectureId)
        if (matching && matching.asset) {
          return {
            asset: matching.asset,
            supplementary_assets: matching.supplementary_assets || []
          }
        }
      }
      if (typeof curData.next === 'string' && curData.next.trim()) {
        try {
          nextUrl = new URL(curData.next, baseUrl).href
        } catch {
          nextUrl = null
        }
      } else {
        nextUrl = null
      }
    }
  } catch (curErr) {
    console.warn(`Curriculum fallback search failed for lecture ${req.lectureId}:`, curErr)
  }

  // 4. Fallback to Node requestJson in case net.fetch had network issues
  try {
    return await requestJson<unknown>(primaryUrl, headers)
  } catch {
    return await requestJson<unknown>(fallbackLectureUrl, headers)
  }
}

export async function processDownload(req: DownloadRequest): Promise<string> {
  canceledDownloads.delete(req.lectureId)
  pausedDownloads.delete(req.lectureId)
  const interrupted = (): StopReason | null => stopReasonFor(req.lectureId)

  const cleanCourse = sanitizeName(req.courseTitle)
  const cleanChapter = chapterFolderName(req.chapterTitle, req.chapterIndex)
  const cleanLecture = lectureFileBase(
    req.lectureIndex,
    req.lectureTitle,
    req.lectureId,
    req.timeEstimation
  )

  const targetDir = path.join(req.downloadPath, cleanCourse, cleanChapter)

  const settings = store.get('app_settings') as AppSettings | undefined
  const isVaultMode = settings?.vaultMode ?? false
  const vaultKey = isVaultMode ? getVaultKey() : null

  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true })
  }

  const baseUrl = req.subdomain ? `https://${req.subdomain}.udemy.com` : 'https://www.udemy.com'

  if (req.type === 'Quiz') {
    const filePath = path.join(targetDir, `${cleanLecture}.html`)
    const htmlShortcut = `
      <html>
        <head><meta http-equiv="refresh" content="0; url=${baseUrl}/course/${req.courseId}/learn/quiz/${req.lectureId}" /></head>
        <body>Redirecting to Udemy Quiz...</body>
      </html>
    `

    if (isVaultMode && vaultKey) {
      encryptAndWriteFileSync(filePath, htmlShortcut, vaultKey)
    } else {
      fs.writeFileSync(filePath, htmlShortcut)
    }
    return filePath
  }

  const apiHeaders = getHeaders(req.token, baseUrl)

  const maxAttempts = req.autoRetry ? TRANSFER_ATTEMPTS_PATIENT : TRANSFER_ATTEMPTS

  // Tells the window a lecture is waiting to retry, so it reads "Retrying" rather than stuck.
  const announceRetry = (nextAttempt: number): void => {
    const mainWindow = BrowserWindow.getAllWindows()[0]
    mainWindow?.webContents.send('download-progress', {
      lectureId: req.lectureId,
      percentage: -1,
      speed: 0,
      retryAttempt: nextAttempt,
      retryMax: maxAttempts
    })
  }

  // Waits between attempts in short slices so Pause and Cancel still answer at once.
  const waitOrStop = async (ms: number): Promise<StopReason | null> => {
    const until = Date.now() + ms
    while (Date.now() < until) {
      const stop = interrupted()
      if (stop) return stop
      await new Promise<void>((resolve) => setTimeout(resolve, Math.min(500, until - Date.now())))
    }
    return interrupted()
  }

  let rawData: unknown = null
  let attempt = 0

  while (attempt < maxAttempts) {
    const stop = interrupted()
    if (stop) return stop

    try {
      rawData = await fetchLectureAsset(req, baseUrl, apiHeaders)
      if (rawData) break
      throw new Error('Lecture details empty')
    } catch (err: unknown) {
      attempt++
      const errMsg = err instanceof Error ? err.message : String(err)
      console.warn(
        `Lecture details fetch attempt ${attempt} failed for ${req.lectureId}: ${errMsg}`
      )

      if (attempt >= maxAttempts) {
        throw new Error(`Failed to fetch lecture details after ${maxAttempts} attempts: ${errMsg}`)
      }

      announceRetry(attempt + 1)
      const stopDuringWait = await waitOrStop(retryDelayMs(attempt))
      if (stopDuringWait) return stopDuringWait
    }
  }

  if (!rawData) {
    throw new Error('Failed to fetch lecture details: empty response')
  }

  let data: UdemyAssetResponse

  try {
    data = UdemyAssetResponseSchema.parse(rawData)
  } catch (err) {
    // Surface this as a real failure. Reporting it as a cancel hid broken lectures.
    console.error('Zod Parsing Error (Download Asset):', err)
    throw new Error(
      `Udemy returned lecture ${req.lectureId} in an unexpected format, so it could not be downloaded.`
    )
  }

  const asset = data.asset

  if (!asset) throw new Error('No asset found for this lecture')
  const stopAfterAsset = interrupted()
  if (stopAfterAsset) return stopAfterAsset

  if (!req.skipSubtitles && asset.captions && asset.captions.length > 0) {
    const usedNames = new Set<string>()
    for (const cap of pickSubtitles(asset.captions, req.subtitleLanguages)) {
      const stop = interrupted()
      if (stop) return stop
      try {
        const subtitleUrl = cap.url || cap.file

        let localeName = cap.locale_id || cap.locale || cap.title || 'unknown'
        localeName = localeName.replace(/\.vtt$/i, '').replace(/[<>:"/\\|?*]+/g, '-')
        // Same locale can appear twice (e.g. manual + auto); keep both instead of overwriting
        const baseName = localeName
        for (let n = 2; usedNames.has(localeName.toLowerCase()); n++)
          localeName = `${baseName}_${n}`
        usedNames.add(localeName.toLowerCase())

        if (!subtitleUrl) {
          console.warn(`No URL found for subtitle: ${localeName}`)
          continue
        }

        let capText: string
        try {
          const capRes = await net.fetch(subtitleUrl)
          if (capRes.ok) {
            capText = await capRes.text()
          } else {
            throw new Error(`Subtitle HTTP status: ${capRes.status}`)
          }
        } catch {
          capText = await requestText(subtitleUrl, {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
          })
        }

        if (isVaultMode && vaultKey) {
          encryptAndWriteFileSync(
            path.join(targetDir, `${cleanLecture}_${localeName}.vtt`),
            capText,
            vaultKey
          )
        } else {
          fs.writeFileSync(path.join(targetDir, `${cleanLecture}_${localeName}.vtt`), capText)
        }
      } catch (err) {
        console.warn(`Failed to download subtitle: ${cap.locale || cap.title}`, err)
      }
    }
  }

  if (!req.skipAttachments && data.supplementary_assets && data.supplementary_assets.length > 0) {
    for (const supp of data.supplementary_assets) {
      const stop = interrupted()
      if (stop) return stop
      const fileEntry = supp.download_urls?.File?.[0]
      const fileUrl = fileEntry?.file || fileEntry?.src
      if (fileUrl && supp.filename) {
        const safeSuppFilename = sanitizeName(supp.filename)
        await downloadExtraFile(fileUrl, path.join(targetDir, safeSuppFilename))
      }
    }
  }

  if (req.type === 'Article') {
    const filePath = path.join(targetDir, `${cleanLecture}.html`)
    const articleHtml = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8"> <title>${req.lectureTitle}</title>
          <style>
            body { font-family: system-ui, sans-serif; line-height: 1.6; max-width: 800px; margin: 40px auto; padding: 20px; color: #333; }
            @media (prefers-color-scheme: dark) { body { background: #111; color: #eee; } }
            img { max-width: 100%; height: auto; border-radius: 8px; }
            pre { background: #f4f4f4; padding: 15px; border-radius: 8px; overflow-x: auto; }
            @media (prefers-color-scheme: dark) { pre { background: #222; } }
          </style>
        </head>
        <body>
          <h1>${req.lectureTitle}</h1>
          <hr/>
          ${asset.body || '<p>No text content provided.</p>'}
        </body>
        </html>
      `
    if (isVaultMode && vaultKey) {
      encryptAndWriteFileSync(filePath, articleHtml, vaultKey)
    } else {
      fs.writeFileSync(filePath, articleHtml)
    }
    return filePath
  }

  const downloadUrl = pickDownloadUrl(asset, req.videoQuality)
  let fileExtension = '.mp4'

  if (asset.filename) {
    fileExtension = path.extname(asset.filename) || fileExtension
  }

  if (!downloadUrl)
    throw new Error('No download URL found for this asset. It might be DRM protected.')

  const filePath = path.join(targetDir, `${cleanLecture}${fileExtension}`)
  const blobsDir = path.join(req.downloadPath, '.blobs')

  if (!fs.existsSync(blobsDir)) {
    fs.mkdirSync(blobsDir, { recursive: true })
  }

  const stopBeforeTransfer = interrupted()
  if (stopBeforeTransfer) return stopBeforeTransfer

  const tempFilePath = path.join(blobsDir, `temp_${req.lectureId}${fileExtension}`)
  const expectsHtml = fileExtension === '.html' || fileExtension === '.htm'

  // One attempt at the file. A failure that may pass on its own (a dropped or
  // stalled connection, a busy server, an expired link) keeps the partial temp
  // file and rejects with TransientDownloadError, so the next attempt resumes it.
  const attemptTransfer = async (startUrl: string): Promise<string> => {
    let downloadedBytes = 0
    let fileOptions: { flags: 'w' | 'a' } = { flags: 'w' }

    if (fs.existsSync(tempFilePath)) {
      const stats = fs.statSync(tempFilePath)
      if (stats.size > 0) {
        // Encrypted temp files carry their own header and IV, so they can never be appended to.
        if (isVaultMode && vaultKey) {
          downloadedBytes = 0
          fs.truncateSync(tempFilePath, 0)
          fileOptions = { flags: 'w' }
        } else {
          downloadedBytes = stats.size
          fileOptions = { flags: 'a' }
        }
      }
    } else if (fs.existsSync(filePath)) {
      return filePath
    }

    // `let`, because a server that ignores the Range request sends the whole file
    // again and the fingerprint has to start over with it.
    let hashStream = crypto.createHash('sha256')

    if (downloadedBytes > 0) {
      const existingStream = fs.createReadStream(tempFilePath, {
        start: 0,
        end: downloadedBytes - 1
      })
      await new Promise<void>((res, rej) => {
        existingStream.on('data', (chunk) => hashStream.update(chunk))
        existingStream.on('end', () => res())
        existingStream.on('error', rej)
      })
    }

    const restartFromZero = (): void => {
      downloadedBytes = 0
      fs.truncateSync(tempFilePath, 0)
      hashStream = crypto.createHash('sha256')
    }

    return new Promise((resolve, reject): void => {
      const earlyStop = interrupted()
      if (earlyStop) return resolve(earlyStop)

      const file = fs.createWriteStream(tempFilePath, fileOptions)
      let settled = false
      let stopping = false
      let teardown = (): void => {}

      const settle = (fn: () => void): void => {
        if (settled) return
        settled = true
        fn()
      }

      const fail = (err: Error): void => {
        if (settled || stopping) return
        stopping = true
        activeStreams.delete(req.lectureId)
        teardown()
        const reason: StopReason | null =
          interrupted() ??
          (err.message === 'USER_PAUSED' || err.message === 'USER_CANCELED'
            ? (err.message as StopReason)
            : null)

        if (reason === 'USER_PAUSED') {
          // Keep the partial temp file: the next start resumes from it.
          file.destroy()
          settle(() => resolve('USER_PAUSED'))
        } else if (reason === 'USER_CANCELED') {
          file.destroy()
          fs.unlink(tempFilePath, (): void => {})
          settle(() => resolve('USER_CANCELED'))
        } else if (isTransientError(err)) {
          // Keep the partial temp file so the retry continues where this one stopped.
          file.destroy()
          settle(() =>
            reject(
              err instanceof TransientDownloadError ? err : new TransientDownloadError(err.message)
            )
          )
        } else {
          file.destroy()
          fs.unlink(tempFilePath, (): void => {})
          settle(() => reject(err))
        }
      }

      const finalize = (): void => {
        activeStreams.delete(req.lectureId)
        try {
          const finalHash = hashStream.digest('hex')
          const blobPath = path.join(blobsDir, finalHash + fileExtension)

          if (checkBlobExists(finalHash) && fs.existsSync(blobPath)) {
            const tempStats = fs.statSync(tempFilePath)
            const existingBlobStats = fs.statSync(blobPath)

            if (existingBlobStats.nlink > 1) {
              addReclaimedBytes(tempStats.size)
            }
            fs.unlinkSync(tempFilePath)
          } else {
            fs.renameSync(tempFilePath, blobPath)
            const blobStats = fs.statSync(blobPath)
            insertBlob(finalHash, blobStats.size, fileExtension)
          }

          if (fs.existsSync(filePath)) {
            try {
              fs.rmSync(filePath, { recursive: true, force: true })
            } catch (rmErr: unknown) {
              console.error('Failed to remove existing destination:', rmErr)
            }
          }

          try {
            fs.linkSync(blobPath, filePath)
          } catch {
            console.warn('Hard link not supported on this volume. Falling back to file copy.')
            fs.copyFileSync(blobPath, filePath)
          }

          recordLectureLink(req.courseId, req.lectureId, finalHash)
          settle(() => resolve(filePath))
        } catch (err: unknown) {
          settle(() => reject(err instanceof Error ? err : new Error(String(err))))
        }
      }

      const attachStreamHandlers = (res: IncomingMessage, totalBytes: number): void => {
        const throttle = new ThrottleStream(req.maxKbps || 0)
        let lastSpeedTime = Date.now()
        let bytesInWindow = 0
        let displaySpeed = 0
        let lastIpcTime = 0
        let responseEnded = false

        throttle.on('data', (chunk: Buffer): void => {
          hashStream.update(chunk)
          downloadedBytes += chunk.length
          bytesInWindow += chunk.length

          const now = Date.now()
          if (now - lastSpeedTime >= 1000) {
            displaySpeed = (bytesInWindow / (now - lastSpeedTime)) * 1000
            bytesInWindow = 0
            lastSpeedTime = now
          }

          const isFinished = downloadedBytes === totalBytes
          if (now - lastIpcTime >= 250 || isFinished) {
            const percentage = totalBytes ? Math.round((downloadedBytes / totalBytes) * 100) : 0
            const mainWindow = BrowserWindow.getAllWindows()[0]
            if (mainWindow) {
              mainWindow.webContents.send('download-progress', {
                lectureId: req.lectureId,
                percentage,
                speed: displaySpeed
              })
            }
            lastIpcTime = now
          }
        })

        let encryptor: VaultEncryptStream | null = null

        teardown = (): void => {
          res.unpipe()
          throttle.unpipe()
          if (encryptor) encryptor.unpipe()
          throttle.destroy()
          if (encryptor) encryptor.destroy()
          res.destroy()
        }

        if (isVaultMode && vaultKey) {
          encryptor = new VaultEncryptStream(vaultKey)
          res.pipe(throttle).pipe(encryptor).pipe(file)
        } else {
          res.pipe(throttle).pipe(file)
        }

        res.on('end', (): void => {
          responseEnded = true
        })
        res.on('aborted', (): void =>
          fail(new TransientDownloadError('The connection closed before the file finished'))
        )
        res.on('error', (err: Error): void => fail(err))
        file.on('error', (err: Error): void => fail(err))

        file.on('finish', (): void => {
          if (settled) return
          // `finish` also fires when a stream is closed early; only a response that
          // reached its end with every promised byte counts as a finished file.
          const stop = interrupted()
          if (stop) {
            fail(new Error(stop))
            return
          }
          if (!responseEnded) {
            fail(new TransientDownloadError('The download stopped before the file was complete'))
            return
          }
          const declaredLength = parseInt(res.headers['content-length'] || '0', 10)
          if (declaredLength > 0 && downloadedBytes !== totalBytes) {
            fail(
              new TransientDownloadError(
                `The download ended early: ${downloadedBytes} of ${totalBytes} bytes arrived`
              )
            )
            return
          }
          finalize()
        })
      }

      const startRequest = (url: string, redirects: number): void => {
        const requestOptions = {
          agent: false,
          headers: downloadedBytes > 0 ? { Range: `bytes=${downloadedBytes}-` } : {}
        }

        const request = https.get(url, requestOptions, (res): void => {
          const status = res.statusCode ?? 0

          if (REDIRECT_STATUS.has(status) && res.headers.location) {
            res.resume()
            if (redirects >= MAX_REDIRECTS) {
              fail(new Error('The download server redirected too many times'))
              return
            }
            startRequest(new URL(res.headers.location, url).href, redirects + 1)
            return
          }

          if (status === 416 && downloadedBytes > 0) {
            // The saved partial file no longer matches the server: start it over once.
            res.resume()
            restartFromZero()
            startRequest(url, redirects + 1)
            return
          }

          if (status !== 200 && status !== 206) {
            res.resume()
            if (status === 403 || status === 410) {
              fail(
                new TransientDownloadError(
                  `The download server answered HTTP ${status} (the download link has probably expired)`,
                  true
                )
              )
            } else if (status === 429 || status >= 500) {
              fail(new TransientDownloadError(`The download server is busy (HTTP ${status})`))
            } else {
              fail(new Error(`The download server answered HTTP ${status}`))
            }
            return
          }

          const contentType = String(res.headers['content-type'] || '').toLowerCase()
          if (!expectsHtml && contentType.startsWith('text/html')) {
            res.resume()
            fail(new Error('The download server sent a web page instead of the file'))
            return
          }

          if (status === 200 && downloadedBytes > 0) {
            // The server ignored the Range header and is sending the whole file.
            restartFromZero()
          }

          const totalBytes = parseInt(res.headers['content-length'] || '0', 10) + downloadedBytes
          attachStreamHandlers(res, totalBytes)
        })

        // A connection that goes quiet is dropped and retried instead of hanging forever.
        request.setTimeout(STALL_TIMEOUT_MS, () => {
          request.destroy(
            new TransientDownloadError(
              `No data arrived for ${STALL_TIMEOUT_MS / 1000} seconds; the connection stalled`
            )
          )
        })
        request.on('error', (err: Error): void => fail(err))
        activeStreams.set(req.lectureId, { req: request, file, filePath: tempFilePath })
      }

      startRequest(startUrl, 0)
    })
  }

  // Asks Udemy for the lecture again, for a fresh link when the old one expired.
  const freshDownloadUrl = async (): Promise<string> => {
    const fresh = UdemyAssetResponseSchema.parse(await fetchLectureAsset(req, baseUrl, apiHeaders))
    if (!fresh.asset) throw new Error('No asset found for this lecture')
    const url = pickDownloadUrl(fresh.asset, req.videoQuality)
    if (!url) throw new Error('No download URL found for this asset. It might be DRM protected.')
    return url
  }

  let currentUrl = downloadUrl
  for (let transferAttempt = 1; ; transferAttempt++) {
    try {
      return await attemptTransfer(currentUrl)
    } catch (err: unknown) {
      if (!(err instanceof TransientDownloadError)) throw err
      if (transferAttempt >= maxAttempts) {
        // The partial file stays, so "Retry failed" later continues from it.
        throw new Error(`${err.message}. Gave up after ${transferAttempt} attempts.`)
      }

      console.warn(
        `Download attempt ${transferAttempt} of ${maxAttempts} failed for ${req.lectureId}: ${err.message}`
      )
      announceRetry(transferAttempt + 1)
      const stop = await waitOrStop(retryDelayMs(transferAttempt))
      if (stop === 'USER_CANCELED') fs.unlink(tempFilePath, (): void => {})
      if (stop) return stop

      if (err.refreshUrl) {
        try {
          currentUrl = await freshDownloadUrl()
        } catch (refreshErr: unknown) {
          console.warn(`Could not refresh the download link for ${req.lectureId}:`, refreshErr)
        }
      }
    }
  }
}

export function scanExistingDownloads(
  downloadPath: string,
  courseTitle: string
): Record<number, string> {
  const syncMap: Record<number, string> = {}

  const cleanCourse = courseTitle.replace(/[<>:"/\\|?*]+/g, '-').trim()
  const courseFullPath = path.join(downloadPath, cleanCourse)

  if (!fs.existsSync(courseFullPath)) {
    return syncMap
  }

  const chapters = fs.readdirSync(courseFullPath)
  for (const chapter of chapters) {
    const chapterPath = path.join(courseFullPath, chapter)
    if (fs.statSync(chapterPath).isDirectory()) {
      const files = fs.readdirSync(chapterPath)
      for (const file of files) {
        // Regex to look for "[ID_XXXXXX]" right before the file extension
        const match = file.match(/\[ID_(\d+)\]\.[^.]+$/)
        if (match) {
          const id = parseInt(match[1], 10)
          if (!isNaN(id)) {
            syncMap[id] = 'success'
          }
        }
      }
    }
  }

  return syncMap
}

export function cancelDownload(lectureId: number): boolean {
  canceledDownloads.add(lectureId)
  pausedDownloads.delete(lectureId)

  // The transfer's own error path closes the file and removes the temp file.
  const active = activeStreams.get(lectureId)
  if (active) {
    active.req.destroy(new Error('USER_CANCELED'))
    return true
  }
  return false
}

export function pauseDownload(lectureId: number): boolean {
  pausedDownloads.add(lectureId)

  // Closing the file here used to fire its `finish` event, which could save a
  // half-downloaded video as complete. The transfer's error path keeps the
  // partial temp file instead, so the next start resumes from it.
  const active = activeStreams.get(lectureId)
  if (active) {
    active.req.destroy(new Error('USER_PAUSED'))
  }
  return true
}

export function deleteLectureFile(
  downloadPath: string,
  courseTitle: string,
  lectureId: number
): boolean {
  const cleanCourse = courseTitle.replace(/[<>:"/\\|?*]+/g, '-').trim()
  const courseFullPath = path.join(downloadPath, cleanCourse)

  if (!fs.existsSync(courseFullPath)) return false

  // A lecture is its main file plus one `<name> [ID_n]_<locale>.vtt` per subtitle,
  // so every file carrying the lecture's ID tag goes, not just the first.
  const idTag = `[ID_${lectureId}]`
  let deleted = false

  const chapters = fs.readdirSync(courseFullPath)
  for (const chapter of chapters) {
    const chapterPath = path.join(courseFullPath, chapter)
    if (!fs.statSync(chapterPath).isDirectory()) continue

    for (const file of fs.readdirSync(chapterPath)) {
      if (!file.includes(idTag)) continue
      try {
        fs.unlinkSync(path.join(chapterPath, file))
        deleted = true
      } catch (err: unknown) {
        console.error(`Failed to delete ${file}:`, err)
      }
    }
  }
  return deleted
}
