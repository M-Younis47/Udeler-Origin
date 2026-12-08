import { CourseAbout, CourseFacts } from '@renderer/components/CourseDetailsView'
import { CurrentDownloadStrip } from '@renderer/components/CurrentDownloadStrip'
import { DownloadPicker } from '@renderer/components/DownloadPicker'
import { Dialog } from '@renderer/components/ui/Dialog'
import { Icon, IconName, Spinner } from '@renderer/components/ui/Icon'
import { useAuth } from '@renderer/contexts/AuthContext'
import { useDownload } from '@renderer/contexts/DownloadContext'
import { useI18n } from '@renderer/contexts/I18nContext'
import {
  cleanIpcError,
  formatMinutes,
  jobPillClass,
  JobSummary,
  summarizeJob
} from '@renderer/lib/jobs'
import { itemLabel, lectureNumbers, sectionLabel } from '@renderer/lib/numbering'
import {
  COURSE_SORTS,
  CourseSort,
  isCourseSort,
  sortCourses,
  updatedDate
} from '@renderer/lib/sortCourses'
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Course,
  CourseDetails,
  CoursesProgress,
  CourseVolumeMapping,
  CurriculumItem,
  VolumeRow,
  WatchProgress
} from 'src/preload/types/ipc-types'

interface MyCoursesTabProps {
  navCourseId?: number | null
  onNavHandled?: () => void
  onOpenDownloads?: () => void
}

interface LoadError {
  kind: 'auth' | 'other'
  message: string
}

const AUTH_MARKER = 'UDEMY_AUTH_INVALID'

/** Course details fetched this session, kept across tab switches. */
const detailsCache = new Map<number, CourseDetails>()
/** Only the newest details request may update the screen (courses opened in quick succession). */
let latestDetailsRequest = 0

const toLoadError = (error: unknown): LoadError => {
  const message = cleanIpcError(error instanceof Error ? error.message : String(error))
  return message.includes(AUTH_MARKER)
    ? { kind: 'auth', message: message.replace(`${AUTH_MARKER}: `, '') }
    : { kind: 'other', message }
}

const iconFor = (item: CurriculumItem): IconName => {
  if (item._class === 'quiz') return 'quiz'
  const type = item.asset?.asset_type
  if (type === 'Video' || type === 'VideoMashup') return 'video'
  return 'file'
}

