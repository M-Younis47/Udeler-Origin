import { describe, expect, it } from 'vitest'
import type { Course } from 'src/preload/types/ipc-types'
import { sortCourses, updatedDate } from './sortCourses'

const course = (id: number, extra: Partial<Course> = {}): Course => ({
  id,
  title: `Course ${id}`,
  url: `/course/${id}/`,
  image_480x270: '',
  ...extra
})

// Udemy's own order: most recently opened first.
const list: Course[] = [
  course(1, {
    title: 'React',
    lastUpdated: '2025-05-21',
    rating: 4.7,
    lengthMinutes: 5000,
    progress: 10
  }),
  course(2, {
    title: 'algorithms',
    published: '2019-01-01T00:00:00Z',
    rating: 4.5,
    lengthMinutes: 300
  }),
  course(3, { title: 'Python', lastUpdated: '2016-10-17', lengthMinutes: 560, progress: 80 }),
  course(4, { title: 'Bootstrap' })
]
const ids = (cs: Course[]): number[] => cs.map((c) => c.id)

describe('sortCourses', () => {
  it('keeps Udemy order for recently accessed', () => {
    expect(ids(sortCourses(list, 'accessed'))).toEqual([1, 2, 3, 4])
  })

  it('puts the newest update first, using the publish date when Udemy has no update date', () => {
    expect(ids(sortCourses(list, 'updated'))).toEqual([1, 2, 3, 4])
    expect(updatedDate(list[1])).toEqual({ kind: 'published', iso: '2019-01-01T00:00:00Z' })
  })

  it('sorts titles A to Z regardless of case', () => {
    expect(ids(sortCourses(list, 'title'))).toEqual([2, 4, 3, 1])
  })

  it('puts courses missing the value last', () => {
    expect(ids(sortCourses(list, 'rating'))).toEqual([1, 2, 3, 4])
    expect(ids(sortCourses(list, 'shortest'))).toEqual([2, 3, 1, 4])
    expect(ids(sortCourses(list, 'progress'))).toEqual([3, 1, 2, 4])
  })

  it('never changes the list it was given', () => {
    sortCourses(list, 'title')
    expect(ids(list)).toEqual([1, 2, 3, 4])
  })
})
