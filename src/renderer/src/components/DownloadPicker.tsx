import { useI18n } from '@renderer/contexts/I18nContext'
import { formatMinutes } from '@renderer/lib/jobs'
import { lectureNumbers, sectionLabel } from '@renderer/lib/numbering'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { Course, CurriculumItem } from 'src/preload/types/ipc-types'
import { Dialog } from './ui/Dialog'
import { Icon } from './ui/Icon'

interface DownloadPickerProps {
  course: Course
  curriculum: CurriculumItem[]
  downloadProgress: Record<number, string>
  queuedIds: Set<number>
  onCancel: () => void
  onConfirm: (selectedIds: Set<number>) => void
}

type Availability = 'available' | 'saved' | 'drm' | 'queued' | 'downloading'

interface PickerLecture {
  item: CurriculumItem
  availability: Availability
}

interface PickerSection {
  key: string
  title: string
  lectures: PickerLecture[]
}

/** One checkbox that can show a part-selected section. */
const TriCheck: React.FC<{
  checked: boolean
  indeterminate: boolean
  disabled?: boolean
  label: string
  onChange: (next: boolean) => void
}> = ({ checked, indeterminate, disabled, label, onChange }) => {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate
  }, [indeterminate])
  return (
    <input
      ref={ref}
      type="checkbox"
      className="check"
      checked={checked}
      disabled={disabled}
      aria-label={label}
      onChange={(e) => onChange(e.target.checked)}
    />
  )
}

