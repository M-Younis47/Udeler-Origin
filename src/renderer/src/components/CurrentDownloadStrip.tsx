import { useDownload } from '@renderer/contexts/DownloadContext'
import { useI18n } from '@renderer/contexts/I18nContext'
import { formatSpeed, summarizeJob } from '@renderer/lib/jobs'
import React, { useMemo } from 'react'
import { Icon } from './ui/Icon'

/** The course being downloaded, shown above the course list with one Pause or Resume. */
export const CurrentDownloadStrip: React.FC<{ onOpenDownloads?: () => void }> = ({
  onOpenDownloads
}) => {
  const {
    courseJobs,
    downloadProgress,
    downloadPercentages = {},
    downloadSpeeds = {},
    queuedTasks,
    queueStatus,
    pausedCourseIds,
    pauseQueue,
    resumeQueue
  } = useDownload()
  const { t } = useI18n()

  const pending = useMemo(() => {
    const queuedIds = new Set(queuedTasks.map((q) => q.item.id))
    const paused = new Set(pausedCourseIds)
    const rank = { downloading: 0, queued: 1, paused: 2, failed: 3, done: 4 }
    return courseJobs
      .map((job) => ({
        job,
        summary: summarizeJob(job, {
          progress: downloadProgress,
          percentages: downloadPercentages,
          speeds: downloadSpeeds,
          queuedIds,
          isCoursePaused: paused.has(job.course.id),
          isQueuePaused: queueStatus === 'paused'
        })
      }))
      .filter((entry) => entry.summary.hasPendingWork)
      .sort((a, b) => rank[a.summary.status] - rank[b.summary.status])
  }, [
    courseJobs,
    downloadProgress,
    downloadPercentages,
    downloadSpeeds,
    queuedTasks,
    pausedCourseIds,
    queueStatus
  ])

  if (pending.length === 0) return null
  const { job, summary } = pending[0]
  const isPaused = queueStatus === 'paused'

  return (
    <section className="card strip" aria-label={t.components.globalDownloads.active}>
      <span className="strip__icon">
        <Icon name="download" size={16} />
      </span>
      <div className="strip__body">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
          <strong className="font-semibold truncate">
            {t('views.courses.strip.title', {
              status: t.views.downloads.jobs.status[summary.status],
              title: job.course.title
            })}
          </strong>
          <span className="text-sm text-muted num">
            {t('views.downloads.jobs.lectures', { done: summary.done, total: summary.total })}
            {summary.downloading > 0 && `, ${formatSpeed(summary.speed)}`}
            {pending.length > 1 &&
              `, ${t('views.courses.strip.more', { count: pending.length - 1 })}`}
          </span>
        </div>
        <div
          className={`meter ${isPaused ? 'meter--paused' : ''}`}
          role="progressbar"
          aria-label={job.course.title}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(summary.progress * 100)}
        >
          <span style={{ '--p': summary.progress } as React.CSSProperties} />
        </div>
      </div>
      <div className="toolbar">
        {isPaused ? (
          <button type="button" className="btn" onClick={resumeQueue}>
            <Icon name="play" size={14} />
            {t.views.downloads.resumeAll}
          </button>
        ) : (
          <button type="button" className="btn" onClick={pauseQueue}>
            <Icon name="pause" size={14} />
            {t.views.downloads.pauseAll}
          </button>
        )}
        {onOpenDownloads && (
          <button type="button" className="btn btn--primary" onClick={onOpenDownloads}>
            {t.views.courses.strip.open}
          </button>
        )}
      </div>
    </section>
  )
}
