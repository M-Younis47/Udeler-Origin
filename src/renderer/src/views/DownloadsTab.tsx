import { Icon } from '@renderer/components/ui/Icon'
import { useDownload } from '@renderer/contexts/DownloadContext'
import { useI18n } from '@renderer/contexts/I18nContext'
import {
  formatSpeed,
  jobPillClass,
  JobStatus,
  lectureState,
  LectureState,
  summarizeJob
} from '@renderer/lib/jobs'
import React, { useMemo, useState } from 'react'

interface DownloadsTabProps {
  onBrowseCourses?: () => void
}

const lecturePillClass = (state: LectureState): string =>
  state === 'downloading'
    ? 'pill pill--accent'
    : state === 'success'
      ? 'pill pill--success'
      : state === 'error'
        ? 'pill pill--error'
        : state === 'paused'
          ? 'pill pill--caution'
          : 'pill'

const meterClass = (status: JobStatus): string =>
  status === 'done'
    ? 'meter meter--done'
    : status === 'failed'
      ? 'meter meter--failed'
      : status === 'paused'
        ? 'meter meter--paused'
        : 'meter'

export const DownloadsTab: React.FC<DownloadsTabProps> = ({ onBrowseCourses }) => {
  const {
    downloadProgress,
    downloadPercentages = {},
    downloadSpeeds = {},
    downloadErrors,
    downloadRetries,
    queueStatus,
    queuedTasks = [],
    courseJobs,
    pausedCourseIds,
    removeQueueItem,
    prioritizeQueueItem,
    pauseQueue,
    resumeQueue,
    cancelQueue,
    pauseCourse,
    resumeCourse,
    cancelCourse,
    retryFailed,
    clearFinishedJobs
  } = useDownload()
  const { t } = useI18n()
  const j = t.views.downloads.jobs

  const [toggledJobs, setToggledJobs] = useState<Set<number>>(new Set())

  const queuedIds = useMemo(() => new Set(queuedTasks.map((q) => q.item.id)), [queuedTasks])
  const pausedSet = useMemo(() => new Set(pausedCourseIds), [pausedCourseIds])

  const jobs = useMemo(
    () =>
      [...courseJobs]
        .sort((a, b) => b.addedAt - a.addedAt)
        .map((job) => {
          const inputs = {
            progress: downloadProgress,
            percentages: downloadPercentages,
            speeds: downloadSpeeds,
            queuedIds,
            isCoursePaused: pausedSet.has(job.course.id),
            isQueuePaused: queueStatus === 'paused'
          }
          return { job, inputs, summary: summarizeJob(job, inputs) }
        })
        // The course downloading now comes first, then waiting ones, then finished ones.
        .sort((a, b) => {
          const rank = (s: JobStatus): number =>
            s === 'downloading' ? 0 : s === 'queued' ? 1 : s === 'paused' ? 2 : 3
          return rank(a.summary.status) - rank(b.summary.status)
        }),
    [
      courseJobs,
      downloadProgress,
      downloadPercentages,
      downloadSpeeds,
      queuedIds,
      pausedSet,
      queueStatus
    ]
  )
  const hasFinishedJobs = jobs.some((x) => !x.summary.hasPendingWork)

  // The course that is downloading shows its lectures until the person closes them.
  const isOpen = (courseId: number, status: JobStatus): boolean =>
    toggledJobs.has(courseId) !== (status === 'downloading')

  const toggleJob = (courseId: number): void => {
    setToggledJobs((prev) => {
      const next = new Set(prev)
      if (next.has(courseId)) next.delete(courseId)
      else next.add(courseId)
      return next
    })
  }

  return (
    <div className="container">
      <div className="screen-head">
        <div className="screen-head__title">
          <h1>{t.views.downloads.title}</h1>
          <p>{t.views.downloads.subtitle}</p>
        </div>
        <div className="toolbar">
          <button
            type="button"
            className="btn"
            onClick={pauseQueue}
            disabled={queueStatus !== 'running'}
          >
            <Icon name="pause" size={16} />
            {t.views.downloads.pauseAll}
          </button>
          <button
            type="button"
            className="btn"
            onClick={resumeQueue}
            disabled={queueStatus !== 'paused'}
          >
            <Icon name="play" size={16} />
            {t.views.downloads.resumeAll}
          </button>
          <button
            type="button"
            className="btn btn--danger"
            onClick={cancelQueue}
            disabled={queueStatus === 'idle'}
          >
            <Icon name="stop" size={16} />
            {t.words.stopAll}
          </button>
        </div>
      </div>

      {jobs.length === 0 ? (
        <div className="card p-6 grid gap-3 justify-items-start">
          <p className="text-muted">{j.empty}</p>
          {onBrowseCourses && (
            <button type="button" className="btn btn--primary" onClick={onBrowseCourses}>
              {j.browse}
            </button>
          )}
        </div>
      ) : (
        <ul className="jobs">
          {jobs.map(({ job, inputs, summary }) => {
            const open = isOpen(job.course.id, summary.status)
            const isPaused = summary.status === 'paused'
            const listId = `job-lectures-${job.course.id}`
            const visibleTasks = job.tasks.filter(
              (task) => lectureState(task, inputs) !== 'removed'
            )

            return (
              <li
                key={job.course.id}
                className={`card job ${summary.status === 'downloading' ? 'card--active' : ''}`}
              >
                <div className="job__main">
                  <img
                    src={job.course.image_480x270}
                    alt=""
                    width={480}
                    height={270}
                    className="job__thumb"
                  />

                  <div className="job__body">
                    <div className="job__head">
                      <span className="job__title" title={job.course.title}>
                        {job.course.title}
                      </span>
                      <span className={jobPillClass(summary.status)}>
                        {j.status[summary.status]}
                      </span>
                    </div>
                    <div
                      className={meterClass(summary.status)}
                      role="progressbar"
                      aria-label={job.course.title}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(summary.progress * 100)}
                    >
                      <span style={{ '--p': summary.progress } as React.CSSProperties} />
                    </div>
                    <div className="job__facts">
                      <span>
                        {t('views.downloads.jobs.lectures', {
                          done: summary.done,
                          total: summary.total
                        })}
                      </span>
                      {summary.downloading > 0 && <span>{formatSpeed(summary.speed)}</span>}
                      {summary.failed > 0 && (
                        <span className="text-error">
                          {t('views.downloads.jobs.failed', { count: summary.failed })}
                        </span>
                      )}
                      {summary.drm > 0 && (
                        <span>{t('views.downloads.jobs.drm', { count: summary.drm })}</span>
                      )}
                    </div>
                  </div>

                  <div className="toolbar justify-end">
                    {summary.hasPendingWork &&
                      (isPaused ? (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => resumeCourse(job.course.id)}
                        >
                          <Icon name="play" size={14} />
                          {j.resume}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => pauseCourse(job.course.id)}
                        >
                          <Icon name="pause" size={14} />
                          {j.pause}
                        </button>
                      ))}
                    {summary.failed > 0 && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => retryFailed(job.course.id)}
                      >
                        <Icon name="refresh" size={14} />
                        {j.retry}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn"
                      onClick={() => cancelCourse(job.course.id)}
                      aria-label={
                        summary.hasPendingWork
                          ? `${j.cancel}: ${job.course.title}`
                          : `${j.clearFinished}: ${job.course.title}`
                      }
                    >
                      {summary.hasPendingWork ? j.cancel : t.words.close}
                    </button>
                    <button
                      type="button"
                      className="btn btn--quiet btn--icon"
                      aria-expanded={open}
                      aria-controls={listId}
                      aria-label={open ? j.hideLectures : j.showLectures}
                      title={open ? j.hideLectures : j.showLectures}
                      onClick={() => toggleJob(job.course.id)}
                    >
                      <Icon name={open ? 'chevronUp' : 'chevronDown'} size={14} />
                    </button>
                  </div>
                </div>

                {open && visibleTasks.length > 0 && (
                  <ul id={listId} className="job__lectures">
                    {visibleTasks.map((task) => {
                      const state = lectureState(task, inputs)
                      const error = downloadErrors[task.item.id]
                      const retry = downloadRetries[task.item.id]
                      const isWaiting = state === 'queued' || state === 'paused'
                      const label =
                        state === 'downloading' && retry
                          ? t('views.courses.status.retrying', {
                              attempt: retry.attempt,
                              max: retry.max
                            })
                          : state === 'downloading'
                            ? t('views.downloads.jobs.lecture.downloading', {
                                percent: downloadPercentages[task.item.id] || 0
                              })
                            : j.lecture[state]
                      return (
                        <li key={task.item.id} className="job-lecture">
                          <span className="job-lecture__where">
                            {task.chapterIndex
                              ? t('views.downloads.jobs.where', {
                                  section: task.chapterIndex,
                                  lecture: task.index
                                })
                              : t('views.downloads.jobs.whereLecture', { lecture: task.index })}
                          </span>
                          <span className="min-w-0">
                            <span className="job-lecture__title block" title={task.item.title}>
                              {task.item.title}
                            </span>
                            {state === 'error' && error && (
                              <span className="block text-xs text-error">{error}</span>
                            )}
                          </span>
                          <span
                            className={
                              state === 'downloading' && retry
                                ? 'pill pill--caution'
                                : lecturePillClass(state)
                            }
                          >
                            {label}
                          </span>
                          <span className="job-lecture__actions">
                            {isWaiting && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn--sm btn--icon btn--quiet"
                                  onClick={() => prioritizeQueueItem(task.item.id)}
                                  aria-label={`${j.moveToTop}: ${task.item.title}`}
                                  title={j.moveToTop}
                                >
                                  <Icon name="toTop" size={14} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn--sm btn--icon btn--quiet"
                                  onClick={() => removeQueueItem(task.item.id)}
                                  aria-label={`${j.remove}: ${task.item.title}`}
                                  title={j.remove}
                                >
                                  <Icon name="close" size={14} />
                                </button>
                              </>
                            )}
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {hasFinishedJobs && (
        <div className="flex justify-end mt-3">
          <button type="button" className="btn btn--quiet" onClick={clearFinishedJobs}>
            {j.clearFinished}
          </button>
        </div>
      )}
    </div>
  )
}
