import { LibraryHealthPanel } from '@renderer/components/LibraryHealthPanel'
import { Dialog } from '@renderer/components/ui/Dialog'
import { Icon, Spinner } from '@renderer/components/ui/Icon'
import { useDownload } from '@renderer/contexts/DownloadContext'
import { useI18n } from '@renderer/contexts/I18nContext'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Course,
  CourseVolumeMapping,
  DownloadedFile,
  GroupedVolume,
  RawVolume,
  VolumeRow,
  WatchProgress,
  WatchProgressControls
} from 'src/preload/types/ipc-types'

/** "Section 2" before "Section 10", "9 - x" before "10 - y". */
const naturalOrder = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

const lectureIdOf = (file: DownloadedFile): number | null => {
  const match = file.file.match(/\[ID_(\d+)\]/)
  return match ? parseInt(match[1], 10) : null
}

/** "07 - Title (7m) [ID_123].mp4" reads as "07 - Title". */
const displayName = (file: string): string =>
  file
    .replace(/\.[^.]+$/, '')
    .replace(/\s*\[ID_\d+\]/, '')
    .replace(/\s*\(\d+m\)$/, '')
    .trim()

const isPlayable = (f: DownloadedFile): boolean => f.type === 'Video' || f.type === 'Article'

function useWatchProgress(
  lectureId: number | null,
  videoRef: React.RefObject<HTMLVideoElement | null>
): WatchProgressControls {
  const lastSavedTime = useRef<number>(0)

  useEffect(() => {
    const videoElement = videoRef.current
    if (!videoElement || !lectureId) return

    const loadProgress = async (): Promise<void> => {
      const progress = (await window.api.invoke('store-get', `watch_progress.${lectureId}`)) as
        WatchProgress | undefined
      if (progress && !progress.isCompleted && videoRef.current) {
        videoRef.current.currentTime = progress.currentTime
        lastSavedTime.current = progress.currentTime
      }
    }
    loadProgress()
  }, [lectureId, videoRef])

  const handleTimeUpdate = async (): Promise<void> => {
    const videoElement = videoRef.current
    if (!videoElement || !lectureId) return
    const currentTime = videoElement.currentTime
    const duration = videoElement.duration
    if (!duration || isNaN(duration)) return

    if (Math.abs(currentTime - lastSavedTime.current) > 5) {
      lastSavedTime.current = currentTime
      const isCompleted = currentTime / duration > 0.95
      await window.api.invoke('store-set', `watch_progress.${lectureId}`, {
        currentTime,
        duration,
        isCompleted
      })
    }
  }

  const forceSave = async (): Promise<void> => {
    const videoElement = videoRef.current
    if (!videoElement || !lectureId || isNaN(videoElement.duration)) return
    const isCompleted = videoElement.currentTime / videoElement.duration > 0.95
    await window.api.invoke('store-set', `watch_progress.${lectureId}`, {
      currentTime: videoElement.currentTime,
      duration: videoElement.duration,
      isCompleted
    })
  }

  return { handleTimeUpdate, forceSave }
}

interface LibraryTabProps {
  playMediaItem?: DownloadedFile | null
  onMediaHandled?: () => void
  searchLectureId?: number | null
  onSearchHandled?: () => void
}

