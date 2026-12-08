import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { app, BrowserWindow, dialog, nativeTheme, protocol, session, shell } from 'electron'
import * as fs from 'fs-extra'
import * as os from 'os'
import * as path from 'path'
import { join } from 'path'
import { Readable } from 'stream'
import { Worker } from 'worker_threads'
import icon from '../../resources/icon.png?asset'
import {
  AppSettings,
  Course,
  CourseDetails,
  CourseVolumeMapping,
  CurriculumItem,
  DownloadedFile,
  DownloadRequest,
  IntegrityIssue,
  SearchResult,
  VolumeRow
} from '../preload/types/ipc-types'
import {
  databasePathFor,
  getAllVolumes,
  getBlobsForCourse,
  getCourseVolumeMappings,
  getStorageStats,
  initDb,
  moveDatabase,
  pinCourseToVolume,
  registerVolume,
  runGarbageCollector,
  unpinCourseFromVolume,
  setDatabaseDir,
  unregisterVolume
} from './database/db'
import { store } from './database/store'
import {
  cancelDownload,
  deleteLectureFile,
  pauseDownload,
  processDownload,
  scanExistingDownloads
} from './download'
import { initDownloadScheduler } from './network/scheduler'
import {
  handleSetProgressBar,
  handleSetRecentCourse,
  handleSetTrayTooltip,
  handleUpdateQueueMenu,
  setupOSIntegration
} from './os/os-integration'
import { handleSearchQuery, rebuildIndex } from './os/search-service'
import { getAuditStats, registerSecureIpc } from './security/audit'
import {
  decryptFileSync,
  decryptToken,
  encryptToken,
  getVaultKey,
  isFileEncrypted,
  VAULT_MAGIC_HEADER,
  VaultDecryptStream
} from './security/vault'
import { writeCourseInfo } from './course-info'
import { checkForUpdate } from './update-check'
import {
  fetchCourseCurriculum,
  fetchCourseDetails,
  fetchSubscribedCourses,
  sanitizeToken
} from './udemy'

/** Courses whose "Course info.html" was written this session. */
const courseInfoSaved = new Set<number>()
import { startVolumeWatcher } from './workers/volume-watcher'

export function getStoredToken(): string | undefined {
  const raw = store.get('udemy_token') as string | undefined
  if (!raw) return undefined
  const decrypted = decryptToken(raw)
  return sanitizeToken(decrypted)
}

export function setStoredToken(token: string): void {
  const sanitized = sanitizeToken(token)
  if (!sanitized) {
    store.delete('udemy_token')
  } else {
    store.set('udemy_token', encryptToken(sanitized))
  }
}

export async function syncTokenToSessionCookies(token: string, subdomain?: string): Promise<void> {
  const clean = sanitizeToken(token)
  if (!clean) return
  const domains = ['.udemy.com', 'www.udemy.com']
  if (subdomain) {
    domains.push(`${subdomain}.udemy.com`)
  }
  for (const domain of domains) {
    try {
      await session.defaultSession.cookies.set({
        url: domain.startsWith('.') ? `https://www${domain}` : `https://${domain}`,
        name: 'access_token',
        value: clean,
        domain: domain.startsWith('.') ? domain : undefined,
        path: '/',
        secure: true,
        httpOnly: true
      })
    } catch (e) {
      console.warn('Failed to set session cookie for domain:', domain, e)
    }
  }
}

export function getDefaultDownloadPath(): string {
  return path.join(app.getPath('downloads'), 'Udeler')
}

