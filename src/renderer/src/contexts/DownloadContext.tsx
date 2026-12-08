import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from 'react'
import type {
  ActiveDownloadInfo,
  AppSettings,
  Course,
  CourseJob,
  CurriculumItem,
  DownloadContextType,
  QueuedDownloadTask,
  QueueLecturesOptions
} from 'src/preload/types/ipc-types'
import { cleanIpcError } from '../lib/jobs'

const DownloadContext = createContext<DownloadContextType | undefined>(undefined)

// One lecture at a time: parallel transfers were tripping connection errors.
const MAX_WORKERS = 1
const QUEUE_KEY = 'saved_queue'
const JOBS_KEY = 'download_jobs'

interface SavedJobs {
  jobs: CourseJob[]
  pausedCourseIds: number[]
}

function isWithinSchedule(settings?: AppSettings): boolean {
  if (!settings?.scheduleEnabled || !settings.scheduleStart || !settings.scheduleEnd) return true
  const now = new Date()
  const current = now.getHours() * 60 + now.getMinutes()
  const [startH, startM] = settings.scheduleStart.split(':').map(Number)
  const [endH, endM] = settings.scheduleEnd.split(':').map(Number)
  const start = startH * 60 + startM
  const end = endH * 60 + endM
  return start < end ? current >= start && current < end : current >= start || current < end
}

function downloadTypeFor(item: CurriculumItem): 'Video' | 'Article' | 'Quiz' | 'File' | 'E-Book' {
  if (item._class === 'quiz') return 'Quiz'
  if (item.asset?.asset_type === 'Article') return 'Article'
  if (item.asset?.asset_type === 'E-Book') return 'E-Book'
  if (item.asset?.asset_type === 'File') return 'File'
  return 'Video'
}

