import { net } from 'electron'
import { z } from 'zod'
import type { CourseDetails } from '../preload/types/ipc-types'

/**
 * Marker the renderer looks for in an IPC error message to tell "Udemy rejected
 * the sign-in" apart from a network problem (Electron flattens errors to text).
 */
export const UDEMY_AUTH_ERROR = 'UDEMY_AUTH_INVALID'

class UdemyHttpError extends Error {
  constructor(
    readonly status: number,
    url: string
  ) {
    super(`Udemy API request to ${url} returned status ${status}`)
  }
}

const isAuthRejection = (status: number): boolean => status === 401 || status === 403

export function sanitizeToken(token: string): string {
  if (!token) return ''
  let cleaned = token.trim()
  cleaned = cleaned.replace(/^["']|["']$/g, '').trim()
  cleaned = cleaned.replace(/^Bearer\s+/i, '').trim()
  cleaned = cleaned.replace(/^access_token\s*=\s*/i, '').trim()
  cleaned = cleaned.split(';')[0].trim()
  cleaned = cleaned.replace(/[^\x20-\x7E]/g, '').trim()
  return cleaned
}

// Values the course list can be sorted by. Udemy sends them with the list when
// asked (see COURSE_LIST_FIELDS); any of them may be missing for a given course.
const SortFieldsSchema = {
  last_update_date: z.string().optional().nullable(),
  published_time: z.string().optional().nullable(),
  enrollment_time: z.string().optional().nullable(),
  last_accessed_time: z.string().optional().nullable(),
  avg_rating: z.coerce.number().optional().nullable(),
  num_reviews: z.coerce.number().optional().nullable(),
  num_subscribers: z.coerce.number().optional().nullable(),
  estimated_content_length: z.coerce.number().optional().nullable(),
  num_lectures: z.coerce.number().optional().nullable(),
  completion_ratio: z.coerce.number().optional().nullable()
}

const RawCourseSchema = z
  .object({
    id: z.coerce.number(),
    title: z.string().optional().nullable(),
    published_title: z.string().optional().nullable(),
    url: z.string().optional().nullable(),
    image_480x270: z.string().optional().nullable(),
    image_240x135: z.string().optional().nullable(),
    image_125_H: z.string().optional().nullable(),
    ...SortFieldsSchema,
    course: z
      .object({
        id: z.coerce.number().optional().nullable(),
        title: z.string().optional().nullable(),
        published_title: z.string().optional().nullable(),
        url: z.string().optional().nullable(),
        image_480x270: z.string().optional().nullable(),
        image_240x135: z.string().optional().nullable(),
        image_125_H: z.string().optional().nullable(),
        ...SortFieldsSchema
      })
      .loose()
      .optional()
      .nullable()
  })
  .loose()

/** Requested on the subscribed-courses list so it can be sorted without per-course calls. */
const COURSE_LIST_FIELDS = [
  '@min',
  'title',
  'published_title',
  'url',
  'image_480x270',
  'is_practice_test_course',
  'last_update_date',
  'published_time',
  'enrollment_time',
  'last_accessed_time',
  'avg_rating',
  'num_reviews',
  'num_subscribers',
  'estimated_content_length',
  'num_lectures',
  'completion_ratio'
].join(',')

export const UdemyCourseSchema = RawCourseSchema.transform((item) => {
  const inner = item.course && typeof item.course === 'object' ? item.course : null
  const id = inner?.id ?? item.id
  const title =
    inner?.title || inner?.published_title || item.title || item.published_title || `Course ${id}`
  let url = inner?.url || item.url || `/course/${id}/`
  if (!url.startsWith('http') && !url.startsWith('/')) {
    url = `/${url}`
  }
  const image_480x270 =
    inner?.image_480x270 ||
    inner?.image_240x135 ||
    inner?.image_125_H ||
    item.image_480x270 ||
    item.image_240x135 ||
    item.image_125_H ||
    null

  type TextKey = 'last_update_date' | 'published_time' | 'enrollment_time' | 'last_accessed_time'
  type NumberKey =
    | 'avg_rating'
    | 'num_reviews'
    | 'num_subscribers'
    | 'estimated_content_length'
    | 'num_lectures'
    | 'completion_ratio'
  // Enrollment records nest the course; its own values win over the wrapper's.
  const text = (key: TextKey): string | undefined => inner?.[key] || item[key] || undefined
  const num = (key: NumberKey): number | undefined => {
    const n = inner?.[key] ?? item[key]
    return typeof n === 'number' && Number.isFinite(n) ? n : undefined
  }
  const positive = (n?: number): number | undefined => (n && n > 0 ? n : undefined)

  return {
    id,
    title,
    url,
    image_480x270,
    lastUpdated: text('last_update_date'),
    published: text('published_time'),
    enrolled: text('enrollment_time'),
    lastAccessed: text('last_accessed_time'),
    rating: positive(num('avg_rating')),
    reviews: positive(num('num_reviews')),
    students: positive(num('num_subscribers')),
    lengthMinutes: positive(num('estimated_content_length')),
    lectures: positive(num('num_lectures')),
    progress: num('completion_ratio')
  }
})

export type UdemyCourse = z.infer<typeof UdemyCourseSchema>

export const CurriculumItemSchema = z
  .object({
    _class: z.string(),
    id: z.coerce.number(),
    title: z.string().default('Untitled Lecture'),
    object_index: z.coerce.number().optional().nullable(),
    sort_order: z.coerce.number(),
    is_free: z.boolean().optional().nullable(),
    asset: z
      .object({
        asset_type: z.string().optional().nullable(),
        time_estimation: z.coerce.number().optional().nullable()
      })
      .loose()
      .optional()
      .nullable()
  })
  .loose()

export type CurriculumItem = z.infer<typeof CurriculumItemSchema>

export const getHeaders = (token: string, baseUrl: string): Record<string, string> => {
  const cleanToken = sanitizeToken(token)
  return {
    Authorization: `Bearer ${cleanToken}`,
    Cookie: `access_token=${cleanToken}`,
    Accept: 'application/json, text/plain, */*',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Origin: baseUrl,
    Referer: `${baseUrl}/`,
    'Accept-Language': 'en-US,en;q=0.9'
  }
}

/** How far the course list has loaded: courses received so far, and Udemy's total once known. */
export interface CoursesProgress {
  loaded: number
  total: number | null
}

export async function fetchSubscribedCourses(
  token: string,
  subdomain?: string,
  onProgress?: (progress: CoursesProgress) => void
): Promise<UdemyCourse[]> {
  try {
    const baseUrl = subdomain ? `https://${subdomain}.udemy.com` : 'https://www.udemy.com'
    const headers = getHeaders(token, baseUrl)

    // The three lists overlap, so progress counts distinct courses, and the total is
    // the largest count any list reports.
    const seenIds = new Set<number>()
    let knownTotal: number | null = null
    const reportPage = (pageCourses: UdemyCourse[], count: unknown): void => {
      for (const c of pageCourses) seenIds.add(c.id)
      if (typeof count === 'number' && count > (knownTotal ?? 0)) knownTotal = count
      // An empty first page (an unused list) says nothing yet; "Connecting" stays.
      if (seenIds.size === 0 && knownTotal === null) return
      onProgress?.({
        loaded: seenIds.size,
        total: knownTotal === null ? null : Math.max(knownTotal, seenIds.size)
      })
    }

    // Fetches every page of one endpoint. A failure on the first page is thrown so
    // the caller can tell a rejected token from an empty library; a failure on a
    // later page keeps the pages already read.
    const fetchAllPages = async (url: string): Promise<UdemyCourse[]> => {
      const courses: UdemyCourse[] = []
      let nextUrl: string | null | undefined = url
      let pagesRead = 0

      while (nextUrl) {
        let res: Response
        try {
          res = await net.fetch(nextUrl, { method: 'GET', headers })
        } catch (fetchErr) {
          console.error(`Udemy API network fetch failed for ${nextUrl}:`, fetchErr)
          if (pagesRead === 0) throw fetchErr
          break
        }

        if (!res.ok) {
          console.error(
            `Udemy API request to ${nextUrl} returned status ${res.status}: ${res.statusText}`
          )
          if (pagesRead === 0) throw new UdemyHttpError(res.status, nextUrl)
          break
        }
        pagesRead++

        let rawData: Record<string, unknown>
        try {
          rawData = (await res.json()) as Record<string, unknown>
        } catch (jsonErr) {
          console.error(`Udemy API failed to parse JSON response from ${nextUrl}:`, jsonErr)
          break
        }

        if (!rawData || typeof rawData !== 'object') break

        const rawResults = Array.isArray(rawData.results) ? rawData.results : []
        const pageCourses: UdemyCourse[] = []
        for (const rawItem of rawResults) {
          const parsed = UdemyCourseSchema.safeParse(rawItem)
          if (parsed.success) {
            pageCourses.push(parsed.data)
          } else {
            console.warn('Skipping unparseable course item:', parsed.error)
          }
        }
        courses.push(...pageCourses)
        reportPage(pageCourses, rawData.count)

        if (typeof rawData.next === 'string' && rawData.next.trim() !== '') {
          try {
            const nextUrlObj = new URL(rawData.next, baseUrl)
            nextUrl = nextUrlObj.href
          } catch {
            nextUrl = null
          }
        } else {
          nextUrl = null
        }
      }
      return courses
    }

    const standardUrl = `${baseUrl}/api-2.0/users/me/subscribed-courses/?fields[course]=${COURSE_LIST_FIELDS}&page_size=100&ordering=-last_accessed`
    const enrolledUrl = `${baseUrl}/api-2.0/users/me/subscription-course-enrollments/?page_size=100&fields[course]=${COURSE_LIST_FIELDS}`
    const archivedUrl = `${baseUrl}/api-2.0/users/me/subscribed-courses/?is_archived=true&fields[course]=${COURSE_LIST_FIELDS}&page_size=100`

    const [standardCourses, enrolledCourses, archivedCourses] = await Promise.allSettled([
      fetchAllPages(standardUrl),
      fetchAllPages(enrolledUrl),
      fetchAllPages(archivedUrl)
    ])

    // The standard endpoint answers for every account, so its verdict decides
    // whether the sign-in is valid. The other two legitimately fail for some plans.
    if (standardCourses.status === 'rejected') {
      const reason = standardCourses.reason
      if (reason instanceof UdemyHttpError && isAuthRejection(reason.status)) {
        throw new Error(
          `${UDEMY_AUTH_ERROR}: Udemy rejected the saved sign-in (HTTP ${reason.status}).`
        )
      }
      if (enrolledCourses.status === 'rejected' && archivedCourses.status === 'rejected') {
        throw new Error('Could not reach Udemy to load your courses. Check your connection.')
      }
    }

    const allCourses: UdemyCourse[] = []

    if (standardCourses.status === 'fulfilled') {
      allCourses.push(...standardCourses.value)
    }
    if (enrolledCourses.status === 'fulfilled') {
      allCourses.push(...enrolledCourses.value)
    }
    if (archivedCourses.status === 'fulfilled') {
      allCourses.push(...archivedCourses.value)
    }

    if (allCourses.length === 0) {
      console.warn('No courses found or all endpoints failed.')
    }

    const uniqueCourses = Array.from(new Map(allCourses.map((c) => [c.id, c])).values())
    return uniqueCourses
  } catch (error: unknown) {
    console.error('Udemy API Error:', error)
    if (error instanceof Error && error.message.startsWith(UDEMY_AUTH_ERROR)) throw error
    if (error instanceof Error && error.message.startsWith('Could not reach Udemy')) throw error
    throw new Error('Failed to fetch courses. Your token might be expired or invalid.')
  }
}

/* -------------------------------------------------------------------------- */
/* Course details: what Udemy's course page shows besides the lectures.        */
/* -------------------------------------------------------------------------- */

const optString = z.string().optional().nullable()
const optNumber = z.coerce.number().optional().nullable()
const ItemsDataSchema = z
  .object({ items: z.array(z.string()).optional().nullable() })
  .loose()
  .optional()
  .nullable()
const TitledSchema = z.object({ title: optString }).loose().optional().nullable()

export const RawCourseDetailsSchema = z
  .object({
    id: z.coerce.number(),
    title: optString,
    headline: optString,
    description: optString,
    visible_instructors: z
      .array(z.object({ title: optString, display_name: optString, job_title: optString }).loose())
      .optional()
      .nullable(),
    num_subscribers: optNumber,
    avg_rating: optNumber,
    avg_rating_recent: optNumber,
    rating: optNumber,
    num_reviews: optNumber,
    num_lectures: optNumber,
    estimated_content_length: optNumber,
    content_info: optString,
    last_update_date: optString,
    locale: z
      .object({ title: optString, simple_english_title: optString })
      .loose()
      .optional()
      .nullable(),
    caption_languages: z.array(z.string()).optional().nullable(),
    what_you_will_learn_data: ItemsDataSchema,
    requirements_data: ItemsDataSchema,
    who_should_attend_data: ItemsDataSchema,
    objectives_summary: z.array(z.string()).optional().nullable(),
    objectives: z.array(z.string()).optional().nullable(),
    prerequisites: z.array(z.string()).optional().nullable(),
    target_audiences: z.array(z.string()).optional().nullable(),
    primary_category: TitledSchema,
    primary_subcategory: TitledSchema,
    instructional_level: optString,
    url: optString
  })
  .loose()

const COURSE_DETAIL_FIELDS = [
  'title',
  'headline',
  'description',
  'visible_instructors',
  'num_subscribers',
  'avg_rating',
  'avg_rating_recent',
  'rating',
  'num_reviews',
  'num_lectures',
  'estimated_content_length',
  'content_info',
  'last_update_date',
  'locale',
  'caption_languages',
  'what_you_will_learn_data',
  'requirements_data',
  'who_should_attend_data',
  'objectives_summary',
  'objectives',
  'prerequisites',
  'target_audiences',
  'primary_category',
  'primary_subcategory',
  'instructional_level',
  'url'
].join(',')

const nonEmpty = (list?: (string | null | undefined)[] | null): string[] =>
  (list || []).map((s) => (s || '').trim()).filter(Boolean)

const positive = (n?: number | null): number | undefined =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined

/** Shapes Udemy's raw course record into what the app shows; missing fields stay out. */
export function normalizeCourseDetails(
  raw: z.infer<typeof RawCourseDetailsSchema>,
  baseUrl: string
): CourseDetails {
  const pick = (a: string[], b: string[]): string[] => (a.length ? a : b)
  const url = raw.url ? new URL(raw.url, baseUrl).href : undefined

  return {
    id: raw.id,
    title: raw.title || `Course ${raw.id}`,
    headline: raw.headline?.trim() || undefined,
    descriptionHtml: raw.description?.trim() || undefined,
    instructors: (raw.visible_instructors || [])
      .map((i) => ({
        name: (i.display_name || i.title || '').trim(),
        jobTitle: i.job_title?.trim() || undefined
      }))
      .filter((i) => i.name),
    rating: positive(raw.avg_rating_recent ?? raw.avg_rating ?? raw.rating),
    reviews: positive(raw.num_reviews),
    students: positive(raw.num_subscribers),
    lectures: positive(raw.num_lectures),
    lengthMinutes: positive(raw.estimated_content_length),
    contentInfo: raw.content_info?.trim() || undefined,
    lastUpdated: raw.last_update_date || undefined,
    language: raw.locale?.simple_english_title || raw.locale?.title || undefined,
    captionLanguages: nonEmpty(raw.caption_languages),
    objectives: pick(
      nonEmpty(raw.what_you_will_learn_data?.items),
      pick(nonEmpty(raw.objectives_summary), nonEmpty(raw.objectives))
    ),
    requirements: pick(nonEmpty(raw.requirements_data?.items), nonEmpty(raw.prerequisites)),
    audience: pick(nonEmpty(raw.who_should_attend_data?.items), nonEmpty(raw.target_audiences)),
    category:
      [raw.primary_category?.title, raw.primary_subcategory?.title].filter(Boolean).join(' / ') ||
      undefined,
    level: raw.instructional_level?.trim() || undefined,
    url
  }
}

export async function fetchCourseDetails(
  token: string,
  courseId: number,
  subdomain?: string
): Promise<CourseDetails> {
  const baseUrl = subdomain ? `https://${subdomain}.udemy.com` : 'https://www.udemy.com'
  const apiUrl = `${baseUrl}/api-2.0/courses/${courseId}/?fields[course]=${COURSE_DETAIL_FIELDS}&fields[user]=title,display_name,job_title`

  let response: Response
  try {
    response = await net.fetch(apiUrl, { method: 'GET', headers: getHeaders(token, baseUrl) })
  } catch (fetchErr) {
    console.error(`Course details network error for ${courseId}:`, fetchErr)
    throw new Error('Could not reach Udemy to load the course details.')
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error(`${UDEMY_AUTH_ERROR}: Udemy rejected the saved sign-in (HTTP 401).`)
    }
    throw new Error(`Udemy returned status ${response.status} for the course details.`)
  }

  const parsed = RawCourseDetailsSchema.safeParse(await response.json())
  if (!parsed.success) {
    console.error('Course details in an unexpected shape:', parsed.error)
    throw new Error('Udemy sent the course details in an unexpected format.')
  }
  return normalizeCourseDetails(parsed.data, baseUrl)
}

export async function fetchCourseCurriculum(
  token: string,
  courseId: number,
  subdomain?: string
): Promise<CurriculumItem[]> {
  try {
    const baseUrl = subdomain ? `https://${subdomain}.udemy.com` : 'https://www.udemy.com'
    let apiUrl: string | null | undefined =
      `${baseUrl}/api-2.0/courses/${courseId}/subscriber-curriculum-items/?curriculum_types=chapter,lecture,practice,quiz,role-play&page_size=200&fields[lecture]=title,object_index,is_published,sort_order,created,asset,supplementary_assets,is_free&fields[quiz]=title,object_index,is_published,sort_order,type&fields[practice]=title,object_index,is_published,sort_order&fields[chapter]=title,object_index,is_published,sort_order&fields[asset]=title,filename,asset_type,status,time_estimation,is_external,course_is_drmed,media_sources,download_urls`
    const headers = getHeaders(token, baseUrl)

    const allItems: CurriculumItem[] = []

    while (apiUrl) {
      let response: Response
      try {
        response = await net.fetch(apiUrl, {
          method: 'GET',
          headers
        })
      } catch (fetchErr) {
        console.error(`Curriculum fetch network error for ${apiUrl}:`, fetchErr)
        throw new Error('Failed to fetch course curriculum due to network error.')
      }

      if (!response.ok) {
        console.error(
          `Curriculum API returned HTTP status ${response.status}: ${response.statusText}`
        )
        if (response.status === 401) {
          throw new Error(`${UDEMY_AUTH_ERROR}: Udemy rejected the saved sign-in (HTTP 401).`)
        }
        throw new Error(`Udemy returned status: ${response.status}`)
      }

      let rawData: Record<string, unknown>
      try {
        rawData = (await response.json()) as Record<string, unknown>
      } catch (jsonErr) {
        console.error('Failed to parse curriculum JSON response:', jsonErr)
        throw new Error('Udemy API structure changed. Failed to parse curriculum.')
      }

      if (!rawData || typeof rawData !== 'object' || !Array.isArray(rawData.results)) {
        console.error('Invalid curriculum response structure (missing results array):', rawData)
        throw new Error('Udemy API structure changed. Failed to parse curriculum.')
      }

      for (const rawItem of rawData.results) {
        const parsed = CurriculumItemSchema.safeParse(rawItem)
        if (parsed.success) {
          allItems.push(parsed.data)
        } else {
          console.warn('Skipping unparseable curriculum item:', parsed.error)
        }
      }

      if (typeof rawData.next === 'string' && rawData.next.trim() !== '') {
        try {
          const nextUrlObj = new URL(rawData.next, baseUrl)
          apiUrl = nextUrlObj.href
        } catch {
          apiUrl = null
        }
      } else {
        apiUrl = null
      }
    }

    // Sort strictly by descending sort_order to maintain exact top-to-bottom flow
    return allItems.sort((a, b) => b.sort_order - a.sort_order)
  } catch (error: unknown) {
    console.error('Curriculum Fetch Error:', error)
    throw error instanceof Error ? error : new Error('Failed to fetch course curriculum.')
  }
}
