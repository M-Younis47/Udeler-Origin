import type { Course } from 'src/preload/types/ipc-types'

export const COURSE_SORTS = [
  'accessed',
  'updated',
  'enrolled',
  'published',
  'title',
  'rating',
  'students',
  'longest',
  'shortest',
  'progress'
] as const

export type CourseSort = (typeof COURSE_SORTS)[number]

export const isCourseSort = (value: unknown): value is CourseSort =>
  typeof value === 'string' && (COURSE_SORTS as readonly string[]).includes(value)

const time = (iso?: string): number | undefined => {
  if (!iso) return undefined
  const t = Date.parse(iso)
  return Number.isNaN(t) ? undefined : t
}

/**
 * The date shown for "Last updated". Udemy leaves it out for some courses; those
 * fall back to the publish date so they still sort sensibly, and say so.
 */
export function updatedDate(course: Course): { kind: 'updated' | 'published'; iso: string } | null {
  if (course.lastUpdated) return { kind: 'updated', iso: course.lastUpdated }
  if (course.published) return { kind: 'published', iso: course.published }
  return null
}

/**
 * Sorts a copy of the list. Courses missing the value go last; ties keep
 * Udemy's own order (most recently opened first), which is also the
 * "Recently accessed" order.
 */
export function sortCourses(courses: Course[], sort: CourseSort): Course[] {
  if (sort === 'accessed') return [...courses]

  const valueOf = (c: Course): number | string | undefined => {
    switch (sort) {
      case 'updated':
        return time(updatedDate(c)?.iso)
      case 'enrolled':
        return time(c.enrolled)
      case 'published':
        return time(c.published)
      case 'title':
        return c.title
      case 'rating':
        return c.rating
      case 'students':
        return c.students
      case 'longest':
      case 'shortest':
        return c.lengthMinutes
      case 'progress':
        return c.progress
    }
  }

  const ascending = sort === 'title' || sort === 'shortest'

  return courses
    .map((course, index) => ({ course, index, value: valueOf(course) }))
    .sort((a, b) => {
      if (a.value === undefined && b.value === undefined) return a.index - b.index
      if (a.value === undefined) return 1
      if (b.value === undefined) return -1
      let diff: number
      if (typeof a.value === 'string' && typeof b.value === 'string') {
        diff = a.value.localeCompare(b.value, undefined, { numeric: true, sensitivity: 'base' })
      } else {
        diff = (a.value as number) - (b.value as number)
      }
      if (!ascending) diff = -diff
      return diff || a.index - b.index
    })
    .map((entry) => entry.course)
}