async function moveCourseFiles(
  courseId: number,
  courseTitle: string,
  sourceRoot: string,
  destRoot: string
): Promise<void> {
  const cleanCourseName = courseTitle.replace(/[<>:"/\\|?*]+/g, '-').trim()
  const sourceCourse = path.join(sourceRoot, cleanCourseName)
  const destCourse = path.join(destRoot, cleanCourseName)

  if (fs.existsSync(sourceCourse)) {
    try {
      await fs.move(sourceCourse, destCourse, { overwrite: true })
    } catch (err) {
      console.error('Failed to move course directory:', err)
    }
  }

  const blobsToMove = getBlobsForCourse(courseId)
  const sourceBlobsDir = path.join(sourceRoot, '.blobs')
  const destBlobsDir = path.join(destRoot, '.blobs')

  if (blobsToMove.length > 0 && fs.existsSync(sourceBlobsDir)) {
    await fs.ensureDir(destBlobsDir)
    for (const blob of blobsToMove) {
      const fileName = blob.hash + blob.ext
      const sourceBlob = path.join(sourceBlobsDir, fileName)
      const destBlob = path.join(destBlobsDir, fileName)

      if (fs.existsSync(sourceBlob)) {
        try {
          await fs.move(sourceBlob, destBlob, { overwrite: true })
        } catch (err) {
          console.error(`Failed to move blob ${fileName}:`, err)
        }
      }
    }
  }
}

// --- GLOBAL ERROR LOGGER ---
const debugLogs: string[] = []
const originalConsoleError = console.error
console.error = (...args) => {
  const timestamp = new Date().toISOString()
  const message = args
    .map((a) =>
      typeof a === 'object' && a !== null
        ? JSON.stringify(a, Object.getOwnPropertyNames(a))
        : String(a)
    )
    .join(' ')
  debugLogs.push(`[ERROR] [${timestamp}] ${message}`)
  originalConsoleError(...args)
}

process.on('uncaughtException', (error) => {
  console.error('UncaughtException:', error)
})
process.on('unhandledRejection', (reason) => {
  console.error('UnhandledRejection:', reason)
})

let mainWindow: BrowserWindow | null = null
let isQuitting = false

/** Windows 11 22H2 (build 22621) and later draw the Mica backdrop behind the window. */
const supportsMica =
  process.platform === 'win32' && Number(os.release().split('.')[2] ?? 0) >= 22621

/** On Windows the app draws its own title bar; Windows keeps only its caption buttons. */
const customTitleBar = process.platform === 'win32'
const TITLE_BAR_HEIGHT = 40

/** The caption buttons sit on the window ground: clear over Mica, else the app's shell colour. */
function titleBarOverlay(theme: unknown): { color: string; symbolColor: string; height: number } {
  const light = theme === 'light'
  return {
    color: supportsMica ? '#00000000' : light ? '#eef1f6' : '#1c1c20',
    symbolColor: light ? '#1a1a1a' : '#ffffff',
    height: TITLE_BAR_HEIGHT
  }
}

/** Mica, the caption buttons and menus follow the app's own light or dark choice, not the system's. */
function applyNativeTheme(theme: unknown): void {
  nativeTheme.themeSource = theme === 'light' ? 'light' : 'dark'
  if (customTitleBar && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitleBarOverlay(titleBarOverlay(theme))
  }
}

/** How often a running app looks for a newer release, after its first look at start. */
const UPDATE_CHECK_EVERY_MS = 6 * 60 * 60 * 1000
let updateTimer: NodeJS.Timeout | null = null

/** Looks for a newer release shortly after start and every few hours, unless switched off. */
function scheduleUpdateChecks(): void {
  if (updateTimer) return
  const run = async (): Promise<void> => {
    const settings = store.get('app_settings') as AppSettings | undefined
    if (settings?.checkUpdates === false) return
    const info = await checkForUpdate()
    if (info.available && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-available', info)
    }
  }
  setTimeout(run, 5000)
  updateTimer = setInterval(run, UPDATE_CHECK_EVERY_MS)
}

function createWindow(): void {
  applyNativeTheme(store.get('theme'))
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    icon: icon,
    ...(process.platform === 'linux' ? { icon } : {}),
    // With Mica the page paints no window background of its own: the sidebar
    // shows the backdrop and the content panel stays opaque.
    ...(supportsMica ? { backgroundMaterial: 'mica', backgroundColor: '#00000000' } : {}),
    ...(customTitleBar
      ? { titleBarStyle: 'hidden', titleBarOverlay: titleBarOverlay(store.get('theme')) }
      : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow!.maximize()
    mainWindow!.show()
    scheduleUpdateChecks()
  })

  mainWindow.on('close', (event) => {
    const settings = store.get('app_settings') as AppSettings | undefined

    if (!isQuitting && settings?.closeToTray) {
      event.preventDefault()
      mainWindow?.hide()
    }
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  setupOSIntegration(mainWindow, icon)
  initDownloadScheduler(mainWindow, store)

  // The page learns from its own address whether the backdrop is there and
  // whether it draws the title bar.
  const query: Record<string, string> = {}
  if (supportsMica) query.mica = '1'
  if (customTitleBar) query.titlebar = '1'
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    const url = new URL(process.env['ELECTRON_RENDERER_URL'])
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
    mainWindow.loadURL(url.toString())
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'), { query })
  }

  startVolumeWatcher(mainWindow)
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.udeler.origin')
  // The library databases live with the app's data on the system drive, never in the
  // downloads folder, which holds only the user's courses.
  setDatabaseDir(path.join(app.getPath('userData'), 'library'))

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    console.warn(
      `[SECURITY] Blocked permission request for '${permission}' from ${webContents.getURL()}`
    )
    callback(false)
  })

  registerSecureIpc('get-security-audit-stats', () => {
    return getAuditStats()
  })

  registerSecureIpc('check-for-updates', () => checkForUpdate())

  registerSecureIpc('export-debug-logs', async (): Promise<boolean> => {
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Save Debug Logs',
      defaultPath: 'udeler-debug-logs.txt',
      filters: [{ name: 'Text Files', extensions: ['txt'] }]
    })

    if (!canceled && filePath) {
      const header = `=== Udeler Origin Diagnostic Logs ===\nGenerated: ${new Date().toISOString()}\n\n`
      const logContent =
        debugLogs.length > 0 ? debugLogs.join('\n') : 'No backend errors recorded in this session.'

      fs.writeFileSync(filePath, header + logContent, 'utf-8')
      return true
    }
    return false
  })

  registerSecureIpc('store-get', (_event, key: string): unknown => {
    if (key === 'udemy_token') {
      return getStoredToken()
    }
    return store.get(key)
  })

  registerSecureIpc('store-set', async (_event, key: string, value: unknown): Promise<void> => {
    if (key === 'udemy_token' && typeof value === 'string') {
      setStoredToken(value)
      const subdomain = store.get('udemy_subdomain') as string | undefined
      await syncTokenToSessionCookies(value, subdomain)
    } else {
      store.set(key, value)
    }
    if (key === 'theme') applyNativeTheme(value)
    if (key === 'app_settings') {
      const s = value as AppSettings
      if (s.downloadPath) {
        fs.ensureDirSync(s.downloadPath)
        initDb(s.downloadPath)
      }
    }
  })

  registerSecureIpc('store-delete', (_event, key: string): void => {
    store.delete(key)
  })

  registerSecureIpc('get-storage-stats', (): number => {
    return getStorageStats()
  })

  registerSecureIpc(
    'run-garbage-collector',
    async (): Promise<{ purgedCount: number; freedBytes: number; newTotalReclaimed: number }> => {
      const settings = store.get('app_settings') as AppSettings | undefined
      if (!settings || !settings.downloadPath)
        return { purgedCount: 0, freedBytes: 0, newTotalReclaimed: 0 }
      return runGarbageCollector(settings.downloadPath)
    }
  )

  registerSecureIpc('get-default-download-path', (): string => {
    return getDefaultDownloadPath()
  })

  registerSecureIpc('fetch-courses', async (event): Promise<Course[]> => {
    const token = getStoredToken()
    const subdomain = store.get('udemy_subdomain') as string | undefined
    if (!token) throw new Error('No token found')

    await syncTokenToSessionCookies(token, subdomain)
    // Each page of courses is reported to the window, so a long list shows it is loading.
    const rawCourses = await fetchSubscribedCourses(token, subdomain, (progress) => {
      if (!event.sender.isDestroyed()) event.sender.send('courses-progress', progress)
    })

    return rawCourses.map((c) => ({ ...c, image_480x270: c.image_480x270 || '' }))
  })

  registerSecureIpc(
    'fetch-curriculum',
    async (_event, courseId: number): Promise<CurriculumItem[]> => {
      const token = getStoredToken()
      const subdomain = store.get('udemy_subdomain') as string | undefined
      if (!token) throw new Error('No token found')

      await syncTokenToSessionCookies(token, subdomain)
      const rawItems = await fetchCourseCurriculum(token, courseId, subdomain)

      return rawItems.map((item): CurriculumItem => {
        const mappedItem: CurriculumItem = {
          id: item.id,
          title: item.title,
          _class: item._class as 'chapter' | 'lecture' | 'quiz' | 'practice'
        }

        // Udemy's own number: "Section 3", lecture "42.", "Quiz 2".
        if (typeof item.object_index === 'number' && item.object_index > 0) {
          mappedItem.object_index = item.object_index
        }

        if (item.asset && item.asset.asset_type) {
          mappedItem.asset = {
            asset_type: item.asset.asset_type,
            time_estimation: item.asset.time_estimation ?? undefined
          }
        }

        return mappedItem
      })
    }
  )

  registerSecureIpc('select-folder', async (): Promise<string | null> => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: 'Select Download Folder'
    })

    if (!canceled && filePaths.length > 0) {
      return filePaths[0]
    }
    return null
  })

  registerSecureIpc('get-volume-mappings', (): Record<number, CourseVolumeMapping> => {
    return getCourseVolumeMappings()
  })

  registerSecureIpc('register-volume', async (): Promise<string | null> => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: 'Select External Drive or NAS Folder'
    })
    if (!canceled && filePaths.length > 0) {
      const rootPath = filePaths[0]
      const driveName = path.basename(rootPath) || rootPath
      const volumeId = crypto.randomUUID()
      registerVolume(volumeId, driveName, rootPath)
      return volumeId
    }
    return null
  })

  registerSecureIpc('get-all-volumes', (): VolumeRow[] => {
    return getAllVolumes()
  })

  registerSecureIpc(
    'pin-course',
    async (
      _event,
      courseId: number,
      courseTitle: string,
      volumeId: string,
      shouldMove: boolean
    ): Promise<boolean> => {
      if (shouldMove) {
        const settings = store.get('app_settings') as AppSettings | undefined
        const allVolumes = getAllVolumes()
        const targetVol = allVolumes.find((v) => v.id === volumeId)

        if (settings?.downloadPath && targetVol?.root_path && targetVol.is_available === 1) {
          await moveCourseFiles(courseId, courseTitle, settings.downloadPath, targetVol.root_path)
        }
      }

      pinCourseToVolume(courseId, volumeId)
      return true
    }
  )

  registerSecureIpc(
    'unpin-course',
    async (
      _event,
      courseId: number,
      courseTitle: string,
      shouldMove: boolean
    ): Promise<boolean> => {
      const volumeMappings = getCourseVolumeMappings()
      const mapping = volumeMappings[courseId]
      if (!mapping) return false

      const volumeId = mapping.volumeId

      if (shouldMove && mapping.isAvailable) {
        const settings = store.get('app_settings') as AppSettings | undefined
        if (settings?.downloadPath && mapping.rootPath) {
          await moveCourseFiles(courseId, courseTitle, mapping.rootPath, settings.downloadPath)
        }
      }

      unpinCourseFromVolume(courseId)

      const updatedMappings = getCourseVolumeMappings()
      const isVolumeStillUsed = Object.values(updatedMappings).some((m) => m.volumeId === volumeId)

      if (!isVolumeStillUsed) {
        unregisterVolume(volumeId)
      }

      return true
    }
  )

  registerSecureIpc(
    'start-download',
    async (
      _event,
      req: Omit<
        DownloadRequest,
        | 'token'
        | 'downloadPath'
        | 'videoQuality'
        | 'skipAttachments'
        | 'skipSubtitles'
        | 'subtitleLanguages'
        | 'autoRetry'
      >
    ): Promise<string> => {
      const token = getStoredToken()
      const subdomain = store.get('udemy_subdomain') as string | undefined
      const settings = store.get('app_settings') as AppSettings | undefined

      if (!token) throw new Error('No token found')
      if (!settings || !settings.downloadPath) throw new Error('No download path set in settings!')

      await syncTokenToSessionCookies(token, subdomain)

      const volumeMappings = getCourseVolumeMappings()
      const courseVolume = volumeMappings[req.courseId]
      let finalDownloadPath = settings.downloadPath

      if (courseVolume) {
        if (!courseVolume.isAvailable) throw new Error('Target drive is currently offline')
        finalDownloadPath = courseVolume.rootPath
      }

      const fullRequest: DownloadRequest = {
        ...req,
        token,
        subdomain,
        downloadPath: finalDownloadPath,
        videoQuality: settings.videoQuality || 'Auto',
        skipAttachments: settings.skipAttachments ?? false,
        skipSubtitles: settings.skipSubtitles ?? false,
        subtitleLanguages: settings.subtitleLanguages ?? [],
        autoRetry: settings.autoRetry ?? false,
        maxKbps: settings.maxKbps || 0
      }

      // The first lecture of a course in this session also saves the course's
      // description page beside its sections. Never blocks or fails the download.
      if (!courseInfoSaved.has(req.courseId)) {
        courseInfoSaved.add(req.courseId)
        const courseDir = path.join(
          finalDownloadPath,
          req.courseTitle.replace(/[<>:"/\\|?*]+/g, '-').trim()
        )
        fetchCourseDetails(token, req.courseId, subdomain)
          .then((details) =>
            writeCourseInfo(courseDir, details, settings.vaultMode ? getVaultKey() : null)
          )
          .catch((err: unknown) => {
            courseInfoSaved.delete(req.courseId)
            console.warn(`Could not save the course info page for ${req.courseId}:`, err)
          })
      }

      return await processDownload(fullRequest)
    }
  )

  registerSecureIpc(
    'fetch-course-details',
    async (_event, courseId: number): Promise<CourseDetails> => {
      const token = getStoredToken()
      const subdomain = store.get('udemy_subdomain') as string | undefined
      if (!token) throw new Error('No token found')
      return fetchCourseDetails(token, courseId, subdomain)
    }
  )

  registerSecureIpc('get-all-downloads', async (): Promise<DownloadedFile[]> => {
    const settings = store.get('app_settings') as AppSettings | undefined
    if (!settings || !settings.downloadPath) return []

    const cachedDownloads = (store.get('cached_downloads') || []) as DownloadedFile[]
    const newDownloads: DownloadedFile[] = []

    const allVolumes = getAllVolumes()
    const volumeMappings = getCourseVolumeMappings()

    const activePinnedVolumeIds = new Set(Object.values(volumeMappings).map((m) => m.volumeId))

    const offlineVolumeIds = new Set<string>()

    for (const vol of allVolumes) {
      if (vol.is_available === 0 && activePinnedVolumeIds.has(vol.id)) {
        offlineVolumeIds.add(vol.id)
      }
    }

    const scanDrive = (basePath: string, volId: string, volName: string): void => {
      if (!fs.existsSync(basePath)) return

      const courses = fs.readdirSync(basePath)
      for (const course of courses) {
        if (course.startsWith('.')) continue

        const coursePath = path.join(basePath, course)
        if (!fs.statSync(coursePath).isDirectory()) continue

        const chapters = fs.readdirSync(coursePath)
        for (const chapter of chapters) {
          const chapterPath = path.join(coursePath, chapter)
          if (!fs.statSync(chapterPath).isDirectory()) continue

          const files = fs.readdirSync(chapterPath)
          const vttFiles = files.filter((f: string) => f.endsWith('.vtt'))

          for (const file of files) {
            if (file.endsWith('.vtt')) continue
            const filePath = path.join(chapterPath, file)
            const type = file.endsWith('.mp4')
              ? 'Video'
              : file.endsWith('.html')
                ? 'Article'
                : 'File'
            const stat = fs.statSync(filePath)
            const sizeMB = Math.round(stat.size / (1024 * 1024))

            const item: DownloadedFile = {
              course,
              chapter,
              file,
              path: filePath,
              type: type as 'Video' | 'Article' | 'File',
              size: sizeMB,
              volumeId: volId,
              volumeName: volName,
              isOffline: false
            }

            if (type === 'Video') {
              const baseName = file.replace('.mp4', '')
              item.subtitles = vttFiles
                .filter((vtt: string) => vtt.startsWith(baseName))
                .map((vtt: string) => {
                  let label = vtt.replace(baseName + '_', '').replace('.vtt', '')
                  label = label.replace('.autogenerated', ' (Auto)')
                  if (label === vtt.replace('.vtt', '')) label = 'English (Auto)'

                  let srcLang = 'en'
                  const lower = label.toLowerCase()
                  if (lower.includes('es_') || lower.includes('spanish')) srcLang = 'es'
                  else if (lower.includes('pt_') || lower.includes('portuguese')) srcLang = 'pt'
                  else if (lower.includes('fr_') || lower.includes('french')) srcLang = 'fr'
                  else if (lower.includes('de_') || lower.includes('german')) srcLang = 'de'
                  else if (lower.includes('it_') || lower.includes('italian')) srcLang = 'it'
                  else if (lower.includes('ja_') || lower.includes('japanese')) srcLang = 'ja'
                  else if (lower.includes('zh_') || lower.includes('chinese')) srcLang = 'zh'
                  else if (lower.includes('ar_') || lower.includes('arabic')) srcLang = 'ar'
                  else {
                    const match = label.match(/^([a-zA-Z]{2})[_-]/)
                    if (match) srcLang = match[1].toLowerCase()
                  }

                  const vttPath = path.join(chapterPath, vtt)
                  let vttContent = ''

                  if (isFileEncrypted(vttPath)) {
                    const vaultKey = getVaultKey()
                    if (vaultKey) {
                      try {
                        const decrypted: Buffer = decryptFileSync(vttPath, vaultKey)
                        vttContent = decrypted.toString('utf8')
                      } catch (err: unknown) {
                        console.error('Failed to decrypt VTT:', err)
                        return { label, srcLang, path: '' }
                      }
                    }
                  } else {
                    vttContent = fs.readFileSync(vttPath, 'utf8')
                  }

                  vttContent = vttContent.replace(/^\uFEFF/, '').trim()
                  if (!vttContent.startsWith('WEBVTT')) {
                    vttContent = 'WEBVTT\n\n' + vttContent
                  }

                  const base64Vtt = Buffer.from(vttContent).toString('base64')
                  const dataUri = `data:text/vtt;charset=utf-8;base64,${base64Vtt}`
                  return { label, srcLang, path: dataUri }
                })
            }
            newDownloads.push(item)
          }
        }
      }
    }

    scanDrive(settings.downloadPath, 'default', `Local Drive (${settings.downloadPath})`)

    for (const vol of allVolumes) {
      if (vol.is_available === 1 && vol.root_path && activePinnedVolumeIds.has(vol.id)) {
        scanDrive(vol.root_path, vol.id, `${vol.name} (${vol.root_path})`)
      }
    }

    for (const cached of cachedDownloads) {
      if (cached.volumeId && offlineVolumeIds.has(cached.volumeId)) {
        newDownloads.push({ ...cached, isOffline: true })
      }
    }

    store.set('cached_downloads', newDownloads)

    return newDownloads
  })

  registerSecureIpc(
    'check-local-downloads',
    async (_event, courseTitle: string): Promise<Record<number, string>> => {
      const settings = store.get('app_settings') as AppSettings | undefined
      if (!settings || !settings.downloadPath) return {}

      const basePaths = new Set<string>()
      basePaths.add(settings.downloadPath)

      const volumeMappings = getCourseVolumeMappings()
      for (const mapping of Object.values(volumeMappings)) {
        if (mapping.isAvailable && mapping.rootPath) {
          basePaths.add(mapping.rootPath)
        }
      }

      let combinedMap: Record<number, string> = {}
      for (const basePath of basePaths) {
        const map = scanExistingDownloads(basePath, courseTitle)
        combinedMap = { ...combinedMap, ...map }
      }
      return combinedMap
    }
  )

  registerSecureIpc(
    'delete-course-folder',
    async (_event, courseTitle: string): Promise<boolean> => {
      const settings = store.get('app_settings') as AppSettings | undefined
      if (!settings || !settings.downloadPath) throw new Error('No download path found')

      const cleanCourseName = courseTitle.replace(/[<>:"/\\|?*]+/g, '-').trim()
      let deleted = false

      const basePaths = new Set<string>()
      basePaths.add(settings.downloadPath)

      const volumeMappings = getCourseVolumeMappings()
      for (const mapping of Object.values(volumeMappings)) {
        if (mapping.isAvailable && mapping.rootPath) {
          basePaths.add(mapping.rootPath)
        }
      }

      for (const basePath of basePaths) {
        const courseFolder = path.join(basePath, cleanCourseName)
        if (fs.existsSync(courseFolder)) {
          await fs.remove(courseFolder)
          deleted = true
        }
        runGarbageCollector(basePath)
      }

      return deleted
    }
  )

  registerSecureIpc('delete-all-downloads', async (): Promise<boolean> => {
    let hasError = false
    const settings = store.get('app_settings') as AppSettings | undefined

    const basePaths = new Set<string>()
    if (settings?.downloadPath) {
      basePaths.add(settings.downloadPath)
    }

    try {
      const dbVolumes = getAllVolumes()
      for (const vol of dbVolumes) {
        if (vol.root_path) {
          basePaths.add(vol.root_path)
        }
      }
    } catch (err: unknown) {
      console.error('Failed to retrieve volume roots from database:', err)
      hasError = true
    }

    const cachedDownloads = (store.get('cached_downloads') || []) as DownloadedFile[]
    const cachedCourses = (store.get('cached_courses') || []) as Course[]
    const sanitizeName = (name: string): string => name.replace(/[<>:"/\\|?*]+/g, '-').trim()

    const allowedDirs = new Set<string>([
      ...cachedDownloads.map((d) => d.course).filter((c): c is string => Boolean(c)),
      ...cachedCourses.map((c) => sanitizeName(c.title)).filter(Boolean)
    ])

    for (const basePath of basePaths) {
      if (!(await fs.pathExists(basePath))) continue

      try {
        const entries = await fs.readdir(basePath)
        for (const entry of entries) {
          if (entry.startsWith('.') || !allowedDirs.has(entry)) continue

          const fullPath = path.join(basePath, entry)
          try {
            const stat = await fs.stat(fullPath)
            if (stat.isDirectory()) {
              await fs.remove(fullPath)
            }
          } catch (err: unknown) {
            console.error(`Failed to delete course directory ${fullPath}:`, err)
            hasError = true
          }
        }

        runGarbageCollector(basePath)
      } catch (err: unknown) {
        console.error(`Failed reading base directory ${basePath}:`, err)
        hasError = true
      }
    }

    return !hasError
  })

  registerSecureIpc('cancel-download', async (_event, lectureId: number): Promise<boolean> => {
    return cancelDownload(lectureId)
  })

  registerSecureIpc('pause-download', (_event, lectureId: number): boolean => {
    return pauseDownload(lectureId)
  })

  registerSecureIpc(
    'moveDownloadsFolder',
    async (_event, oldPath: string, newPath: string): Promise<boolean> => {
      try {
        if (await fs.pathExists(oldPath)) {
          await fs.move(oldPath, newPath, { overwrite: true })
          // The folder's database goes with it, so its record of the files stays valid.
          moveDatabase(oldPath, newPath)
        }
        return true
      } catch (error) {
        console.error('Failed to move directory:', error)
        throw error
      }
    }
  )

  protocol.handle('local', async (request: Request): Promise<Response> => {
    const url = request.url.slice('local://'.length)
    const decodedPath = decodeURIComponent(url)

    if (!fs.existsSync(decodedPath)) {
      return new Response(null, { status: 404, statusText: 'File not found' })
    }

    let contentType = 'video/mp4'
    if (decodedPath.endsWith('.html')) contentType = 'text/html'
    else if (decodedPath.endsWith('.vtt')) contentType = 'text/vtt'

    const stat = fs.statSync(decodedPath)
    let fileSize = stat.size

    if (isFileEncrypted(decodedPath)) {
      const vaultKey = getVaultKey()
      if (!vaultKey) {
        return new Response('Vault Key Unavailable', { status: 403 })
      }

      if (decodedPath.endsWith('.vtt') || decodedPath.endsWith('.html')) {
        try {
          const decryptedBuffer = decryptFileSync(decodedPath, vaultKey)
          const webSafeBuffer = new Uint8Array(decryptedBuffer)

          return new Response(webSafeBuffer, {
            headers: {
              'Content-Type': contentType === 'text/vtt' ? 'text/vtt; charset=utf-8' : contentType,
              'Access-Control-Allow-Origin': '*',
              'Cache-Control': 'no-store'
            }
          })
        } catch {
          return new Response('Decryption failed', { status: 500 })
        }
      }

      fileSize = fileSize - VAULT_MAGIC_HEADER.length - 16 - 16
      const fileStream = fs.createReadStream(decodedPath)
      const decryptor = new VaultDecryptStream(vaultKey)
      fileStream.pipe(decryptor)

      fileStream.on('error', () => decryptor.destroy())
      decryptor.on('error', () => {})

      const webStream = Readable.toWeb(decryptor) as ReadableStream<Uint8Array>

      return new Response(webStream, {
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'no-store',
          'Content-Length': fileSize.toString(),
          'Accept-Ranges': 'none'
        }
      })
    }

    const fileStream = fs.createReadStream(decodedPath)
    return new Response(Readable.toWeb(fileStream) as ReadableStream<Uint8Array>, {
      headers: {
        'Content-Type': contentType,
        'Content-Length': fileSize.toString(),
        'Accept-Ranges': 'none'
      }
    })
  })

  registerSecureIpc(
    'delete-lecture',
    async (_event, courseTitle: string, lectureId: number): Promise<boolean> => {
      const settings = store.get('app_settings') as AppSettings | undefined
      if (!settings || !settings.downloadPath) return false

      const basePaths = new Set<string>()
      basePaths.add(settings.downloadPath)

      const volumeMappings = getCourseVolumeMappings()
      for (const mapping of Object.values(volumeMappings)) {
        if (mapping.isAvailable && mapping.rootPath) {
          basePaths.add(mapping.rootPath)
        }
      }

      let deleted = false
      for (const basePath of basePaths) {
        if (deleteLectureFile(basePath, courseTitle, lectureId)) {
          deleted = true
        }

        runGarbageCollector(basePath)
      }

      return deleted
    }
  )

  registerSecureIpc('delete-file-by-path', async (_event, filePath: string): Promise<boolean> => {
    const settings = store.get('app_settings') as AppSettings | undefined

    const basePaths = new Set<string>()
    if (settings?.downloadPath) basePaths.add(settings.downloadPath)

    const volumeMappings = getCourseVolumeMappings()
    for (const mapping of Object.values(volumeMappings)) {
      if (mapping.isAvailable && mapping.rootPath) {
        basePaths.add(mapping.rootPath)
      }
    }

    if (basePaths.size === 0) return false

    const resolvedTarget = path.resolve(filePath)
    const isWithinAllowedBase = Array.from(basePaths).some((basePath) => {
      const resolvedBase = path.resolve(basePath)
      const relative = path.relative(resolvedBase, resolvedTarget)
      return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
    })

    if (!isWithinAllowedBase) {
      console.warn(
        `[SECURITY] Blocked delete-file-by-path outside allowed roots: ${resolvedTarget}`
      )
      return false
    }

    if (fs.existsSync(resolvedTarget)) {
      fs.unlinkSync(resolvedTarget)

      for (const basePath of basePaths) {
        runGarbageCollector(basePath)
      }

      return true
    }
    return false
  })

  registerSecureIpc('login-udemy', async (_event, subdomain?: string): Promise<string | null> => {
    return new Promise((resolve) => {
      const targetUrl = subdomain
        ? `https://${subdomain}.udemy.com`
        : 'https://www.udemy.com/join/login-popup/'

      const loginWindow = new BrowserWindow({
        width: 600,
        height: 750,
        title: subdomain ? `Sign in to Udemy Business (${subdomain})` : 'Sign in to Udemy',
        autoHideMenuBar: true,
        alwaysOnTop: true,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true
        }
      })

      loginWindow.loadURL(targetUrl)

      const checkCookies = async (): Promise<void> => {
        try {
          let cookies = await loginWindow.webContents.session.cookies.get({
            url: targetUrl,
            name: 'access_token'
          })

          if (!cookies || cookies.length === 0) {
            cookies = await loginWindow.webContents.session.cookies.get({
              domain: '.udemy.com',
              name: 'access_token'
            })
          }

          if (cookies && cookies.length > 0) {
            const token = cookies[0].value

            setStoredToken(token)
            if (subdomain) {
              store.set('udemy_subdomain', subdomain)
            } else {
              store.delete('udemy_subdomain')
            }
            await syncTokenToSessionCookies(token, subdomain)

            clearInterval(cookieInterval)
            loginWindow.close()
            resolve(token)
          }
        } catch (error) {
          console.error('Failed to read cookies:', error)
        }
      }

      const cookieInterval = setInterval(checkCookies, 1500)

      loginWindow.on('closed', () => {
        clearInterval(cookieInterval)
        resolve(null)
      })
    })
  })

  registerSecureIpc('os-set-progress', (_event, progress: number): boolean => {
    if (mainWindow) handleSetProgressBar(mainWindow, progress)
    return true
  })

  registerSecureIpc('os-set-tray-tooltip', (_event, text: string): boolean => {
    handleSetTrayTooltip(text)
    return true
  })

  registerSecureIpc(
    'os-set-recent-course',
    (_event, payload: { title: string; id: number }): boolean => {
      handleSetRecentCourse(payload)
      return true
    }
  )

  registerSecureIpc('os-hide-to-tray', (): boolean => {
    if (mainWindow) mainWindow.hide()
    return true
  })

  registerSecureIpc(
    'os-update-queue-menu',
    (_event, status: 'idle' | 'running' | 'paused'): boolean => {
      handleUpdateQueueMenu(status)
      return true
    }
  )

  registerSecureIpc('os-show-item-in-folder', (_event, filePath: string): void => {
    shell.showItemInFolder(filePath)
  })

  registerSecureIpc('search-index', (_event, query: string): SearchResult[] => {
    return handleSearchQuery(query)
  })

  registerSecureIpc('rebuild-search-index', async (): Promise<boolean> => {
    return await rebuildIndex(store)
  })

  registerSecureIpc('start-integrity-scan', async (event): Promise<IntegrityIssue[]> => {
    const settings = store.get('app_settings') as AppSettings | undefined
    if (!settings?.downloadPath) return []

    const vaultKey = getVaultKey()

    return new Promise((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, 'integrity-worker.js'), {
        workerData: {
          downloadPath: settings.downloadPath,
          dbPath: databasePathFor(settings.downloadPath),
          vaultKey: vaultKey
        }
      })

      worker.on('message', (msg) => {
        if (msg.type === 'progress') {
          event.sender.send('integrity-progress', msg.data)
        } else if (msg.type === 'done') {
          resolve(msg.issues)
        } else if (msg.type === 'error') {
          reject(new Error(msg.error))
        }
      })

      worker.on('error', reject)
      worker.on('exit', (code) => {
        if (code !== 0) reject(new Error(`Worker stopped with exit code ${code}`))
      })
    })
  })

  const defaultPath = getDefaultDownloadPath()
  const defaultSettings: AppSettings = {
    downloadPath: defaultPath,
    videoQuality: 'Auto',
    skipAttachments: false,
    skipSubtitles: false,
    subtitleLanguages: [],
    autoRetry: false,
    maxKbps: 0,
    scheduleEnabled: false,
    scheduleStart: '01:00',
    scheduleEnd: '06:00',
    closeToTray: false,
    vaultMode: false,
    checkUpdates: true
  }

  let settings = store.get('app_settings') as AppSettings | undefined
  if (!settings) {
    store.set('app_settings', defaultSettings)
    settings = defaultSettings
  } else if (!settings.downloadPath) {
    settings = { ...defaultSettings, ...settings, downloadPath: defaultPath }
    store.set('app_settings', settings)
  }

  if (settings.downloadPath) {
    try {
      fs.ensureDirSync(settings.downloadPath)
      initDb(settings.downloadPath)
    } catch (dirErr) {
      console.error('Failed to initialize default download path:', dirErr)
    }
  }

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  isQuitting = true
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
