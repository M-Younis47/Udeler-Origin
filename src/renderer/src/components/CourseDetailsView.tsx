import { useI18n } from '@renderer/contexts/I18nContext'
import { formatMinutes } from '@renderer/lib/jobs'
import DOMPurify from 'dompurify'
import React, { useMemo } from 'react'
import type { CourseDetails } from 'src/preload/types/ipc-types'
import { Icon } from './ui/Icon'

const monthYear = (iso?: string): string | undefined => {
  if (!iso) return undefined
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? undefined
    : d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
}

/** Subtitle, instructors and the facts Udemy shows under a course title. */
export const CourseFacts: React.FC<{ details: CourseDetails }> = ({ details }) => {
  const { t } = useI18n()
  const d = t.views.courses.details

  const facts: [string, React.ReactNode][] = []
  if (details.rating) {
    facts.push([
      d.rating,
      details.reviews
        ? t('views.courses.details.ratingValue', {
            rating: details.rating.toFixed(1),
            count: details.reviews.toLocaleString()
          })
        : details.rating.toFixed(1)
    ])
  }
  if (details.students) facts.push([d.students, details.students.toLocaleString()])
  const length = details.contentInfo || formatMinutes((details.lengthMinutes || 0) * 60)
  if (length) facts.push([d.length, length])
  const updated = monthYear(details.lastUpdated)
  if (updated) facts.push([d.lastUpdated, updated])
  if (details.language) facts.push([d.language, details.language])
  if (details.level) facts.push([d.level, details.level])

  return (
    <div className="grid gap-2">
      {details.headline && <p className="text-ink-2 max-w-3xl">{details.headline}</p>}
      {details.instructors.length > 0 && (
        <p className="text-xs text-muted">
          {t('views.courses.details.by', {
            names: details.instructors.map((i) => i.name).join(', ')
          })}
          {details.instructors[0].jobTitle && <span>, {details.instructors[0].jobTitle}</span>}
        </p>
      )}
      {facts.length > 0 && (
        <dl className="facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="num">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

const ListSection: React.FC<{ title: string; items: string[]; columns?: boolean }> = ({
  title,
  items,
  columns
}) =>
  items.length === 0 ? null : (
    <section className="card about-card">
      <h2>{title}</h2>
      <ul
        className={`grid gap-x-8 gap-y-2.5 ${columns ? 'grid-cols-2 max-[56rem]:grid-cols-1' : ''}`}
      >
        {items.map((item, i) => (
          <li key={i} className="flex gap-2.5 text-ink-2">
            <Icon
              name={columns ? 'check' : 'chevronRight'}
              size={15}
              className={`mt-0.5 ${columns ? 'text-accent' : 'text-muted'}`}
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
  )

/** The "About this course" panel: what you'll learn, requirements, audience, description. */
export const CourseAbout: React.FC<{ details: CourseDetails }> = ({ details }) => {
  const { t } = useI18n()
  const d = t.views.courses.details

  const descriptionHtml = useMemo(
    () =>
      details.descriptionHtml
        ? DOMPurify.sanitize(details.descriptionHtml, {
            ALLOWED_TAGS: [
              'p',
              'br',
              'strong',
              'b',
              'em',
              'i',
              'u',
              'ul',
              'ol',
              'li',
              'a',
              'h2',
              'h3',
              'h4',
              'blockquote',
              'code',
              'pre'
            ],
            ALLOWED_ATTR: ['href', 'target', 'rel']
          })
        : '',
    [details.descriptionHtml]
  )

  const hasAnything =
    details.objectives.length ||
    details.requirements.length ||
    details.audience.length ||
    descriptionHtml

  const facts: [string, string][] = []
  if (details.rating) facts.push([d.rating, details.rating.toFixed(1)])
  if (details.students) facts.push([d.students, details.students.toLocaleString()])
  const length = details.contentInfo || formatMinutes((details.lengthMinutes || 0) * 60)
  if (length) facts.push([d.length, length])
  if (details.language) facts.push([d.language, details.language])
  if (details.captionLanguages.length > 0) {
    // Udemy lists dozens of machine-made subtitles; the first few say enough.
    const shown = details.captionLanguages.slice(0, 3).map((l) => l.replace(/\s*\[Auto\]/, ''))
    const rest = details.captionLanguages.length - shown.length
    facts.push([
      d.subtitles,
      rest > 0
        ? String(t('views.courses.details.subtitlesMore', { list: shown.join(', '), count: rest }))
        : shown.join(', ')
    ])
  }
  if (details.level) facts.push([d.level, details.level])
  if (details.category) facts.push([d.category, details.category])

  return (
    <div className="about-layout">
      <div className="min-w-0">
        {!hasAnything && <p className="card about-card text-muted">{d.none}</p>}

        <ListSection title={d.learn} items={details.objectives} columns />
        <ListSection title={d.requirements} items={details.requirements} />
        <ListSection title={d.audience} items={details.audience} />

        {descriptionHtml && (
          <section className="card about-card">
            <h2>{d.description}</h2>
            <div className="prose" dangerouslySetInnerHTML={{ __html: descriptionHtml }} />
          </section>
        )}
      </div>

      {(facts.length > 0 || details.url) && (
        <aside className="card about-card grid gap-4" aria-label={d.aboutTab}>
          {facts.length > 0 && (
            <dl className="facts--list">
              {facts.map(([label, value]) => (
                <React.Fragment key={label}>
                  <dt className="text-muted">{label}</dt>
                  <dd className="m-0">{value}</dd>
                </React.Fragment>
              ))}
            </dl>
          )}
          {details.url && (
            <button
              type="button"
              className="btn w-full"
              onClick={() => window.open(details.url, '_blank')}
            >
              {d.openOnUdemy}
              <Icon name="external" size={13} />
            </button>
          )}
        </aside>
      )}
    </div>
  )
}
