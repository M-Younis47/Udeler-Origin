import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  net: { fetch: vi.fn() },
  safeStorage: { isEncryptionAvailable: () => false }
}))

const { renderCourseInfoHtml, sanitizeDescriptionHtml, writeCourseInfo, COURSE_INFO_FILE } =
  await import('./course-info')
const { normalizeCourseDetails, RawCourseDetailsSchema } = await import('./udemy')

const raw = RawCourseDetailsSchema.parse({
  id: 42,
  title: 'Example Course',
  headline: 'Learn the example',
  description: '<p>Hello <strong>world</strong></p>',
  visible_instructors: [{ display_name: 'Example Teacher', job_title: 'Teacher' }],
  avg_rating_recent: 4.72,
  num_reviews: 1200,
  num_subscribers: 5000,
  num_lectures: 10,
  estimated_content_length: 125,
  content_info: '2 total hours',
  last_update_date: '2025-05-21',
  locale: { simple_english_title: 'English' },
  caption_languages: ['English [Auto]', ''],
  what_you_will_learn_data: { items: ['Build things', '  '] },
  requirements_data: { items: [] },
  prerequisites: ['A computer'],
  target_audiences: ['Beginners'],
  primary_category: { title: 'Development' },
  primary_subcategory: { title: 'Web Development' },
  instructional_level: 'All Levels',
  url: '/course/example-course/'
})

describe('normalizeCourseDetails', () => {
  const d = normalizeCourseDetails(raw, 'https://www.udemy.com')

  it('keeps the facts Udemy shows on the course page', () => {
    expect(d.headline).toBe('Learn the example')
    expect(d.instructors).toEqual([{ name: 'Example Teacher', jobTitle: 'Teacher' }])
    expect(d.rating).toBe(4.72)
    expect(d.students).toBe(5000)
    expect(d.lengthMinutes).toBe(125)
    expect(d.language).toBe('English')
    expect(d.category).toBe('Development / Web Development')
    expect(d.url).toBe('https://www.udemy.com/course/example-course/')
  })

  it('drops blank entries and falls back to the older list fields', () => {
    expect(d.objectives).toEqual(['Build things'])
    expect(d.requirements).toEqual(['A computer'])
    expect(d.audience).toEqual(['Beginners'])
    expect(d.captionLanguages).toEqual(['English [Auto]'])
  })

  it('leaves out what Udemy did not send', () => {
    const bare = normalizeCourseDetails(
      RawCourseDetailsSchema.parse({ id: 7 }),
      'https://x.udemy.com'
    )
    expect(bare.title).toBe('Course 7')
    expect(bare.rating).toBeUndefined()
    expect(bare.instructors).toEqual([])
    expect(bare.objectives).toEqual([])
  })
})

describe('the saved "Course info.html"', () => {
  it('strips scripts, event handlers and javascript links from the description', () => {
    const clean = sanitizeDescriptionHtml(
      '<p onclick="steal()">Hi</p><script>alert(1)</script><a href="javascript:alert(1)">x</a>'
    )
    expect(clean).not.toMatch(/script|onclick|javascript:/i)
    expect(clean).toContain('<p>Hi</p>')
  })

  it('escapes plain text fields', () => {
    const d = normalizeCourseDetails(
      RawCourseDetailsSchema.parse({ id: 1, title: '<img src=x onerror=alert(1)>' }),
      'https://www.udemy.com'
    )
    expect(renderCourseInfoHtml(d)).not.toContain('<img src=x')
  })

  it('writes the page into the course folder', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'udeler-info-'))
    try {
      const file = writeCourseInfo(dir, normalizeCourseDetails(raw, 'https://www.udemy.com'), null)
      expect(path.basename(file)).toBe(COURSE_INFO_FILE)
      const html = fs.readFileSync(file, 'utf-8')
      expect(html).toContain('Example Course')
      expect(html).toContain('What you&#39;ll learn')
      expect(html).toContain('<strong>world</strong>')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