export const DownloadProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // --- STATE THE SCREENS READ ---
  const [downloadProgress, setDownloadProgress] = useState<Record<number, string>>({})
  const [downloadPercentages, setDownloadPercentages] = useState<Record<number, number>>({})
  const [downloadSpeeds, setDownloadSpeeds] = useState<Record<number, number>>({})
  const [downloadErrors, setDownloadErrors] = useState<Record<number, string>>({})
  const [downloadRetries, setDownloadRetries] = useState<
    Record<number, { attempt: number; max: number }>
  >({})
  const [activeDownloads, setActiveDownloads] = useState<Record<number, ActiveDownloadInfo>>({})
  const [queueStatus, setQueueStatus] = useState<'idle' | 'running' | 'paused'>('idle')
  const [queueCount, setQueueCount] = useState<number>(0)
  const [queuedTasks, setQueuedTasks] = useState<QueuedDownloadTask[]>([])
  const [courseJobs, setCourseJobs] = useState<CourseJob[]>([])
  const [pausedCourseIds, setPausedCourseIds] = useState<number[]>([])
  const [isPathAlertOpen, setIsPathAlertOpen] = useState<boolean>(false)

  // --- LIVE STATE THE WORKERS READ ---
  // Callbacks registered once (tray, schedule) must never read a render's
  // snapshot: an old snapshot is why "Stop all" used to leave downloads running.
  const downloadQueue = useRef<QueuedDownloadTask[]>([])
  const downloadProgressRef = useRef<Record<number, string>>({})
  const activeLectures = useRef<Map<number, number>>(new Map())
  const pausedCourses = useRef<Set<number>>(new Set())
  const jobsRef = useRef<CourseJob[]>([])
  const activeWorkers = useRef<number>(0)
  const isQueuePaused = useRef<boolean>(false)
  const manualOverride = useRef<boolean>(false)
  const totalSessionItems = useRef<number>(0)
  const completedSessionItems = useRef<number>(0)
  const processQueueRef = useRef<() => Promise<void>>(async () => {})

  useEffect(() => {
    downloadProgressRef.current = downloadProgress
  }, [downloadProgress])

  const setStatus = useCallback((lectureId: number, status: string | null): void => {
    setDownloadProgress((prev) => {
      const next = { ...prev }
      if (status === null) delete next[lectureId]
      else next[lectureId] = status
      downloadProgressRef.current = next
      return next
    })
  }, [])

  // --- PERSISTENCE ---
  const persistJobs = useCallback((): void => {
    const saved: SavedJobs = {
      jobs: jobsRef.current,
      pausedCourseIds: Array.from(pausedCourses.current)
    }
    window.api.invoke('store-set', JOBS_KEY, saved)
  }, [])

  const updateJobs = useCallback(
    (update: (jobs: CourseJob[]) => CourseJob[]): void => {
      jobsRef.current = update(jobsRef.current)
      setCourseJobs(jobsRef.current)
      persistJobs()
    },
    [persistJobs]
  )

  const syncPausedCourses = useCallback((): void => {
    setPausedCourseIds(Array.from(pausedCourses.current))
    persistJobs()
  }, [persistJobs])

  const syncQueueToDisk = useCallback((): void => {
    setQueuedTasks([...downloadQueue.current])
    setQueueCount(downloadQueue.current.length)
    window.api.invoke('store-set', QUEUE_KEY, downloadQueue.current)
  }, [])

  const refreshQueueStatus = useCallback((): void => {
    const queued = downloadQueue.current.length
    const hasRunnable = downloadQueue.current.some((t) => !pausedCourses.current.has(t.course.id))

    if (isQueuePaused.current) {
      setQueueStatus(queued > 0 || activeWorkers.current > 0 ? 'paused' : 'idle')
    } else if (activeWorkers.current > 0 || hasRunnable) {
      setQueueStatus('running')
    } else if (queued > 0) {
      setQueueStatus('paused')
    } else {
      setQueueStatus('idle')
      manualOverride.current = false
    }
  }, [])

  const kickWorkers = useCallback((): void => {
    const available = Math.max(0, MAX_WORKERS - activeWorkers.current)
    for (let i = 0; i < available; i++) {
      setTimeout(() => void processQueueRef.current(), i * 500)
    }
  }, [])

  // --- PROGRESS FROM THE MAIN PROCESS ---
  useEffect(() => {
    const unsubscribe = window.api.onDownloadProgress((data) => {
      if (data.percentage >= 0) {
        setDownloadPercentages((prev) => ({ ...prev, [data.lectureId]: data.percentage }))
      }
      setDownloadSpeeds((prev) => ({ ...prev, [data.lectureId]: data.speed }))
      setDownloadRetries((prev) => {
        if (data.retryAttempt && data.retryMax) {
          return { ...prev, [data.lectureId]: { attempt: data.retryAttempt, max: data.retryMax } }
        }
        // Bytes are flowing again: the retry worked.
        if (!(data.lectureId in prev)) return prev
        const next = { ...prev }
        delete next[data.lectureId]
        return next
      })
    })
    return () => unsubscribe()
  }, [])

  // --- OS PROGRESS BAR AND TRAY ---
  useEffect(() => {
    window.api.invoke('os-update-queue-menu', queueStatus)

    const activeKeys = Object.keys(activeDownloads)
    const totalActive = activeKeys.length

    if (queueStatus === 'idle' && totalActive === 0) {
      totalSessionItems.current = 0
      completedSessionItems.current = 0
      window.api.invoke('os-set-progress', -1)
      window.api.invoke('os-set-tray-tooltip', 'Udeler Origin - Idle')
    } else {
      const sumOfActivePercentages = activeKeys.reduce(
        (acc, key) => acc + (downloadPercentages[parseInt(key)] || 0),
        0
      )
      const total = totalSessionItems.current || 1
      const completed = completedSessionItems.current
      const globalProgress = Math.min(
        1,
        Math.max(0.01, (completed + sumOfActivePercentages / 100) / total)
      )

      window.api.invoke('os-set-progress', globalProgress)
      window.api.invoke(
        'os-set-tray-tooltip',
        `Udeler: ${totalActive} active, ${queueCount} queued`
      )
    }
  }, [activeDownloads, downloadPercentages, queueCount, queueStatus])

  // --- RESTORE THE LAST SESSION ---
  useEffect(() => {
    const restore = async (): Promise<void> => {
      const [savedQueue, savedJobs] = await Promise.all([
        window.api.invoke('store-get', QUEUE_KEY) as Promise<QueuedDownloadTask[] | undefined>,
        window.api.invoke('store-get', JOBS_KEY) as Promise<SavedJobs | undefined>
      ])

      const queue = Array.isArray(savedQueue) ? savedQueue : []
      let jobs = Array.isArray(savedJobs?.jobs) ? savedJobs.jobs : []

      // A queue saved before jobs existed still becomes one job per course.
      for (const task of queue) {
        if (!jobs.some((j) => j.course.id === task.course.id)) {
          jobs = [...jobs, { course: task.course, tasks: [], addedAt: Date.now() }]
        }
        jobs = jobs.map((j) =>
          j.course.id === task.course.id && !j.tasks.some((t) => t.item.id === task.item.id)
            ? { ...j, tasks: [...j.tasks, task] }
            : j
        )
      }

      // Only jobs with work left are worth showing after a restart.
      const queuedIds = new Set(queue.map((t) => t.item.id))
      jobs = jobs
        .map((j) => ({ ...j, tasks: j.tasks.filter((t) => queuedIds.has(t.item.id)) }))
        .filter((j) => j.tasks.length > 0)

      jobsRef.current = jobs
      setCourseJobs(jobs)
      pausedCourses.current = new Set(
        (savedJobs?.pausedCourseIds || []).filter((id) => jobs.some((j) => j.course.id === id))
      )
      setPausedCourseIds(Array.from(pausedCourses.current))

      if (queue.length > 0) {
        downloadQueue.current = queue
        setQueuedTasks([...queue])
        setQueueCount(queue.length)
        totalSessionItems.current = queue.length
        isQueuePaused.current = true
        setQueueStatus('paused')
      }
    }
    restore()
  }, [])

  const validateDownloadPath = async (): Promise<boolean> => {
    const settings = (await window.api.invoke('store-get', 'app_settings')) as
      { downloadPath?: string } | undefined
    if (!settings || !settings.downloadPath) {
      setIsPathAlertOpen(true)
      return false
    }
    return true
  }

  // --- ONE LECTURE ---
  const handleDownloadItem = async (
    course: Course,
    item: CurriculumItem,
    chapterTitle: string,
    lectureIndex: number,
    chapterIndex?: number
  ): Promise<void> => {
    if (!course) return
    setStatus(item.id, 'downloading')
    setDownloadErrors((prev) => {
      if (!(item.id in prev)) return prev
      const next = { ...prev }
      delete next[item.id]
      return next
    })
    activeLectures.current.set(item.id, course.id)
    setActiveDownloads((prev) => ({
      ...prev,
      [item.id]: { title: item.title, courseTitle: course.title, courseId: course.id }
    }))

    const request = {
      courseId: course.id,
      courseTitle: course.title,
      chapterTitle: chapterTitle || 'Uncategorized',
      chapterIndex,
      lectureId: item.id,
      lectureTitle: item.title,
      lectureIndex,
      type: downloadTypeFor(item),
      timeEstimation: item.asset?.time_estimation
    }

    let outcome: 'success' | 'paused' | 'canceled' | 'failed' = 'failed'

    try {
      const result = await window.api.invoke('start-download', request)
      if (result === 'USER_PAUSED') throw new Error('USER_PAUSED')
      if (result === 'USER_CANCELED') throw new Error('USER_CANCELED')
      setStatus(item.id, 'success')
      outcome = 'success'
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)

      if (errorMessage.includes('USER_PAUSED')) {
        outcome = 'paused'
        // Only a lecture whose course is still a job goes back in line; a course
        // canceled while its pause was in flight stays canceled.
        const stillWanted = jobsRef.current.some(
          (j) => j.course.id === course.id && j.tasks.some((t) => t.item.id === item.id)
        )
        if (stillWanted && !downloadQueue.current.some((q) => q.item.id === item.id)) {
          downloadQueue.current.unshift({
            course,
            item,
            chapterTitle,
            index: lectureIndex,
            chapterIndex
          })
          setStatus(item.id, 'paused')
        } else {
          setStatus(item.id, null)
        }
      } else if (errorMessage.includes('USER_CANCELED')) {
        outcome = 'canceled'
        setStatus(item.id, null)
      } else if (errorMessage.includes('DRM protected')) {
        setStatus(item.id, 'drm')
        window.api.invoke('store-set', `drm_${course.id}.${item.id}`, true)
      } else {
        console.error('Download Failed:', error)
        setStatus(item.id, 'error')
        setDownloadErrors((prev) => ({ ...prev, [item.id]: cleanIpcError(errorMessage) }))
      }
    } finally {
      activeLectures.current.delete(item.id)
      setDownloadRetries((prev) => {
        if (!(item.id in prev)) return prev
        const next = { ...prev }
        delete next[item.id]
        return next
      })
      if (outcome === 'canceled') totalSessionItems.current--
      else if (outcome !== 'paused') completedSessionItems.current++

      setActiveDownloads((prev) => {
        const next = { ...prev }
        delete next[item.id]
        return next
      })
    }
  }

  // --- THE WORKERS ---
  const processQueue = async (): Promise<void> => {
    if (isQueuePaused.current) {
      refreshQueueStatus()
      return
    }
    if (activeWorkers.current >= MAX_WORKERS) return

    const idx = downloadQueue.current.findIndex((t) => !pausedCourses.current.has(t.course.id))
    if (idx === -1) {
      refreshQueueStatus()
      return
    }

    const [nextTask] = downloadQueue.current.splice(idx, 1)
    setQueuedTasks([...downloadQueue.current])
    setQueueCount(downloadQueue.current.length)

    activeWorkers.current++
    refreshQueueStatus()
    void processQueueRef.current()

    try {
      await handleDownloadItem(
        nextTask.course,
        nextTask.item,
        nextTask.chapterTitle,
        nextTask.index,
        nextTask.chapterIndex
      )
    } catch {
      console.error('Worker failed on item', nextTask.item.id)
    } finally {
      activeWorkers.current--
      syncQueueToDisk()
      refreshQueueStatus()
      void processQueueRef.current()
    }
  }
  // Workers started by timers or old callbacks always run the latest version.
  useEffect(() => {
    processQueueRef.current = processQueue
  })

  // --- ADDING WORK ---
  const buildTasks = (
    course: Course,
    curriculum: CurriculumItem[],
    selectedIds: Set<number> | null,
    firstChapterTitle = 'Uncategorized'
  ): QueuedDownloadTask[] => {
    let chapterTitle = firstChapterTitle
    let chapterIndex: number | undefined
    let lectureCounter = 0
    const tasks: QueuedDownloadTask[] = []

    for (const item of curriculum) {
      if (item._class === 'chapter') {
        chapterTitle = item.title
        chapterIndex = item.object_index
        continue
      }
      // Udemy numbers lectures across the whole course and quizzes separately;
      // its own number is used so files match the website. The running count of
      // lectures is only a fallback for items Udemy did not number.
      if (item._class !== 'quiz') lectureCounter++
      const index = item.object_index ?? lectureCounter
      if (item._class === 'quiz') continue
      if (selectedIds && !selectedIds.has(item.id)) continue

      const status = downloadProgressRef.current[item.id]
      if (status === 'downloading' || status === 'success' || status === 'drm') continue
      if (downloadQueue.current.some((q) => q.item.id === item.id)) continue
      if (tasks.some((t) => t.item.id === item.id)) continue

      tasks.push({ course, item, chapterTitle, index, chapterIndex })
    }
    return tasks
  }

  const addTasksToJobs = (tasks: QueuedDownloadTask[]): void => {
    updateJobs((jobs) => {
      const next = jobs.map((j) => ({ ...j, tasks: [...j.tasks] }))
      for (const task of tasks) {
        let job = next.find((j) => j.course.id === task.course.id)
        if (!job) {
          job = { course: task.course, tasks: [], addedAt: Date.now() }
          next.push(job)
        }
        if (!job.tasks.some((t) => t.item.id === task.item.id)) job.tasks.push(task)
      }
      return next
    })
  }

  const enqueue = async (
    tasks: QueuedDownloadTask[],
    options: QueueLecturesOptions = {}
  ): Promise<number> => {
    if (tasks.length === 0) return 0

    const settings = (await window.api.invoke('store-get', 'app_settings')) as
      AppSettings | undefined

    totalSessionItems.current += tasks.length
    downloadQueue.current = options.priority
      ? [...tasks, ...downloadQueue.current]
      : [...downloadQueue.current, ...tasks]

    // A retried lecture shows as waiting again, not as its old failure.
    setDownloadProgress((prev) => {
      const next = { ...prev }
      for (const t of tasks) {
        if (next[t.item.id] === 'error' || next[t.item.id] === 'paused') delete next[t.item.id]
      }
      downloadProgressRef.current = next
      return next
    })

    addTasksToJobs(tasks)

    // Asking for more of a paused course is asking for that course to run.
    let unpaused = false
    for (const t of tasks) {
      if (pausedCourses.current.delete(t.course.id)) unpaused = true
    }
    if (unpaused) syncPausedCourses()

    if (isWithinSchedule(settings) || manualOverride.current) {
      isQueuePaused.current = false
      kickWorkers()
    } else {
      isQueuePaused.current = true
    }

    refreshQueueStatus()
    syncQueueToDisk()
    return tasks.length
  }

  const queueLectures = async (
    course: Course,
    curriculum: CurriculumItem[],
    selectedIds: Set<number> | null,
    options: QueueLecturesOptions = {}
  ): Promise<number> => {
    if (!course || curriculum.length === 0) return 0
    if (!(await validateDownloadPath())) return 0
    return enqueue(buildTasks(course, curriculum, selectedIds), options)
  }

  const startDownloadQueue = async (
    course: Course,
    curriculum: CurriculumItem[],
    currentChapterTitle: string
  ): Promise<number> => {
    if (!course || curriculum.length === 0) return 0
    if (!(await validateDownloadPath())) return 0
    return enqueue(buildTasks(course, curriculum, null, currentChapterTitle))
  }

  const startBatchDownloadQueue = async (
    courseList: { course: Course; curriculum: CurriculumItem[] }[]
  ): Promise<number> => {
    if (courseList.length === 0) return 0
    if (!(await validateDownloadPath())) return 0
    const tasks = courseList.flatMap(({ course, curriculum }) =>
      buildTasks(course, curriculum, null)
    )
    return enqueue(tasks)
  }

  // --- WHOLE-QUEUE CONTROLS ---
  const pauseActive = (predicate: (courseId: number) => boolean): void => {
    for (const [lectureId, courseId] of activeLectures.current) {
      if (predicate(courseId)) window.api.invoke('pause-download', lectureId)
    }
  }

  const pauseQueue = useCallback((): void => {
    manualOverride.current = false
    isQueuePaused.current = true
    // A manual "pause all" pauses each course, so resuming one later runs only that one.
    for (const job of jobsRef.current) pausedCourses.current.add(job.course.id)
    syncPausedCourses()
    pauseActive(() => true)
    refreshQueueStatus()
    syncQueueToDisk()
  }, [refreshQueueStatus, syncPausedCourses, syncQueueToDisk])

  const resumeQueue = useCallback((): void => {
    manualOverride.current = true
    isQueuePaused.current = false
    pausedCourses.current.clear()
    syncPausedCourses()
    refreshQueueStatus()
    kickWorkers()
  }, [kickWorkers, refreshQueueStatus, syncPausedCourses])

  const cancelCourseWork = (courseId: number): void => {
    const removed = downloadQueue.current.filter((t) => t.course.id === courseId)
    downloadQueue.current = downloadQueue.current.filter((t) => t.course.id !== courseId)
    totalSessionItems.current = Math.max(0, totalSessionItems.current - removed.length)

    for (const [lectureId, owner] of activeLectures.current) {
      if (owner === courseId) window.api.invoke('cancel-download', lectureId)
    }

    setDownloadProgress((prev) => {
      const next = { ...prev }
      for (const t of removed) {
        if (next[t.item.id] === 'paused') delete next[t.item.id]
      }
      downloadProgressRef.current = next
      return next
    })
    pausedCourses.current.delete(courseId)
  }

  const cancelQueue = useCallback((): void => {
    manualOverride.current = false
    // Every course with work left is canceled from the live lists, including the
    // lectures transferring right now. Finished jobs stay listed.
    const pendingCourseIds = new Set<number>([
      ...downloadQueue.current.map((t) => t.course.id),
      ...activeLectures.current.values()
    ])
    for (const courseId of pendingCourseIds) cancelCourseWork(courseId)

    downloadQueue.current = []
    isQueuePaused.current = false
    updateJobs((jobs) => jobs.filter((j) => !pendingCourseIds.has(j.course.id)))
    syncPausedCourses()
    syncQueueToDisk()
    refreshQueueStatus()
  }, [refreshQueueStatus, syncPausedCourses, syncQueueToDisk, updateJobs])

  // --- ONE-COURSE CONTROLS ---
  const pauseCourse = useCallback(
    (courseId: number): void => {
      pausedCourses.current.add(courseId)
      syncPausedCourses()
      pauseActive((owner) => owner === courseId)
      refreshQueueStatus()
    },

    [refreshQueueStatus, syncPausedCourses]
  )

  const resumeCourse = useCallback(
    (courseId: number): void => {
      pausedCourses.current.delete(courseId)
      syncPausedCourses()
      // Resuming a course by hand also overrides a paused queue or a closed schedule window.
      manualOverride.current = true
      isQueuePaused.current = false
      refreshQueueStatus()
      kickWorkers()
    },
    [kickWorkers, refreshQueueStatus, syncPausedCourses]
  )

  const cancelCourse = useCallback(
    (courseId: number): void => {
      cancelCourseWork(courseId)
      updateJobs((jobs) => jobs.filter((j) => j.course.id !== courseId))
      syncPausedCourses()
      syncQueueToDisk()
      refreshQueueStatus()
    },

    [refreshQueueStatus, syncPausedCourses, syncQueueToDisk, updateJobs]
  )

  const retryFailed = async (courseId: number): Promise<number> => {
    const job = jobsRef.current.find((j) => j.course.id === courseId)
    if (!job) return 0
    const failed = job.tasks.filter((t) => downloadProgressRef.current[t.item.id] === 'error')
    setDownloadProgress((prev) => {
      const next = { ...prev }
      for (const t of failed) delete next[t.item.id]
      downloadProgressRef.current = next
      return next
    })
    return enqueue(failed, { priority: true })
  }

  const clearFinishedJobs = useCallback((): void => {
    const queuedIds = new Set(downloadQueue.current.map((t) => t.item.id))
    updateJobs((jobs) =>
      jobs.filter((j) =>
        j.tasks.some(
          (t) =>
            queuedIds.has(t.item.id) ||
            activeLectures.current.has(t.item.id) ||
            downloadProgressRef.current[t.item.id] === 'downloading'
        )
      )
    )
  }, [updateJobs])

  // --- QUEUE ORDER ---
  const moveQueueItem = useCallback(
    (fromIndex: number, toIndex: number): void => {
      if (
        fromIndex < 0 ||
        fromIndex >= downloadQueue.current.length ||
        toIndex < 0 ||
        toIndex >= downloadQueue.current.length
      ) {
        return
      }
      const [item] = downloadQueue.current.splice(fromIndex, 1)
      downloadQueue.current.splice(toIndex, 0, item)
      syncQueueToDisk()
    },
    [syncQueueToDisk]
  )

  const prioritizeQueueItem = useCallback(
    (lectureId: number): void => {
      const idx = downloadQueue.current.findIndex((q) => q.item.id === lectureId)
      if (idx > 0) {
        const [item] = downloadQueue.current.splice(idx, 1)
        downloadQueue.current.unshift(item)
        syncQueueToDisk()
      }
    },
    [syncQueueToDisk]
  )

  const removeQueueItem = useCallback(
    (lectureId: number): void => {
      const before = downloadQueue.current.length
      downloadQueue.current = downloadQueue.current.filter((q) => q.item.id !== lectureId)
      if (downloadQueue.current.length < before) {
        totalSessionItems.current = Math.max(0, totalSessionItems.current - 1)
      }
      setStatus(lectureId, null)
      updateJobs((jobs) =>
        jobs
          .map((j) => ({ ...j, tasks: j.tasks.filter((t) => t.item.id !== lectureId) }))
          .filter((j) => j.tasks.length > 0)
      )
      syncQueueToDisk()
      refreshQueueStatus()
    },
    [refreshQueueStatus, setStatus, syncQueueToDisk, updateJobs]
  )

  // --- SCHEDULE AND TRAY ---
  const schedulePause = useCallback((): void => {
    if (manualOverride.current || isQueuePaused.current) return
    isQueuePaused.current = true
    pauseActive(() => true)
    refreshQueueStatus()
    syncQueueToDisk()
  }, [refreshQueueStatus, syncQueueToDisk])

  const scheduleResume = useCallback((): void => {
    manualOverride.current = false
    if (!isQueuePaused.current) return
    // The window opening lifts the schedule's pause, never a course paused by hand.
    isQueuePaused.current = false
    refreshQueueStatus()
    kickWorkers()
  }, [kickWorkers, refreshQueueStatus])

  useEffect(() => {
    const unsubPause = window.api.onSchedulePause(() => {
      if (queueStatus === 'running') schedulePause()
    })

    const unsubResume = window.api.onScheduleResume(() => {
      if (queueStatus === 'paused' && downloadQueue.current.length > 0) {
        scheduleResume()
      } else {
        manualOverride.current = false
      }
    })

    const unsubTray = window.api.onTrayAction((action) => {
      if (action === 'pause') pauseQueue()
      else if (action === 'resume') resumeQueue()
      else if (action === 'cancel') cancelQueue()
    })

    return () => {
      unsubPause()
      unsubResume()
      unsubTray()
    }
  }, [queueStatus, schedulePause, scheduleResume, pauseQueue, resumeQueue, cancelQueue])

  return (
    <DownloadContext.Provider
      value={{
        downloadProgress,
        setDownloadProgress,
        downloadPercentages,
        downloadSpeeds,
        downloadErrors,
        downloadRetries,
        activeDownloads,
        queueStatus,
        queueCount,
        queuedTasks,
        courseJobs,
        pausedCourseIds,
        isPathAlertOpen,
        setIsPathAlertOpen,
        validateDownloadPath,
        handleDownloadItem,
        startDownloadQueue,
        queueLectures,
        startBatchDownloadQueue,
        pauseQueue,
        resumeQueue,
        cancelQueue,
        pauseCourse,
        resumeCourse,
        cancelCourse,
        retryFailed,
        clearFinishedJobs,
        moveQueueItem,
        removeQueueItem,
        prioritizeQueueItem
      }}
    >
      {children}
    </DownloadContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useDownload = (): DownloadContextType => {
  const context = useContext(DownloadContext)
  if (context === undefined) {
    throw new Error('useDownload must be used within a DownloadProvider')
  }
  return context
}