export const DownloadPicker: React.FC<DownloadPickerProps> = ({
  course,
  curriculum,
  downloadProgress,
  queuedIds,
  onCancel,
  onConfirm
}) => {
  const { t } = useI18n()

  const sections = useMemo<PickerSection[]>(() => {
    const out: PickerSection[] = []
    let current: PickerSection = { key: 'start', title: 'Uncategorized', lectures: [] }

    const availabilityOf = (item: CurriculumItem): Availability => {
      const status = downloadProgress[item.id]
      if (status === 'success') return 'saved'
      if (status === 'drm') return 'drm'
      if (status === 'downloading') return 'downloading'
      if (queuedIds.has(item.id)) return 'queued'
      return 'available'
    }

    for (const item of curriculum) {
      if (item._class === 'chapter') {
        if (current.lectures.length > 0) out.push(current)
        current = {
          key: `chapter-${item.id}`,
          title: sectionLabel(t, item.title, item.object_index),
          lectures: []
        }
        continue
      }
      // Quizzes live on Udemy and are never downloaded.
      if (item._class === 'quiz') continue
      current.lectures.push({ item, availability: availabilityOf(item) })
    }
    if (current.lectures.length > 0) out.push(current)
    return out
  }, [curriculum, downloadProgress, queuedIds, t])

  const numbers = useMemo(() => lectureNumbers(curriculum), [curriculum])

  const selectableIds = useMemo(
    () =>
      sections.flatMap((s) =>
        s.lectures.filter((l) => l.availability === 'available').map((l) => l.item.id)
      ),
    [sections]
  )

  const [selected, setSelected] = useState<Set<number>>(() => new Set(selectableIds))
  // The first section with something left to download starts open.
  const [openSections, setOpenSections] = useState<Set<string>>(() => {
    const first = sections.find((s) => s.lectures.some((l) => l.availability === 'available'))
    return new Set(first ? [first.key] : [])
  })

  const toggleIds = (ids: number[], on: boolean): void => {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  const toggleSection = (key: string): void => {
    setOpenSections((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const selectedSeconds = useMemo(
    () =>
      sections
        .flatMap((s) => s.lectures)
        .filter((l) => selected.has(l.item.id))
        .reduce((acc, l) => acc + (l.item.asset?.time_estimation || 0), 0),
    [sections, selected]
  )

  const availabilityLabel: Record<Exclude<Availability, 'available'>, string> = {
    saved: t.components.picker.saved,
    drm: t.components.picker.drm,
    queued: t.components.picker.inQueue,
    downloading: t.components.picker.downloading
  }

  const count = selected.size
  const summary =
    selectedSeconds > 0
      ? t('components.picker.summaryWithTime', {
          count,
          duration: formatMinutes(selectedSeconds)
        })
      : t('components.picker.summary', { count })

  return (
    <Dialog
      size="wide"
      title={t.components.picker.title}
      description={
        <>
          {course.title}. {t.components.picker.subtitle}
        </>
      }
      onClose={onCancel}
      closeLabel={t.words.close}
      footer={
        <>
          <span className="grow text-sm text-muted num" role="status">
            {summary}
          </span>
          <button type="button" className="btn" onClick={onCancel}>
            {t.words.cancel}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={count === 0}
            onClick={() => onConfirm(new Set(selected))}
          >
            <Icon name="download" size={16} />
            {t.components.picker.download}
          </button>
        </>
      }
    >
      {selectableIds.length === 0 ? (
        <p className="py-6 text-muted">{t.components.picker.nothingLeft}</p>
      ) : (
        <>
          <div className="toolbar pb-3">
            <button
              type="button"
              className="btn"
              onClick={() => setSelected(new Set(selectableIds))}
            >
              {t.components.picker.selectAll}
            </button>
            <button type="button" className="btn" onClick={() => setSelected(new Set())}>
              {t.components.picker.selectNone}
            </button>
          </div>

          <div className="picker-sections">
            {sections.map((section) => {
              const ids = section.lectures
                .filter((l) => l.availability === 'available')
                .map((l) => l.item.id)
              const picked = ids.filter((id) => selected.has(id)).length
              const isOpen = openSections.has(section.key)
              const panelId = `picker-${section.key}`
              const allSaved = ids.length === 0

              return (
                <div
                  key={section.key}
                  className="card picker-section"
                  data-open={isOpen ? 'true' : undefined}
                >
                  <div className="picker-section__head">
                    <TriCheck
                      checked={ids.length > 0 && picked === ids.length}
                      indeterminate={picked > 0 && picked < ids.length}
                      disabled={allSaved}
                      label={section.title}
                      onChange={(on) => toggleIds(ids, on)}
                    />
                    <button
                      type="button"
                      className="picker-section__toggle"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleSection(section.key)}
                    >
                      <span
                        className={`flex-1 min-w-0 truncate font-semibold ${allSaved ? 'text-muted' : ''}`}
                      >
                        {section.title}
                      </span>
                      <span
                        className={
                          allSaved
                            ? 'pill pill--success'
                            : picked > 0
                              ? 'pill pill--accent'
                              : 'pill'
                        }
                      >
                        {allSaved
                          ? t.components.picker.saved
                          : t('components.picker.sectionCount', {
                              selected: picked,
                              total: section.lectures.length
                            })}
                      </span>
                      <Icon name="chevronRight" size={14} className="chev" />
                    </button>
                  </div>

                  {isOpen && (
                    <ul id={panelId}>
                      {section.lectures.map(({ item, availability }) => {
                        const isAvailable = availability === 'available'
                        return (
                          <li key={item.id}>
                            <label
                              className="picker-item"
                              data-disabled={isAvailable ? undefined : 'true'}
                            >
                              <input
                                type="checkbox"
                                className="check"
                                checked={isAvailable && selected.has(item.id)}
                                disabled={!isAvailable}
                                onChange={(e) => toggleIds([item.id], e.target.checked)}
                              />
                              <span className="w-10 shrink-0 text-muted num">
                                {numbers.get(item.id)}
                              </span>
                              <span
                                className={`flex-1 min-w-0 truncate ${isAvailable ? '' : 'text-muted'}`}
                              >
                                {item.title}
                              </span>
                              {!isAvailable && (
                                <span
                                  className={
                                    availability === 'saved'
                                      ? 'pill pill--success'
                                      : availability === 'downloading'
                                        ? 'pill pill--accent'
                                        : 'pill'
                                  }
                                >
                                  {availabilityLabel[availability]}
                                </span>
                              )}
                              <span className="w-14 text-right text-muted num shrink-0">
                                {formatMinutes(item.asset?.time_estimation)}
                              </span>
                            </label>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
    </Dialog>
  )
}
