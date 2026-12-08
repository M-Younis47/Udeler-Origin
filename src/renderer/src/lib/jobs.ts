import type { CourseJob, QueuedDownloadTask } from 'src/preload/types/ipc-types'

export type LectureState =
  'queued' | 'downloading' | 'paused' | 'success' | 'error' | 'drm' | 'removed'

export type JobStatus = 'downloading' | 'queued' | 'paused' | 'done' | 'failed'

export interface JobSummary {
  total: number
  done: number
  failed: number
  drm: number
  downloading: number
  waiting: number
  /** 0 to 1, counting the active lectures' own progress. */
  progress: number
  /** Bytes per second across the course's active lectures. */
  speed: number
  status: JobStatus
  hasPendingWork: boolean
}

export interface JobInputs {
  progress: Record<number, string>
  percentages: Record<number, number>
  speeds: Record<number, number>
  queuedIds: Set<number>
  isCoursePaused: boolean
  isQueuePaused: boolean
}

export function lectureState(task: QueuedDownloadTask, inputs: JobInputs): LectureState {
  const status = inputs.progress[task.item.id]
  if (status === 'downloading' || status === 'success' || status === 'error' || status === 'drm') {
    return status
  }
  if (inputs.queuedIds.has(task.item.id)) return status === 'paused' ? 'paused' : 'queued'
  if (status === 'paused') return 'paused'
  return 'removed'
}

export function summarizeJob(job: CourseJob, inputs: JobInputs): JobSummary {
  let done = 0
  let failed = 0
  let drm = 0
  let downloading = 0
  let waiting = 0
  let activeFraction = 0
  let speed = 0
  let total = 0

  for (const task of job.tasks) {
    const state = lectureState(task, inputs)
    if (state === 'removed') continue
    total++
    if (state === 'success') done++
    else if (state === 'error') failed++
    else if (state === 'drm') drm++
    else if (state === 'downloading') {
      downloading++
      activeFraction += (inputs.percentages[task.item.id] || 0) / 100
      speed += inputs.speeds[task.item.id] || 0
    } else waiting++
  }

  const settled = done + failed + drm
  const progress = total ? Math.min(1, (settled + activeFraction) / total) : 0
  const hasPendingWork = downloading + waiting > 0

  let status: JobStatus
  if (downloading > 0) status = 'downloading'
  else if (waiting > 0) status = inputs.isCoursePaused || inputs.isQueuePaused ? 'paused' : 'queued'
  else if (failed > 0) status = 'failed'
  else status = 'done'

  return { total, done, failed, drm, downloading, waiting, progress, speed, status, hasPendingWork }
}

/** The pill colour for a course's state. */
export function jobPillClass(status: JobStatus): string {
  switch (status) {
    case 'downloading':
      return 'pill pill--accent'
    case 'paused':
      return 'pill pill--caution'
    case 'failed':
      return 'pill pill--error'
    case 'done':
      return 'pill pill--success'
    default:
      return 'pill'
  }
}

export function formatSpeed(bytesPerSec?: number): string {
  if (!bytesPerSec) return '0 KB/s'
  if (bytesPerSec >= 1024 * 1024) return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`
  return `${Math.round(bytesPerSec / 1024)} KB/s`
}

export function formatMinutes(seconds?: number): string {
  if (!seconds) return ''
  const minutes = Math.ceil(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

/** IPC errors arrive as "Error invoking remote method 'x': Error: message". */
export function cleanIpcError(message: string): string {
  return message.replace(/^Error invoking remote method '[^']+':\s*/, '').replace(/^Error:\s*/, '')
}