export const MyCoursesTab: React.FC<MyCoursesTabProps> = ({
  navCourseId,
  onNavHandled,
  onOpenDownloads
}) => {
  const {
    downloadProgress,
    setDownloadProgress,
    downloadPercentages = {},
    downloadSpeeds = {},
    downloadErrors,
    downloadRetries,
    queuedTasks,
    queueStatus,
    courseJobs,
    pausedCourseIds,
    queueLectures,
    startBatchDownloadQueue,
    pauseCourse,
    resumeCourse
  } = useDownload()
  const { handleLogout } = useAuth()
  const { t } = useI18n()

  const [courses, setCourses] = useState<Course[]>([])
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [isFetchingCourses, setIsFetchingCourses] = useState<boolean>(false)
  const [coursesError, setCoursesError] = useState<LoadError | null>(null)
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null)
  const [curriculum, setCurriculum] = useState<CurriculumItem[]>([])
  const [isFetchingCurriculum, setIsFetchingCurriculum] = useState<boolean>(false)
  const [curriculumError, setCurriculumError] = useState<LoadError | null>(null)
  const [newLectures, setNewLectures] = useState<Set<number>>(new Set())
  const [watchProgressMap, setWatchProgressMap] = useState<Record<number, WatchProgress>>({})
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false)
  const [hasLocalFiles, setHasLocalFiles] = useState<boolean>(true)
  const [queuedCount, setQueuedCount] = useState<number | null>(null)
  const [isPickerOpen, setIsPickerOpen] = useState<boolean>(false)
  const [volumeMappings, setVolumeMappings] = useState<Record<number, CourseVolumeMapping>>({})
  const [unpinModalConfig, setUnpinModalConfig] = useState<{
    isOpen: boolean
    type: 'online' | 'offline' | null
  }>({ isOpen: false, type: null })
  const [isUnpinning, setIsUnpinning] = useState<boolean>(false)
  const [pinModalConfig, setPinModalConfig] = useState<{
    isOpen: boolean
    volumeId: string
    volumeName: string
  } | null>(null)

  const [courseSort, setCourseSort] = useState<CourseSort>('accessed')

  // The chosen order is remembered between sessions.
  useEffect(() => {
    window.api.invoke('store-get', 'course_sort').then((saved) => {
      if (isCourseSort(saved)) setCourseSort(saved)
    })
  }, [])

  const [courseDetails, setCourseDetails] = useState<CourseDetails | null>(null)
  const [detailsState, setDetailsState] = useState<'idle' | 'loading' | 'error' | 'ready'>('idle')
  const [detailTab, setDetailTab] = useState<'lectures' | 'about'>('lectures')
  // null until the person opens or closes a section: then the default (one section open) applies.
  const [openSections, setOpenSections] = useState<Set<string> | null>(null)
  // Course details load beside the lectures and never hold them up; a failure only
  // affects the details. Each course is fetched once per session.
  const loadDetails = useCallback(async (course: Course, force = false): Promise<void> => {
    const request = ++latestDetailsRequest
    const cached = detailsCache.get(course.id)
    if (cached && !force) {
      setCourseDetails(cached)
      setDetailsState('ready')
      return
    }
    setCourseDetails(null)
    setDetailsState('loading')
    try {
      const details = await window.api.invoke('fetch-course-details', course.id)
      detailsCache.set(course.id, details)
      if (request !== latestDetailsRequest) return
      setCourseDetails(details)
      setDetailsState('ready')
    } catch (err) {
      console.error('Failed to load course details', err)
      if (request === latestDetailsRequest) setDetailsState('error')
    }
  }, [])

  const [selectedCourseIds, setSelectedCourseIds] = useState<Set<number>>(new Set())
  const [isBatchQueuing, setIsBatchQueuing] = useState<boolean>(false)

  const [coursesProgress, setCoursesProgress] = useState<CoursesProgress | null>(null)

  const loadCourses = useCallback(async (): Promise<void> => {
    setIsFetchingCourses(true)
    setCoursesError(null)
    setCoursesProgress(null)
    try {
      const data = await window.api.invoke('fetch-courses')
      setCourses(data)
      window.api.invoke('store-set', 'cached_courses', data)
    } catch (error) {
      console.error('Failed to fetch courses:', error)
      setCoursesError(toLoadError(error))
    } finally {
      setIsFetchingCourses(false)
    }
  }, [])

  // Udemy sends the list a page at a time; each page updates the loading message.
  useEffect(() => window.api.onCoursesProgress(setCoursesProgress), [])

  useEffect(() => {
    // The list from the last visit shows at once while the fresh one loads.
    window.api.invoke('store-get', 'cached_courses').then((cached) => {
      if (Array.isArray(cached) && cached.length > 0) {
        setCourses((prev) => (prev.length > 0 ? prev : (cached as Course[])))
      }
    })
    setTimeout(() => {
      loadCourses()
    }, 0)
  }, [loadCourses])

  const progressText = coursesProgress
    ? coursesProgress.total
      ? String(
          t('views.courses.loading.progress', {
            loaded: coursesProgress.loaded,
            total: coursesProgress.total
          })
        )
      : String(t('views.courses.loading.soFar', { loaded: coursesProgress.loaded }))
    : t.views.courses.loading.connecting

  useEffect((): (() => void) => {
    window.api.invoke('get-volume-mappings').then(setVolumeMappings)
    const unsub = window.api.onVolumeMappingsUpdated(
      (newMappings: Record<number, CourseVolumeMapping>): void => {
        setVolumeMappings(newMappings)
      }
    )
    return (): void => unsub()
  }, [])

  const filteredCourses = useMemo(
    () =>
      sortCourses(
        courses.filter((course) => course.title.toLowerCase().includes(searchQuery.toLowerCase())),
        courseSort
      ),
    [courses, searchQuery, courseSort]
  )

  const monthYear = (iso: string): string =>
    new Date(iso).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })

  /** The value the list is sorted by, shown on each card so the order makes sense. */
  const sortMeta = (course: Course): string | null => {
    switch (courseSort) {
      case 'updated': {
        const d = updatedDate(course)
        if (!d) return null
        return String(
          t(
            d.kind === 'updated'
              ? 'views.courses.cardMeta.updated'
              : 'views.courses.cardMeta.published',
            {
              date: monthYear(d.iso)
            }
          )
        )
      }
      case 'published':
        return course.published
          ? String(t('views.courses.cardMeta.published', { date: monthYear(course.published) }))
          : null
      case 'enrolled':
        return course.enrolled
          ? String(t('views.courses.cardMeta.enrolled', { date: monthYear(course.enrolled) }))
          : null
      case 'rating':
        return course.rating
          ? String(t('views.courses.cardMeta.rating', { rating: course.rating.toFixed(1) }))
          : null
      case 'students':
        return course.students
          ? String(
              t('views.courses.cardMeta.students', { count: course.students.toLocaleString() })
            )
          : null
      case 'longest':
      case 'shortest':
        return course.lengthMinutes
          ? String(
              t('views.courses.cardMeta.length', {
                length: formatMinutes(course.lengthMinutes * 60)
              })
            )
          : null
      case 'progress':
        return course.progress !== undefined
          ? String(t('views.courses.cardMeta.progress', { percent: Math.round(course.progress) }))
          : null
      default:
        return null
    }
  }

  const changeSort = (next: string): void => {
    if (!isCourseSort(next)) return
    setCourseSort(next)
    window.api.invoke('store-set', 'course_sort', next)
  }

  const toggleCourseSelect = (courseId: number): void => {
    setSelectedCourseIds((prev) => {
      const next = new Set(prev)
      if (next.has(courseId)) next.delete(courseId)
      else next.add(courseId)
      return next
    })
  }

  const allFilteredSelected =
    filteredCourses.length > 0 && filteredCourses.every((c) => selectedCourseIds.has(c.id))

  const toggleSelectAll = (): void => {
    if (allFilteredSelected) {
      setSelectedCourseIds(new Set())
    } else {
      setSelectedCourseIds(new Set(filteredCourses.map((c) => c.id)))
    }
  }

  const announceQueued = (count: number): void => {
    if (count > 0) {
      setQueuedCount(count)
      setTimeout(() => setQueuedCount(null), 6000)
    }
  }

  const handleBatchQueue = async (): Promise<void> => {
    if (selectedCourseIds.size === 0 || isBatchQueuing) return
    setIsBatchQueuing(true)
    try {
      const selectedCoursesList = courses.filter((c) => selectedCourseIds.has(c.id))
      const batchPayload: { course: Course; curriculum: CurriculumItem[] }[] = []

      for (const course of selectedCoursesList) {
        const mapping = volumeMappings[course.id]
        if (mapping && !mapping.isAvailable) continue

        const courseCurriculum = await window.api.invoke('fetch-curriculum', course.id)
        batchPayload.push({ course, curriculum: courseCurriculum })
      }

      announceQueued(await startBatchDownloadQueue(batchPayload))
      setSelectedCourseIds(new Set())
    } catch (err) {
      console.error('Batch queueing failed:', err)
      setCoursesError(toLoadError(err))
    } finally {
      setIsBatchQueuing(false)
    }
  }

  const handleViewContent = useCallback(
    async (course: Course): Promise<void> => {
      setSelectedCourse(course)
      setDetailTab('lectures')
      setOpenSections(null)
      void loadDetails(course)
      setIsFetchingCurriculum(true)
      setCurriculumError(null)
      setCurriculum([])
      setNewLectures(new Set())
      try {
        const [serverCurriculum, localDiskState, drmState, knownLectures, progressData] =
          await Promise.all([
            window.api.invoke('fetch-curriculum', course.id),
            window.api.invoke('check-local-downloads', course.title),
            window.api.invoke('store-get', `drm_${course.id}`) as Promise<
              Record<string, boolean> | undefined
            >,
            window.api.invoke('store-get', `known_lectures_${course.id}`) as Promise<
              number[] | undefined
            >,
            window.api.invoke('store-get', 'watch_progress') as Promise<
              Record<number, WatchProgress> | undefined
            >
          ])

        const currentIds = serverCurriculum.map((item) => item.id)
        const detectedNew = new Set<number>()
        if (knownLectures && knownLectures.length > 0) {
          const knownSet = new Set(knownLectures)
          currentIds.forEach((id) => {
            if (!knownSet.has(id)) {
              detectedNew.add(id)
            }
          })
        }
        if (!knownLectures || detectedNew.size > 0) {
          await window.api.invoke('store-set', `known_lectures_${course.id}`, currentIds)
        }
        setNewLectures(detectedNew)

        const serverIds = new Set(currentIds)
        const orphanedLectures: CurriculumItem[] = []
        Object.keys(localDiskState).forEach((idStr) => {
          const id = parseInt(idStr)
          if (!serverIds.has(id) && localDiskState[id] === 'success') {
            orphanedLectures.push({
              _class: 'lecture',
              id: id,
              title: `${t.views.courses.orphanedLectures.archivedVideo} [ID: ${id}]`,
              asset: { asset_type: 'Video' }
            })
          }
        })

        if (orphanedLectures.length > 0) {
          serverCurriculum.push({
            _class: 'chapter',
            id: -999,
            title: t.views.courses.orphanedLectures.removedBy
          })
          serverCurriculum.push(...orphanedLectures)
        }

        const mergedState = { ...localDiskState }
        if (drmState) {
          Object.keys(drmState).forEach((lectureIdStr) => {
            mergedState[parseInt(lectureIdStr)] = 'drm'
          })
        }

        setWatchProgressMap(progressData || {})
        setCurriculum(serverCurriculum)
        setDownloadProgress((prev) => {
          const newState = { ...prev }
          Object.keys(mergedState).forEach((idStr) => {
            const id = parseInt(idStr)
            if (newState[id] !== 'downloading') {
              newState[id] = mergedState[id]
            }
          })
          return newState
        })
      } catch (error) {
        console.error('Failed to load curriculum or sync local state', error)
        setCurriculumError(toLoadError(error))
      } finally {
        setIsFetchingCurriculum(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setDownloadProgress]
  )

  useEffect(() => {
    if (navCourseId && courses.length > 0) {
      const course = courses.find((c) => c.id === navCourseId)
      if (course) {
        setTimeout(() => {
          handleViewContent(course)
        })
      }
      if (onNavHandled) onNavHandled()
    }
  }, [navCourseId, courses, onNavHandled, handleViewContent])

  const currentMapping = selectedCourse
    ? (volumeMappings[selectedCourse.id] ??
      volumeMappings[String(selectedCourse.id) as unknown as number])
    : undefined
  const isModalOffline = currentMapping ? !currentMapping.isAvailable : false

  const queuedIds = useMemo(() => new Set(queuedTasks.map((q) => q.item.id)), [queuedTasks])

  /** Each course with a download job, for the status pill on its card. */
  const jobStatusByCourse = useMemo(() => {
    const paused = new Set(pausedCourseIds)
    const map = new Map<number, JobSummary>()
    for (const job of courseJobs) {
      map.set(
        job.course.id,
        summarizeJob(job, {
          progress: downloadProgress,
          percentages: downloadPercentages,
          speeds: downloadSpeeds,
          queuedIds,
          isCoursePaused: paused.has(job.course.id),
          isQueuePaused: queueStatus === 'paused'
        })
      )
    }
    return map
  }, [
    courseJobs,
    downloadProgress,
    downloadPercentages,
    downloadSpeeds,
    queuedIds,
    pausedCourseIds,
    queueStatus
  ])

  const courseJob = selectedCourse
    ? courseJobs.find((j) => j.course.id === selectedCourse.id)
    : undefined
  const isCoursePaused = selectedCourse ? pausedCourseIds.includes(selectedCourse.id) : false
  const jobSummary = courseJob
    ? summarizeJob(courseJob, {
        progress: downloadProgress,
        percentages: downloadPercentages,
        speeds: downloadSpeeds,
        queuedIds,
        isCoursePaused,
        isQueuePaused: queueStatus === 'paused'
      })
    : null

  const lectureTotal = curriculum.filter((i) => i._class !== 'chapter').length

  const downloadOne = async (item: CurriculumItem): Promise<void> => {
    if (!selectedCourse || isModalOffline) return
    const added = await queueLectures(selectedCourse, curriculum, new Set([item.id]), {
      priority: true
    })
    if (added === 0 && downloadProgress[item.id] === 'error') {
      setDownloadProgress((prev) => {
        const next = { ...prev }
        delete next[item.id]
        return next
      })
      await queueLectures(selectedCourse, curriculum, new Set([item.id]), { priority: true })
    }
  }

  const deleteOne = async (item: CurriculumItem): Promise<void> => {
    if (!selectedCourse) return
    await window.api.invoke('delete-lecture', selectedCourse.title, item.id)
    await window.api.invoke('store-delete', `drm_${selectedCourse.id}.${item.id}`)
    setDownloadProgress((prev) => {
      const newMap = { ...prev }
      delete newMap[item.id]
      return newMap
    })
  }

  const statusPill = (item: CurriculumItem): { text: string; className: string } | null => {
    const status = downloadProgress[item.id]
    const retry = downloadRetries[item.id]
    const s = t.views.courses.status
    if (status === 'downloading' && retry)
      return {
        text: String(
          t('views.courses.status.retrying', { attempt: retry.attempt, max: retry.max })
        ),
        className: 'pill pill--caution'
      }
    if (status === 'downloading')
      return {
        text: String(
          t('views.courses.status.downloading', { percent: downloadPercentages[item.id] || 0 })
        ),
        className: 'pill pill--accent'
      }
    if (status === 'success') return { text: s.saved, className: 'pill pill--success' }
    if (status === 'drm') return { text: s.drm, className: 'pill' }
    if (status === 'error') return { text: s.failed, className: 'pill pill--error' }
    if (status === 'paused') return { text: s.paused, className: 'pill pill--caution' }
    if (queuedIds.has(item.id)) return { text: s.queued, className: 'pill' }
    return null
  }

  /** The curriculum cut into Udemy's sections, each with what is saved and its length. */
  const sections = useMemo(() => {
    const out: {
      key: string
      chapter: CurriculumItem | null
      items: CurriculumItem[]
    }[] = []
    let current: (typeof out)[number] = { key: 'start', chapter: null, items: [] }
    for (const item of curriculum) {
      if (item._class === 'chapter') {
        if (current.items.length > 0 || current.chapter) out.push(current)
        current = { key: `chapter-${item.id}`, chapter: item, items: [] }
      } else {
        current.items.push(item)
      }
    }
    if (current.items.length > 0 || current.chapter) out.push(current)
    return out.map((section) => {
      const lectures = section.items.filter((i) => i._class !== 'quiz')
      const saved = lectures.filter(
        (i) => downloadProgress[i.id] === 'success' || downloadProgress[i.id] === 'drm'
      ).length
      const seconds = lectures.reduce((acc, i) => acc + (i.asset?.time_estimation || 0), 0)
      return { ...section, total: lectures.length, saved, seconds }
    })
  }, [curriculum, downloadProgress])

  // One section open by default: the first one with something left to download.
  const defaultOpen = useMemo(() => {
    const first = sections.find((s) => s.saved < s.total) ?? sections[0]
    return new Set(first ? [first.key] : [])
  }, [sections])
  const effectiveOpen = openSections ?? defaultOpen
  const allOpen = sections.length > 0 && sections.every((s) => effectiveOpen.has(s.key))

  const toggleSection = (key: string): void => {
    setOpenSections(() => {
      const next = new Set(effectiveOpen)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const savedTotal = curriculum.filter(
    (i) => i._class !== 'chapter' && downloadProgress[i.id] === 'success'
  ).length

  /* ------------------------------------------------------------------ */
  /* Course detail                                                       */
  /* ------------------------------------------------------------------ */
  const renderLecture = (
    course: Course,
    item: CurriculumItem,
    numbers: Map<number, number | string>
  ): React.JSX.Element => {
    const status = downloadProgress[item.id]
    const pill = statusPill(item)
    const watch = watchProgressMap[item.id]
    const isQueued = queuedIds.has(item.id)
    const isBusy = status === 'downloading' || isQueued
    const error = downloadErrors[item.id]

    return (
      <div key={item.id} className="lecture-row">
        <span className="lecture-row__num">{numbers.get(item.id)}</span>
        <span className="min-w-0">
          <span className="flex items-center gap-2 min-w-0">
            <Icon name={iconFor(item)} size={14} className="text-muted shrink-0" />
            <span className="truncate" title={item.title}>
              {itemLabel(t, item)}
            </span>
            {newLectures.has(item.id) && <span className="pill pill--accent">{t.words.new}</span>}
          </span>
          {error && status === 'error' && <span className="block text-xs text-error">{error}</span>}
          {watch && watch.duration > 0 && (
            <span
              className={`meter block mt-1.5 ml-6 max-w-xs ${watch.isCompleted ? 'meter--done' : ''}`}
            >
              <span
                style={
                  {
                    '--p': Math.min(1, Math.max(0, watch.currentTime / watch.duration))
                  } as React.CSSProperties
                }
              />
            </span>
          )}
        </span>
        <span className="lecture-row__len">{formatMinutes(item.asset?.time_estimation)}</span>
        <span className="lecture-row__status">
          {pill && <span className={pill.className}>{pill.text}</span>}
        </span>
        <span className="lecture-row__actions">
          {item._class === 'quiz' ? (
            <button
              type="button"
              className="btn btn--sm"
              onClick={() =>
                window.open(
                  `https://www.udemy.com/course/${course.id}/learn/quiz/${item.id}`,
                  '_blank'
                )
              }
            >
              {t.words.quiz}
              <Icon name="external" size={12} />
            </button>
          ) : (
            <>
              {status !== 'success' && status !== 'drm' && (
                <button
                  type="button"
                  className="btn btn--sm btn--icon btn--quiet"
                  disabled={isBusy || isModalOffline}
                  aria-busy={status === 'downloading' ? 'true' : undefined}
                  aria-label={`${status === 'error' ? t.words.retry : t.words.download}: ${item.title}`}
                  title={status === 'error' ? t.words.retry : t.words.download}
                  onClick={() => downloadOne(item)}
                >
                  {status === 'downloading' ? (
                    <Spinner size={14} />
                  ) : (
                    <Icon name={status === 'error' ? 'refresh' : 'download'} size={14} />
                  )}
                </button>
              )}
              {(status === 'success' || status === 'drm' || status === 'error') && (
                <button
                  type="button"
                  className="btn btn--sm btn--icon btn--quiet"
                  aria-label={`${t.views.courses.curriculum.deleteFile}: ${item.title}`}
                  title={t.views.courses.curriculum.deleteFile}
                  onClick={() => deleteOne(item)}
                >
                  <Icon name="trash" size={14} />
                </button>
              )}
            </>
          )}
        </span>
      </div>
    )
  }

  const renderDetail = (course: Course): React.JSX.Element => {
    const numbers = lectureNumbers(curriculum)

    return (
      <div className="container">
        <button
          type="button"
          className="btn btn--quiet mb-3 -ml-2"
          onClick={() => setSelectedCourse(null)}
        >
          <Icon name="chevronLeft" size={14} />
          {t.views.courses.back}
        </button>

        <section className="card course-head">
          <img
            src={course.image_480x270}
            alt=""
            width={480}
            height={270}
            className={`course-head__image ${isModalOffline ? 'grayscale opacity-60' : ''}`}
          />
          <div className="grid gap-2 min-w-0">
            <h1 className="text-2xl!">{course.title}</h1>
            {courseDetails ? (
              <CourseFacts details={courseDetails} />
            ) : detailsState === 'loading' ? (
              <div
                className="grid gap-2"
                role="status"
                aria-label={t.views.courses.details.loading}
              >
                <div className="skeleton h-4 w-4/5" />
                <div className="skeleton h-4 w-2/5" />
              </div>
            ) : null}
            {currentMapping && (
              <p className="text-xs text-muted">
                {t.views.courses.archivedOn} {currentMapping.name}
                {isModalOffline && `, ${t.words.offline.toLowerCase()}`}
              </p>
            )}
          </div>
          <div className="course-head__actions">
            <button
              type="button"
              className="btn btn--primary min-h-9"
              disabled={isModalOffline || isFetchingCurriculum || curriculum.length === 0}
              onClick={() => setIsPickerOpen(true)}
            >
              <Icon name="download" size={16} />
              {t.views.courses.chooseDownload}
            </button>
            {jobSummary?.hasPendingWork ? (
              <div className="grid gap-1.5" role="status">
                <div className="flex items-center justify-between gap-3">
                  <span className={jobPillClass(jobSummary.status)}>
                    {t.views.downloads.jobs.status[jobSummary.status]}
                  </span>
                  <span className="text-xs text-muted num">
                    {t('views.downloads.jobs.lectures', {
                      done: jobSummary.done,
                      total: jobSummary.total
                    })}
                  </span>
                </div>
                <div className={`meter ${jobSummary.status === 'paused' ? 'meter--paused' : ''}`}>
                  <span style={{ '--p': jobSummary.progress } as React.CSSProperties} />
                </div>
              </div>
            ) : (
              !isFetchingCurriculum &&
              lectureTotal > 0 && (
                <span className="text-xs text-muted text-center num">
                  {t('views.courses.lecturesSaved', { saved: savedTotal, total: lectureTotal })}
                </span>
              )
            )}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 mt-3 mb-3">
          <div className="tablist" role="tablist">
            <button
              type="button"
              role="tab"
              id="tab-lectures"
              className="tab"
              aria-selected={detailTab === 'lectures'}
              aria-controls="panel-lectures"
              onClick={() => setDetailTab('lectures')}
            >
              {t.views.courses.details.lecturesTab}
            </button>
            <button
              type="button"
              role="tab"
              id="tab-about"
              className="tab"
              aria-selected={detailTab === 'about'}
              aria-controls="panel-about"
              onClick={() => setDetailTab('about')}
            >
              {t.views.courses.details.aboutTab}
            </button>
          </div>

          <div className="toolbar">
            {jobSummary?.hasPendingWork &&
              (isCoursePaused || jobSummary.status === 'paused' ? (
                <button type="button" className="btn" onClick={() => resumeCourse(course.id)}>
                  <Icon name="play" size={14} />
                  {t.views.courses.curriculum.resumeDownloads}
                </button>
              ) : (
                <button type="button" className="btn" onClick={() => pauseCourse(course.id)}>
                  <Icon name="pause" size={14} />
                  {t.views.courses.curriculum.pauseDownloads}
                </button>
              ))}
            {detailTab === 'lectures' && sections.length > 1 && (
              <button
                type="button"
                className="btn btn--quiet"
                onClick={() =>
                  setOpenSections(allOpen ? new Set() : new Set(sections.map((s) => s.key)))
                }
              >
                {allOpen ? t.views.courses.collapseAll : t.views.courses.expandAll}
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={async (): Promise<void> => {
                if (currentMapping) {
                  setUnpinModalConfig({
                    isOpen: true,
                    type: isModalOffline ? 'offline' : 'online'
                  })
                } else {
                  const volId = await window.api.invoke('register-volume')
                  if (volId) {
                    const allVols = (await window.api.invoke('get-all-volumes')) as VolumeRow[]
                    const vol = allVols.find((v) => v.id === volId)
                    setPinModalConfig({
                      isOpen: true,
                      volumeId: volId,
                      volumeName: vol?.name || t.views.courses.curriculum.externalDrive
                    })
                  }
                }
              }}
            >
              <Icon name="drive" size={14} />
              {currentMapping
                ? t('views.courses.curriculum.unpin', { currentMappingName: currentMapping.name })
                : t.views.courses.curriculum.pin}
            </button>
            <button
              type="button"
              className="btn btn--danger"
              disabled={isModalOffline}
              onClick={() => {
                const filesExist = curriculum.some(
                  (item) =>
                    downloadProgress[item.id] === 'success' || downloadProgress[item.id] === 'drm'
                )
                setHasLocalFiles(filesExist)
                setIsDeleteModalOpen(true)
              }}
            >
              <Icon name="trash" size={14} />
              {t.views.courses.curriculum.removeFiles}
            </button>
          </div>
        </div>

        {detailTab === 'about' && (
          <div id="panel-about" role="tabpanel" aria-labelledby="tab-about">
            {courseDetails ? (
              <CourseAbout details={courseDetails} />
            ) : detailsState === 'loading' ? (
              <p className="text-muted py-6" role="status">
                {t.views.courses.details.loading}
              </p>
            ) : (
              <div className="card grid gap-3 p-5 justify-items-start" role="alert">
                <p className="text-muted">{t.views.courses.details.failed}</p>
                <button type="button" className="btn" onClick={() => loadDetails(course, true)}>
                  <Icon name="refresh" size={14} />
                  {t.words.retry}
                </button>
              </div>
            )}
          </div>
        )}

        <div
          id="panel-lectures"
          role="tabpanel"
          aria-labelledby="tab-lectures"
          hidden={detailTab !== 'lectures'}
        >
          {isFetchingCurriculum ? (
            <div className="sections" role="status" aria-label={t.views.courses.curriculum.decrypt}>
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="skeleton h-12" />
              ))}
            </div>
          ) : curriculumError ? (
            <div className="card grid gap-3 p-5 max-w-2xl" role="alert">
              <h2>
                {curriculumError.kind === 'auth'
                  ? t.views.courses.errors.authTitle
                  : t.views.courses.errors.curriculumTitle}
              </h2>
              <p className="text-muted">
                {curriculumError.kind === 'auth'
                  ? t.views.courses.errors.authBody
                  : curriculumError.message}
              </p>
              <div className="toolbar">
                {curriculumError.kind === 'auth' ? (
                  <button type="button" className="btn btn--primary" onClick={handleLogout}>
                    {t.views.courses.errors.signInAgain}
                  </button>
                ) : (
                  <button type="button" className="btn" onClick={() => handleViewContent(course)}>
                    <Icon name="refresh" size={14} />
                    {t.words.retry}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="sections">
              {sections.map((section) => {
                const open = effectiveOpen.has(section.key)
                const panelId = `section-${section.key}`
                const allSaved = section.total > 0 && section.saved === section.total
                return (
                  <section
                    key={section.key}
                    className="card section-card"
                    data-open={open ? 'true' : undefined}
                  >
                    <button
                      type="button"
                      className="section-card__head"
                      aria-expanded={open}
                      aria-controls={panelId}
                      onClick={() => toggleSection(section.key)}
                    >
                      <Icon name="chevronRight" size={14} className="chev" />
                      <span className="section-card__title">
                        {section.chapter
                          ? sectionLabel(t, section.chapter.title, section.chapter.object_index)
                          : t.views.courses.details.lecturesTab}
                      </span>
                      {allSaved ? (
                        <span className="pill pill--success">
                          {t('views.courses.sectionAllSaved', { total: section.total })}
                        </span>
                      ) : (
                        <span className="section-card__meta">
                          {t('views.courses.sectionMeta', {
                            saved: section.saved,
                            total: section.total
                          })}
                          {section.seconds > 0 && `, ${formatMinutes(section.seconds)}`}
                        </span>
                      )}
                    </button>
                    {open && (
                      <div id={panelId}>
                        {section.items.map((item) => renderLecture(course, item, numbers))}
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
          )}
        </div>
      </div>
    )
  }

  /* ------------------------------------------------------------------ */
  /* Course list                                                         */
  /* ------------------------------------------------------------------ */
  const renderList = (): React.JSX.Element => (
    <div className="container">
      <div className="screen-head">
        <div className="screen-head__title">
          <h1>{t.views.courses.title}</h1>
          {courses.length > 0 && (
            <p className="num">
              {searchQuery
                ? t('views.courses.courseCountFiltered', {
                    shown: filteredCourses.length,
                    count: courses.length
                  })
                : t('views.courses.courseCount', { count: courses.length })}
            </p>
          )}
          {isFetchingCourses && courses.length > 0 && (
            <span className="pill pill--accent" role="status">
              <Spinner size={12} />
              {t.views.courses.loading.updating}, {progressText}
            </span>
          )}
        </div>
      </div>

      <CurrentDownloadStrip onOpenDownloads={onOpenDownloads} />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <label className="w-72 max-w-full">
          <span className="visually-hidden">{t.views.courses.toolbar.search}</span>
          <input
            type="search"
            className="field"
            placeholder={t.views.courses.toolbar.search}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </label>
        {filteredCourses.length > 0 && (
          <button type="button" className="btn btn--quiet" onClick={toggleSelectAll}>
            {allFilteredSelected
              ? t.views.courses.toolbar.deselectAll
              : t.views.courses.toolbar.selectAll}
          </button>
        )}
        {selectedCourseIds.size > 0 && (
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleBatchQueue}
            disabled={isBatchQueuing}
            aria-busy={isBatchQueuing ? 'true' : undefined}
          >
            {isBatchQueuing ? <Spinner /> : <Icon name="download" size={16} />}
            {isBatchQueuing
              ? t.views.courses.toolbar.enqueuing
              : `${t.views.courses.toolbar.selectedQueue} (${selectedCourseIds.size})`}
          </button>
        )}
        <div className="flex items-center gap-2 ml-auto">
          <label htmlFor="course-sort" className="label whitespace-nowrap">
            {t.views.courses.sort.label}
          </label>
          <div className="select w-48">
            <select
              id="course-sort"
              className="field"
              value={courseSort}
              onChange={(e) => changeSort(e.target.value)}
            >
              {COURSE_SORTS.map((key) => (
                <option key={key} value={key}>
                  {t.views.courses.sort[key]}
                </option>
              ))}
            </select>
            <Icon name="chevronDown" size={14} />
          </div>
          <button
            type="button"
            className="btn btn--icon"
            onClick={loadCourses}
            disabled={isFetchingCourses}
            aria-label={t.views.courses.toolbar.refreshCourses}
            title={t.views.courses.toolbar.refreshCourses}
            aria-busy={isFetchingCourses ? 'true' : undefined}
          >
            {isFetchingCourses ? <Spinner /> : <Icon name="refresh" size={16} />}
          </button>
        </div>
      </div>

      {coursesError ? (
        <div className="card grid gap-3 p-5 max-w-2xl" role="alert">
          <h2>
            {coursesError.kind === 'auth'
              ? t.views.courses.errors.authTitle
              : t.views.courses.errors.loadTitle}
          </h2>
          <p className="text-muted">
            {coursesError.kind === 'auth' ? t.views.courses.errors.authBody : coursesError.message}
          </p>
          <div className="toolbar">
            {coursesError.kind === 'auth' && (
              <button type="button" className="btn btn--primary" onClick={handleLogout}>
                {t.views.courses.errors.signInAgain}
              </button>
            )}
            <button type="button" className="btn" onClick={loadCourses}>
              <Icon name="refresh" size={14} />
              {t.words.retry}
            </button>
          </div>
        </div>
      ) : isFetchingCourses && courses.length === 0 ? (
        <>
          <section className="card strip" role="status" aria-live="polite">
            <span className="strip__icon">
              <Spinner size={16} />
            </span>
            <div className="strip__body">
              <strong className="font-semibold">{t.views.courses.loading.title}</strong>
              <span className="text-sm text-muted num">{progressText}</span>
              <div
                className="meter"
                role="progressbar"
                aria-label={t.views.courses.loading.title}
                aria-valuemin={0}
                aria-valuemax={coursesProgress?.total ?? undefined}
                aria-valuenow={coursesProgress?.total ? coursesProgress.loaded : undefined}
              >
                <span
                  style={
                    {
                      '--p': coursesProgress?.total
                        ? Math.min(1, coursesProgress.loaded / coursesProgress.total)
                        : 0.05
                    } as React.CSSProperties
                  }
                />
              </div>
            </div>
          </section>
          <div className="course-grid" aria-hidden="true">
            {Array.from({ length: 8 }, (_, n) => (
              <div key={n} className="skeleton aspect-4/3 rounded-lg!" />
            ))}
          </div>
        </>
      ) : filteredCourses.length > 0 ? (
        <div
          className="course-grid"
          data-selecting={selectedCourseIds.size > 0 ? 'true' : undefined}
        >
          {filteredCourses.map((course: Course, i) => {
            const mapping = volumeMappings[course.id]
            const isOffline = Boolean(mapping && !mapping.isAvailable)
            const isSelected = selectedCourseIds.has(course.id)
            const meta = sortMeta(course)
            const job = jobStatusByCourse.get(course.id)

            return (
              <article
                key={course.id}
                className="course-card"
                data-selected={isSelected ? 'true' : undefined}
                data-offline={isOffline ? 'true' : undefined}
              >
                <button
                  type="button"
                  className="course-card__open"
                  onClick={() => handleViewContent(course)}
                >
                  <img
                    src={course.image_480x270}
                    alt=""
                    width={480}
                    height={270}
                    className="course-card__image"
                    loading={i < 8 ? 'eager' : 'lazy'}
                    fetchPriority={i === 0 ? 'high' : undefined}
                  />
                  <span className="course-card__body">
                    <span className="course-card__title">{course.title}</span>
                    {meta && <span className="course-card__meta num">{meta}</span>}
                    {mapping && (
                      <span className="course-card__meta">
                        {isOffline ? t.views.courses.offlineDrive : t.views.courses.archivedOn}{' '}
                        {mapping.name}
                      </span>
                    )}
                    {job && (
                      <span className="course-card__status">
                        <span className={jobPillClass(job.status)}>
                          {job.status === 'downloading' || job.status === 'paused'
                            ? `${t.views.downloads.jobs.status[job.status]}, ${job.done} / ${job.total}`
                            : t.views.downloads.jobs.status[job.status]}
                        </span>
                      </span>
                    )}
                  </span>
                </button>
                <label className="course-card__pick">
                  <input
                    type="checkbox"
                    className="check"
                    checked={isSelected}
                    onChange={() => toggleCourseSelect(course.id)}
                  />
                  <span className="visually-hidden">
                    {t('views.courses.selectCourse', { title: course.title })}
                  </span>
                </label>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="card grid gap-2 p-5">
          <h2>{t.views.courses.noCourses}</h2>
          <p className="text-muted">{t.views.courses.fixSearch}</p>
        </div>
      )}
    </div>
  )

  return (
    <>
      {selectedCourse ? renderDetail(selectedCourse) : renderList()}

      {selectedCourse && isPickerOpen && (
        <DownloadPicker
          course={selectedCourse}
          curriculum={curriculum}
          downloadProgress={downloadProgress}
          queuedIds={queuedIds}
          onCancel={() => setIsPickerOpen(false)}
          onConfirm={async (ids) => {
            setIsPickerOpen(false)
            announceQueued(await queueLectures(selectedCourse, curriculum, ids))
          }}
        />
      )}

      {selectedCourse && isDeleteModalOpen && (
        <Dialog
          title={hasLocalFiles ? t.views.courses.delete.title : t.views.courses.delete.noDownloads}
          description={
            hasLocalFiles
              ? t('views.courses.delete.subtitle', { title: `"${selectedCourse.title}"` })
              : `${t.views.courses.delete.noLocalDownloads} "${selectedCourse.title}".`
          }
          onClose={() => setIsDeleteModalOpen(false)}
          closeLabel={t.words.close}
          footer={
            hasLocalFiles ? (
              <>
                <button type="button" className="btn" onClick={() => setIsDeleteModalOpen(false)}>
                  {t.words.cancel}
                </button>
                <button
                  type="button"
                  className="btn btn--danger"
                  onClick={async () => {
                    setIsDeleteModalOpen(false)
                    await window.api.invoke('delete-course-folder', selectedCourse.title)
                    await window.api.invoke('store-delete', `drm_${selectedCourse.id}`)
                    setDownloadProgress((prev) => {
                      const newMap = { ...prev }
                      curriculum.forEach((item) => {
                        delete newMap[item.id]
                      })
                      return newMap
                    })
                  }}
                >
                  <Icon name="trash" size={16} />
                  {t.views.downloads.deleteMenu.deleteAll}
                </button>
              </>
            ) : (
              <button type="button" className="btn" onClick={() => setIsDeleteModalOpen(false)}>
                {t.words.understood}
              </button>
            )
          }
        />
      )}

      {selectedCourse && pinModalConfig?.isOpen && (
        <Dialog
          title={t.views.courses.pin.title}
          description={t('views.courses.pin.subtitle', { volumeName: pinModalConfig.volumeName })}
          onClose={isUnpinning ? undefined : () => setPinModalConfig(null)}
          closeLabel={t.words.close}
          footer={
            <>
              {!isUnpinning && (
                <button
                  type="button"
                  className="btn btn--quiet grow"
                  onClick={() => setPinModalConfig(null)}
                >
                  {t.words.cancel}
                </button>
              )}
              {!isUnpinning && (
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    setIsUnpinning(true)
                    const success = await window.api.invoke(
                      'pin-course',
                      selectedCourse.id,
                      selectedCourse.title,
                      pinModalConfig.volumeId,
                      false
                    )
                    if (success) {
                      const newMappings = await window.api.invoke('get-volume-mappings')
                      setVolumeMappings(newMappings)
                    }
                    setIsUnpinning(false)
                    setPinModalConfig(null)
                  }}
                >
                  {t.views.courses.pin.noMove}
                </button>
              )}
              <button
                type="button"
                className="btn btn--primary"
                disabled={isUnpinning}
                aria-busy={isUnpinning ? 'true' : undefined}
                onClick={async () => {
                  setIsUnpinning(true)
                  const success = await window.api.invoke(
                    'pin-course',
                    selectedCourse.id,
                    selectedCourse.title,
                    pinModalConfig.volumeId,
                    true
                  )
                  if (success) {
                    const newMappings = await window.api.invoke('get-volume-mappings')
                    setVolumeMappings(newMappings)
                  }
                  setIsUnpinning(false)
                  setPinModalConfig(null)
                }}
              >
                {isUnpinning && <Spinner />}
                {isUnpinning ? t.views.courses.pin.moving : t.views.courses.pin.yesMove}
              </button>
            </>
          }
        />
      )}

      {selectedCourse && unpinModalConfig.isOpen && (
        <Dialog
          title={t.views.courses.unpin.title}
          description={t.views.courses.unpin.subtitle}
          onClose={
            isUnpinning ? undefined : () => setUnpinModalConfig({ isOpen: false, type: null })
          }
          closeLabel={t.words.close}
          footer={
            <>
              {!isUnpinning && (
                <button
                  type="button"
                  className="btn btn--quiet grow"
                  onClick={() => setUnpinModalConfig({ isOpen: false, type: null })}
                >
                  {t.words.cancel}
                </button>
              )}
              {!isUnpinning && (
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    setIsUnpinning(true)
                    const success = await window.api.invoke(
                      'unpin-course',
                      selectedCourse.id,
                      selectedCourse.title,
                      false
                    )
                    if (success) {
                      const newMappings = await window.api.invoke('get-volume-mappings')
                      setVolumeMappings(newMappings)
                    }
                    setIsUnpinning(false)
                    setUnpinModalConfig({ isOpen: false, type: null })
                  }}
                >
                  {t.views.courses.unpin.noMove}
                </button>
              )}
              <button
                type="button"
                className="btn btn--primary"
                disabled={isUnpinning}
                aria-busy={isUnpinning ? 'true' : undefined}
                onClick={async () => {
                  setIsUnpinning(true)
                  const success = await window.api.invoke(
                    'unpin-course',
                    selectedCourse.id,
                    selectedCourse.title,
                    true
                  )
                  if (success) {
                    const newMappings = await window.api.invoke('get-volume-mappings')
                    setVolumeMappings(newMappings)
                  }
                  setIsUnpinning(false)
                  setUnpinModalConfig({ isOpen: false, type: null })
                }}
              >
                {isUnpinning && <Spinner />}
                {isUnpinning ? t.views.courses.pin.moving : t.views.courses.unpin.yesMove}
              </button>
            </>
          }
        />
      )}

      {queuedCount !== null && (
        <div className="toast" role="status">
          <p className="font-medium">{t.views.courses.queue.success}</p>
          <p className="mt-1 text-sm text-muted">
            {t('views.courses.queue.addedQueue', { queuedCount })}
          </p>
          <div className="toolbar mt-3">
            {onOpenDownloads && (
              <button type="button" className="btn btn--sm" onClick={onOpenDownloads}>
                {t.components.sidebar.downloads}
              </button>
            )}
            <button
              type="button"
              className="btn btn--sm btn--quiet"
              onClick={() => setQueuedCount(null)}
            >
              {t.words.close}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
