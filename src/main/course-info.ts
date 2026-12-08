import * as fs from 'fs'
import * as path from 'path'
import type { CourseDetails } from '../preload/types/ipc-types'
import { encryptAndWriteFileSync } from './security/vault'

export const COURSE_INFO_FILE = 'Course info.html'

const escapeHtml = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
  )

/**
 * Keeps Udemy's description formatting (paragraphs, lists, bold, links) and drops
 * anything that could run code: script-like elements, inline event handlers and
 * javascript: links. Udemy sends plain rich text, so this is a guard, not a filter.
 */
export function sanitizeDescriptionHtml(html: string): string {
  const risky = 'script|style|iframe|object|embed|form|link|meta|template'
  return html
    .replace(new RegExp(`<(${risky})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`, 'gi'), '')
    .replace(new RegExp(`<\\/?(${risky})\\b[^>]*>`, 'gi'), '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1="#"')
}

const list = (title: string, items: string[]): string =>
  items.length
    ? `<section><h2>${escapeHtml(title)}</h2><ul>${items
        .map((i) => `<li>${escapeHtml(i)}</li>`)
        .join('')}</ul></section>`
    : ''

const formatMonthYear = (iso?: string): string | undefined => {
  if (!iso) return undefined
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? undefined
    : d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

const formatLength = (minutes?: number): string | undefined => {
  if (!minutes) return undefined
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`
}

/** A self-contained page: it opens in any browser, offline, with no app around it. */
export function renderCourseInfoHtml(d: CourseDetails): string {
  const facts: [string, string | undefined][] = [
    [
      'Rating',
      d.rating
        ? `${d.rating.toFixed(1)} out of 5${d.reviews ? ` (${d.reviews.toLocaleString('en-US')} ratings)` : ''}`
        : undefined
    ],
    ['Students', d.students?.toLocaleString('en-US')],
    ['Length', d.contentInfo || formatLength(d.lengthMinutes)],
    ['Lectures', d.lectures?.toString()],
    ['Last updated', formatMonthYear(d.lastUpdated)],
    ['Language', d.language],
    ['Subtitles', d.captionLanguages.length ? d.captionLanguages.join(', ') : undefined],
    ['Level', d.level],
    ['Category', d.category]
  ]
  const factRows = facts
    .filter(([, v]) => v)
    .map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v!)}</dd>`)
    .join('')

  const instructors = d.instructors.length
    ? `<p class="by">By ${d.instructors
        .map(
          (i) => escapeHtml(i.name) + (i.jobTitle ? `, <span>${escapeHtml(i.jobTitle)}</span>` : '')
        )
        .join('; ')}</p>`
    : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(d.title)}</title>
<style>
  :root { color-scheme: light dark; --ink: #1c2027; --muted: #5d6573; --rule: #dde1e8; --paper: #f7f8fa; }
  @media (prefers-color-scheme: dark) { :root { --ink: #ebeff2; --muted: #a8b0bc; --rule: #2a2e35; --paper: #121417; } }
  body { margin: 0; background: var(--paper); color: var(--ink); font: 16px/1.6 system-ui, sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 48px 24px 80px; }
  h1 { font-size: 2rem; line-height: 1.15; font-weight: 400; margin: 0 0 12px; }
  h2 { font-size: 1.2rem; font-weight: 500; margin: 40px 0 12px; }
  .headline { font-size: 1.1rem; color: var(--muted); margin: 0 0 12px; }
  .by { margin: 0 0 24px; } .by span { color: var(--muted); }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 24px; margin: 0; padding: 16px 0; border-block: 1px solid var(--rule); }
  dt { color: var(--muted); } dd { margin: 0; }
  ul { padding-left: 20px; } li { margin: 4px 0; }
  .description img { max-width: 100%; height: auto; }
  a { color: inherit; }
  footer { margin-top: 48px; color: var(--muted); font-size: 14px; }
</style>
</head>
<body>
<main>
  <h1>${escapeHtml(d.title)}</h1>
  ${d.headline ? `<p class="headline">${escapeHtml(d.headline)}</p>` : ''}
  ${instructors}
  ${factRows ? `<dl>${factRows}</dl>` : ''}
  ${list("What you'll learn", d.objectives)}
  ${list('Requirements', d.requirements)}
  ${list('Who this course is for', d.audience)}
  ${d.descriptionHtml ? `<section><h2>Description</h2><div class="description">${sanitizeDescriptionHtml(d.descriptionHtml)}</div></section>` : ''}
  <footer>Saved by Udeler Origin${d.url ? ` from <a href="${escapeHtml(d.url)}">${escapeHtml(d.url)}</a>` : ''}.</footer>
</main>
</body>
</html>
`
}

/** Writes "Course info.html" into the course folder, encrypted when Vault mode is on. */
export function writeCourseInfo(
  courseDir: string,
  details: CourseDetails,
  vaultKey: Buffer | null
): string {
  fs.mkdirSync(courseDir, { recursive: true })
  const filePath = path.join(courseDir, COURSE_INFO_FILE)
  const html = renderCourseInfoHtml(details)
  if (vaultKey) encryptAndWriteFileSync(filePath, html, vaultKey)
  else fs.writeFileSync(filePath, html, 'utf-8')
  return filePath
}
