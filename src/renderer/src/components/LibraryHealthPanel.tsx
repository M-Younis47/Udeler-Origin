import { useDownload } from '@renderer/contexts/DownloadContext'
import { useI18n } from '@renderer/contexts/I18nContext'
import React, { useEffect, useState } from 'react'
import {
  Course,
  CurriculumItem,
  IntegrityIssue,
  IntegrityProgress
} from 'src/preload/types/ipc-types'
import { Icon, Spinner } from './ui/Icon'

export const LibraryHealthPanel: React.FC = () => {
  const { handleDownloadItem } = useDownload()
  const { t } = useI18n()
  const [isScanning, setIsScanning] = useState(false)
  const [progress, setProgress] = useState<IntegrityProgress | null>(null)
  const [issues, setIssues] = useState<IntegrityIssue[]>([])
  const [hasScanned, setHasScanned] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)

  useEffect(() => {
    const unsub = window.api.onIntegrityProgress((data) => {
      setProgress(data)
    })
    return () => unsub()
  }, [])

  const runScan = async (): Promise<void> => {
    setIsScanning(true)
    setProgress(null)
    setHasScanned(false)
    setScanError(null)
    try {
      const results = await window.api.invoke('start-integrity-scan')
      setIssues(results)
      setHasScanned(true)
    } catch (err) {
      console.error('Integrity scan failed', err)
      setScanError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsScanning(false)
    }
  }

  const handleRepair = async (issue: IntegrityIssue): Promise<void> => {
    try {
      await window.api.invoke('delete-lecture', issue.courseTitle, issue.lectureId)

      const cachedCourses = (await window.api.invoke('store-get', 'cached_courses')) as Course[]
      const course = cachedCourses.find(
        (c) => c.title.replace(/[<>:"/\\|?*]+/g, '-').trim() === issue.courseTitle
      )

      if (!course) throw new Error('Course not found in cache.')

      const curriculum = (await window.api.invoke(
        'fetch-curriculum',
        course.id
      )) as CurriculumItem[]

      const item = curriculum.find((i) => i.id === issue.lectureId)
      if (!item) throw new Error('Lecture not found in live curriculum.')

      setIssues((prev) => prev.filter((i) => i.lectureId !== issue.lectureId))

      // The folder name from disk is reused as is; the file takes Udemy's lecture number.
      await handleDownloadItem(course, item, issue.chapterTitle, item.object_index ?? 0)
    } catch (err) {
      console.error('Failed to initiate repair:', err)
      setScanError('Repair failed. The course might no longer be available on Udemy.')
    }
  }

  const percent = progress?.total ? Math.round((progress.scanned / progress.total) * 100) : 0

  return (
    <section aria-label={t.components.libraryHealth.title}>
      <div className="rows">
        <div className="row">
          <div className="row__text" role="status">
            {isScanning && progress ? (
              <div className="grid gap-2 max-w-md">
                <div className="flex justify-between text-sm">
                  <span>{t.components.libraryHealth.verifyChecksums}</span>
                  <span className="num text-muted">{percent}%</span>
                </div>
                <div className="meter">
                  <span style={{ '--p': percent / 100 } as React.CSSProperties} />
                </div>
                <span className="text-sm text-muted truncate">{progress.currentFile}</span>
              </div>
            ) : hasScanned && issues.length === 0 ? (
              <span className="pill pill--success">
                <Icon name="check" size={14} />
                {t.components.libraryHealth.healthy}
              </span>
            ) : issues.length > 0 ? (
              <span className="pill pill--error">
                {t('components.libraryHealth.corruptedFiles', { issuesLength: issues.length })}
              </span>
            ) : scanError ? (
              <span className="text-error">{scanError}</span>
            ) : null}
          </div>
          <button
            type="button"
            className="btn btn--primary"
            onClick={runScan}
            disabled={isScanning}
            aria-busy={isScanning ? 'true' : undefined}
          >
            {isScanning ? <Spinner /> : <Icon name="shield" size={16} />}
            {isScanning ? t.components.libraryHealth.scanning : t.components.libraryHealth.runCheck}
          </button>
        </div>

        {issues.map((issue) => (
          <div key={issue.lectureId} className="row">
            <div className="row__text">
              <span className="block truncate">{issue.fileName}</span>
              <p>
                {issue.courseTitle} / {issue.chapterTitle}
              </p>
              <p className="text-error">
                {t('components.libraryHealth.reason', {
                  reason: issue.status.replace(/_/g, ' ')
                })}
              </p>
            </div>

            {issue.status === 'archived_corrupted' ? (
              <button
                type="button"
                className="btn btn--sm btn--danger"
                onClick={() => {
                  window.api.invoke('delete-lecture', issue.courseTitle, issue.lectureId)
                  setIssues((prev) => prev.filter((i) => i.lectureId !== issue.lectureId))
                }}
              >
                <Icon name="trash" size={14} />
                {t.components.libraryHealth.delete}
              </button>
            ) : (
              <button type="button" className="btn btn--sm" onClick={() => handleRepair(issue)}>
                <Icon name="refresh" size={14} />
                {t.components.libraryHealth.autoRepair}
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
