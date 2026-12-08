import type { CurriculumItem } from 'src/preload/types/ipc-types'
import type { TypedTFunction } from '../i18n/types'

/**
 * Udemy's own numbering, so the app reads like the course page:
 * "Section 3: Hooks", lecture "42", "Quiz 2: Recap".
 * Udemy counts lectures across the whole course and quizzes on their own.
 */

export function sectionLabel(t: TypedTFunction, title: string, number?: number): string {
  if (!number) return title
  return String(t('views.courses.sectionLabel', { number, title }))
}

export function itemLabel(t: TypedTFunction, item: CurriculumItem): string {
  if (item._class === 'quiz' && item.object_index) {
    return String(t('views.courses.quizLabel', { number: item.object_index, title: item.title }))
  }
  return item.title
}

/**
 * Lecture numbers for a curriculum: Udemy's number where it gave one, otherwise a
 * running count of lectures (quizzes and sections never take a number).
 */
export function lectureNumbers(curriculum: CurriculumItem[]): Map<number, number> {
  const numbers = new Map<number, number>()
  let count = 0
  for (const item of curriculum) {
    if (item._class === 'chapter' || item._class === 'quiz') continue
    count++
    numbers.set(item.id, item.object_index ?? count)
  }
  return numbers
}