export const LibraryTab: React.FC<LibraryTabProps> = ({
  playMediaItem,
  onMediaHandled,
  searchLectureId,
  onSearchHandled
}) => {
  const { setDownloadProgress } = useDownload()
  const { t } = useI18n()
  const l = t.views.library

  const [downloadedFiles, setDownloadedFiles] = useState<DownloadedFile[]>([])
  const [watchProgressMap, setWatchProgressMap] = useState<Record<number, WatchProgress>>({})
  const [isScanning, setIsScanning] = useState(true)
  const [selectedMedia, setSelectedMedia] = useState<DownloadedFile | null>(null)
  const [posterUrl, setPosterUrl] = useState<string | undefined>(undefined)
  const videoRef = useRef<HTMLVideoElement>(null)

  const selectedLectureId = selectedMedia ? lectureIdOf(selectedMedia) : null
  const { handleTimeUpdate, forceSave } = useWatchProgress(selectedLectureId, videoRef)

  const [isHealthOpen, setIsHealthOpen] = useState<boolean>(false)
  const [isDeleteAllModalOpen, setIsDeleteAllModalOpen] = useState<boolean>(false)
  const [isDeletingAll, setIsDeletingAll] = useState<boolean>(false)
  const [deleteAllError, setDeleteAllError] = useState<string | null>(null)
  const [activeCourse, setActiveCourse] = useState<string | null>(null)
  const [activeChapter, setActiveChapter] = useState<string | null>(null)

  const [allVolumes, setAllVolumes] = useState<VolumeRow[]>([])
  const [volumeMappings, setVolumeMappings] = useState<Record<number, CourseVolumeMapping>>({})

  const coursesList = useMemo(
    () => Array.from(new Set(downloadedFiles.map((f) => f.course))),
    [downloadedFiles]
  )

  const chaptersList = useMemo(
    () =>
      activeCourse
        ? Array.from(
            new Set(downloadedFiles.filter((f) => f.course === activeCourse).map((f) => f.chapter))
          ).sort(naturalOrder)
        : [],
    [downloadedFiles, activeCourse]
  )

  const filesList = useMemo(
    () =>
      activeChapter
        ? downloadedFiles
            .filter((f) => f.course === activeCourse && f.chapter === activeChapter)
            .sort((a, b) => naturalOrder(a.file, b.file))
        : [],
    [downloadedFiles, activeCourse, activeChapter]
  )

  const volumeList = useMemo(() => {
    const activePinnedVolumeIds = new Set<string>(
      Object.values(volumeMappings).map((m: CourseVolumeMapping): string => String(m.volumeId))
    )

    const rawVols: RawVolume[] = []

    allVolumes.forEach((v: VolumeRow): void => {
      if (activePinnedVolumeIds.has(String(v.id))) {
        rawVols.push({
          id: String(v.id),
          name: v.name,
          isOffline: v.is_available === 0
        })
      }
    })

    downloadedFiles.forEach((f: DownloadedFile): void => {
      if (!f.course) return
      rawVols.push({
        id: String(f.volumeId || 'default'),
        name: f.volumeName || t.words.localDrive,
        isOffline: !!f.isOffline,
        course: f.course
      })
    })

    const normalize = (n: string): string =>
      n
        .replace(/\s*\([^)]+\)$/, '')
        .trim()
        .toLowerCase()

    const grouped = new Map<string, GroupedVolume>()

    rawVols.forEach((raw: RawVolume): void => {
      const normName = normalize(raw.name)
      const key = raw.id === 'default' || normName === 'local drive' ? 'default' : normName

      if (!grouped.has(key)) {
        grouped.set(key, {
          id: key === 'default' ? 'default' : raw.id,
          name: raw.name,
          isOffline: raw.isOffline,
          courses: new Set<string>(),
          isPinned: activePinnedVolumeIds.has(raw.id)
        })
      }

      const group = grouped.get(key)!
      if (raw.name.length > group.name.length) {
        group.name = raw.name
      }
      if (key !== 'default' && activePinnedVolumeIds.has(raw.id) && !group.isPinned) {
        group.id = raw.id
        group.isPinned = true
      }
      if (raw.course) {
        group.courses.add(raw.course)
      }
    })

    return Array.from(grouped.values())
      .filter((g: GroupedVolume): boolean => g.courses.size > 0 || g.isPinned)
      .map((g: GroupedVolume) => ({
        id: g.id,
        name: g.name,
        isOffline: g.isOffline,
        courses: Array.from(g.courses).sort(naturalOrder)
      }))
      .sort((a, b): number => {
        if (a.id === 'default') return -1
        if (b.id === 'default') return 1
        return a.name.localeCompare(b.name)
      })
  }, [volumeMappings, allVolumes, downloadedFiles, t.words.localDrive])

  useEffect(() => {
    if (activeCourse && !coursesList.includes(activeCourse)) {
      setTimeout(() => {
        setActiveCourse(null)
        setActiveChapter(null)
      }, 0)
    } else if (activeChapter && !chaptersList.includes(activeChapter)) {
      setTimeout(() => {
        setActiveChapter(null)
      }, 0)
    }
  }, [coursesList, chaptersList, activeCourse, activeChapter])

  useEffect(() => {
    if (searchLectureId && downloadedFiles.length > 0) {
      const targetFile = downloadedFiles.find(
        (f) => f.file.includes(`[ID_${searchLectureId}]`) && isPlayable(f)
      )
      if (targetFile) {
        setTimeout(() => {
          setActiveCourse(targetFile.course)
          setActiveChapter(targetFile.chapter)
          setSelectedMedia(targetFile)
        })
      }
      if (onSearchHandled) onSearchHandled()
    }
  }, [searchLectureId, downloadedFiles, onSearchHandled])

  const fetchDiskData = useCallback(async (): Promise<void> => {
    setIsScanning(true)
    try {
      const [files, progress, volumes, mappings] = await Promise.all([
        window.api.invoke('get-all-downloads'),
        window.api.invoke('store-get', 'watch_progress') as Promise<
          Record<number, WatchProgress> | undefined
        >,
        window.api.invoke('get-all-volumes') as Promise<VolumeRow[]>,
        window.api.invoke('get-volume-mappings') as Promise<Record<number, CourseVolumeMapping>>
      ])
      setDownloadedFiles(files)
      if (progress) setWatchProgressMap(progress)
      setAllVolumes(volumes)
      if (mappings) setVolumeMappings(mappings)
    } catch (err) {
      console.error('Failed to scan downloads', err)
    } finally {
      setIsScanning(false)
    }
  }, [])

  useEffect((): (() => void) => {
    setTimeout(() => {
      fetchDiskData()
    })
    const unsub = window.api.onVolumeMappingsUpdated(() => {
      fetchDiskData()
    })
    return (): void => unsub()
  }, [fetchDiskData])

  // The course's own cover stands in as the player's poster frame.
  useEffect(() => {
    let cancelled = false
    const findPoster = async (): Promise<void> => {
      if (!selectedMedia) {
        setPosterUrl(undefined)
        return
      }
      const saved = (await window.api.invoke('store-get', 'cached_courses')) as Course[] | undefined
      const match = saved?.find(
        (c) => c.title.replace(/[<>:"/\\|?*]+/g, '-').trim() === selectedMedia.course
      )
      if (!cancelled) setPosterUrl(match?.image_480x270 || undefined)
    }
    findPoster()
    return () => {
      cancelled = true
    }
  }, [selectedMedia])

  useEffect(() => {
    if (playMediaItem) {
      setTimeout(() => {
        setActiveCourse(playMediaItem.course)
        setActiveChapter(playMediaItem.chapter)
        setSelectedMedia(playMediaItem)
      })
      if (onMediaHandled) onMediaHandled()
    }
  }, [playMediaItem, onMediaHandled])

  const openMedia = async (item: DownloadedFile): Promise<void> => {
    await forceSave()
    try {
      const savedCourses = (await window.api.invoke('store-get', 'cached_courses')) as
        Course[] | undefined
      const matchedCourse = savedCourses?.find(
        (c: Course) => c.title.replace(/[<>:"/\\|?*]+/g, '-').trim() === item.course
      )
      if (matchedCourse && matchedCourse.id) {
        window.api.invoke('os-set-recent-course', {
          title: item.file,
          id: matchedCourse.id,
          file: item
        })
      }
    } catch (err) {
      console.error('Failed to set recent course for OS tray:', err)
    }
    setSelectedMedia(item)
    const progress = (await window.api.invoke('store-get', 'watch_progress')) as
      Record<number, WatchProgress> | undefined
    if (progress) setWatchProgressMap(progress)
  }

  const playableInChapter = filesList.filter(isPlayable)
  const selectedIndex = selectedMedia
    ? playableInChapter.findIndex((f) => f.path === selectedMedia.path)
    : -1
  const nextMedia = selectedIndex >= 0 ? playableInChapter[selectedIndex + 1] : undefined

  const deleteSelected = async (): Promise<void> => {
    if (!selectedMedia) return
    const item = selectedMedia
    const lectureId = lectureIdOf(item)
    const success = await window.api.invoke('delete-file-by-path', item.path)
    if (success) {
      if (lectureId)
        setDownloadProgress((prev) => {
          const newMap = { ...prev }
          delete newMap[lectureId]
          return newMap
        })
      setDownloadedFiles((prev) => prev.filter((f) => f.path !== item.path))
      setSelectedMedia(null)
    }
  }

  const fileCount = (predicate: (f: DownloadedFile) => boolean): string =>
    String(
      t('views.downloads.library.countFiles', { count: downloadedFiles.filter(predicate).length })
    )

  /* ------------------------------------------------------------------ */
  /* The list on the left: drives and courses, then sections, then files */
  /* ------------------------------------------------------------------ */
  const renderList = (): React.JSX.Element => {
    if (isScanning && downloadedFiles.length === 0) {
      return (
        <div
          className="grid gap-2 p-2"
          role="status"
          aria-label={t.views.downloads.library.scanning}
        >
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="skeleton h-9" />
          ))}
        </div>
      )
    }
    if (downloadedFiles.length === 0) {
      return <p className="p-3 text-sm text-muted">{l.empty}</p>
    }
    if (!activeCourse) {
      return (
        <>
          {volumeList.map((vol) => (
            <div key={vol.id}>
              <div className="library__group">
                <Icon name="drive" size={14} />
                <span className="flex-1 min-w-0 truncate">{vol.name}</span>
                {vol.isOffline && <span className="pill pill--error">{t.words.offline}</span>}
              </div>
              {vol.courses.length === 0 ? (
                <p className="px-3 pb-2 text-xs text-muted">
                  {t.views.downloads.library.noFilesDrive}
                </p>
              ) : (
                vol.courses.map((course) => (
                  <button
                    key={course}
                    type="button"
                    className="lib-row"
                    disabled={vol.isOffline}
                    onClick={() => setActiveCourse(course)}
                  >
                    <Icon name="folder" size={16} className="text-muted" />
                    <span className="lib-row__text">
                      <span className="lib-row__title" title={course}>
                        {course}
                      </span>
                    </span>
                    <span className="lib-row__end">
                      {fileCount((f) => f.course === course && f.volumeId === vol.id)}
                    </span>
                  </button>
                ))
              )}
            </div>
          ))}
        </>
      )
    }
    if (!activeChapter) {
      return (
        <>
          {chaptersList.map((chapter) => (
            <button
              key={chapter}
              type="button"
              className="lib-row"
              onClick={() => setActiveChapter(chapter)}
            >
              <Icon name="folder" size={16} className="text-muted" />
              <span className="lib-row__text">
                <span className="lib-row__title" title={chapter}>
                  {chapter}
                </span>
              </span>
              <span className="lib-row__end">
                {fileCount((f) => f.course === activeCourse && f.chapter === chapter)}
              </span>
            </button>
          ))}
        </>
      )
    }
    return (
      <>
        <div className="library__group">{activeChapter}</div>
        {filesList.map((item) => {
          const lectureId = lectureIdOf(item)
          const watch = lectureId ? watchProgressMap[lectureId] : null
          return (
            <button
              key={item.path}
              type="button"
              className="lib-row"
              aria-current={selectedMedia?.path === item.path ? 'true' : undefined}
              onClick={() => openMedia(item)}
            >
              <Icon
                name={item.type === 'Video' ? 'play' : 'file'}
                size={14}
                className="text-muted"
              />
              <span className="lib-row__text">
                <span className="lib-row__title" title={item.file}>
                  {displayName(item.file)}
                </span>
                {watch && watch.duration > 0 ? (
                  <span
                    className={`meter block mt-1.5 max-w-40 ${watch.isCompleted ? 'meter--done' : ''}`}
                  >
                    <span
                      style={
                        {
                          '--p': Math.min(1, Math.max(0, watch.currentTime / watch.duration))
                        } as React.CSSProperties
                      }
                    />
                  </span>
                ) : (
                  <span className="lib-row__sub">
                    {item.type}, {item.size} MB
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </>
    )
  }

  return (
    <div className="container">
      <div className="screen-head">
        <div className="screen-head__title">
          <h1>{l.title}</h1>
        </div>
        <div className="toolbar">
          <button
            type="button"
            className="btn"
            onClick={fetchDiskData}
            aria-busy={isScanning ? 'true' : undefined}
          >
            {isScanning ? <Spinner size={14} /> : <Icon name="refresh" size={14} />}
            {t.views.downloads.refreshDisk}
          </button>
          <button type="button" className="btn" onClick={() => setIsHealthOpen(true)}>
            <Icon name="shield" size={14} />
            {t.components.libraryHealth.open}
          </button>
          {downloadedFiles.length > 0 && (
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => setIsDeleteAllModalOpen(true)}
            >
              <Icon name="trash" size={14} />
              {t.words.removeAll}
            </button>
          )}
        </div>
      </div>

      <div className="library">
        <section className="card library__list" aria-label={t.words.library}>
          <nav className="library__crumbs" aria-label={t.words.library}>
            <button
              type="button"
              className={`btn btn--sm btn--quiet ${activeCourse ? '' : 'pointer-events-none'}`}
              onClick={() => {
                setActiveCourse(null)
                setActiveChapter(null)
              }}
            >
              {l.allCourses}
            </button>
            {activeCourse && (
              <>
                <Icon name="chevronRight" size={12} />
                <button
                  type="button"
                  className="btn btn--sm btn--quiet max-w-44"
                  onClick={() => setActiveChapter(null)}
                  title={activeCourse}
                >
                  <span className="truncate">{activeCourse}</span>
                </button>
              </>
            )}
          </nav>
          <div className="library__scroll">{renderList()}</div>
        </section>

        <section className="card player" aria-label={selectedMedia?.file ?? l.choose}>
          {selectedMedia ? (
            <>
              <div className="player__stage">
                {selectedMedia.type === 'Video' ? (
                  <video
                    ref={videoRef}
                    key={selectedMedia.path}
                    src={`local://${encodeURIComponent(selectedMedia.path)}`}
                    controls
                    preload="auto"
                    poster={posterUrl}
                    onLoadedMetadata={(e) => {
                      // Started from the person's own click, so sound is allowed.
                      e.currentTarget.play().catch(() => {})
                    }}
                    onTimeUpdate={handleTimeUpdate}
                    onPause={forceSave}
                    onEnded={forceSave}
                  >
                    {selectedMedia.subtitles?.map((sub, idx) => (
                      <track
                        key={idx}
                        kind="captions"
                        label={sub.label}
                        srcLang={sub.srcLang}
                        src={sub.path}
                      />
                    ))}
                  </video>
                ) : (
                  <iframe
                    title={selectedMedia.file}
                    src={`local://${encodeURIComponent(selectedMedia.path)}`}
                    className="bg-paper"
                  />
                )}
              </div>
              <div className="player__info">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-lg truncate" title={selectedMedia.file}>
                    {displayName(selectedMedia.file)}
                  </p>
                  <p className="text-xs text-muted truncate">
                    {selectedMedia.type === 'Video'
                      ? `${selectedMedia.chapter}. ${l.resumes}`
                      : selectedMedia.chapter}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn--quiet btn--icon"
                  onClick={deleteSelected}
                  aria-label={`${t.views.courses.curriculum.deleteFile}: ${selectedMedia.file}`}
                  title={t.views.courses.curriculum.deleteFile}
                >
                  <Icon name="trash" size={16} />
                </button>
                {nextMedia && (
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => openMedia(nextMedia)}
                  >
                    {l.next}
                    <Icon name="chevronRight" size={14} />
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="player__empty">
              <Icon name="play" size={28} />
              <p>{l.choose}</p>
            </div>
          )}
        </section>
      </div>

      {isHealthOpen && (
        <Dialog
          size="wide"
          title={t.components.libraryHealth.title}
          description={t.components.libraryHealth.intro}
          onClose={() => setIsHealthOpen(false)}
          closeLabel={t.words.close}
        >
          <LibraryHealthPanel />
        </Dialog>
      )}

      {/* --- Remove all --- */}
      {isDeleteAllModalOpen && (
        <Dialog
          title={t.views.downloads.deleteMenu.deleteAllFiles}
          description={t('views.downloads.deleteMenu.description', {
            files: `${downloadedFiles.length} ${t.words.files}`
          })}
          onClose={isDeletingAll ? undefined : () => setIsDeleteAllModalOpen(false)}
          closeLabel={t.words.close}
          footer={
            <>
              {deleteAllError && (
                <span className="grow text-sm text-error" role="alert">
                  {deleteAllError}
                </span>
              )}
              <button
                type="button"
                className="btn"
                disabled={isDeletingAll}
                onClick={() => setIsDeleteAllModalOpen(false)}
              >
                {t.words.cancel}
              </button>
              <button
                type="button"
                className="btn btn--danger"
                disabled={isDeletingAll}
                aria-busy={isDeletingAll ? 'true' : undefined}
                onClick={async () => {
                  setIsDeletingAll(true)
                  setDeleteAllError(null)
                  try {
                    const success = await window.api.invoke('delete-all-downloads')
                    if (success) {
                      setDownloadedFiles([])
                      setDownloadProgress({})
                      setSelectedMedia(null)
                      setIsDeleteAllModalOpen(false)
                    } else {
                      setDeleteAllError(t.views.downloads.deleteMenu.failed)
                    }
                  } catch (err) {
                    console.error('Failed to delete all downloads:', err)
                    setDeleteAllError(t.views.downloads.deleteMenu.errorOccurred)
                  } finally {
                    setIsDeletingAll(false)
                  }
                }}
              >
                {isDeletingAll ? <Spinner /> : <Icon name="trash" size={16} />}
                {isDeletingAll
                  ? t.views.downloads.deleteMenu.deleting
                  : t.views.downloads.deleteMenu.deleteAll}
              </button>
            </>
          }
        />
      )}
    </div>
  )
}
