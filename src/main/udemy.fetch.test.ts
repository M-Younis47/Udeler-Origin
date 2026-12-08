import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn()
vi.mock('electron', () => ({ net: { fetch: (...args: unknown[]) => fetchMock(...args) } }))

const { fetchSubscribedCourses, UDEMY_AUTH_ERROR } = await import('./udemy')

const jsonResponse = (status: number, body: unknown): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    json: async () => body
  }) as Response

describe('fetchSubscribedCourses', () => {
  beforeEach(() => {
    fetchMock.mockReset()
  })

  it('rejects with the auth marker when Udemy refuses the token', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(401, { detail: 'Authentication credentials were not provided.' })
    )

    await expect(fetchSubscribedCourses('bad-token')).rejects.toThrow(UDEMY_AUTH_ERROR)
  })

  it('returns the courses when the standard endpoint answers', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('subscription-course-enrollments')) return jsonResponse(403, {})
      if (url.includes('is_archived=true')) return jsonResponse(200, { results: [], next: null })
      return jsonResponse(200, {
        results: [{ id: 7, title: 'Example Course', url: '/course/example/' }],
        next: null
      })
    })

    const courses = await fetchSubscribedCourses('good-token')
    expect(courses).toEqual([
      { id: 7, title: 'Example Course', url: '/course/example/', image_480x270: null }
    ])
  })

  it('reports a connection problem when every endpoint is unreachable', async () => {
    fetchMock.mockRejectedValue(new Error('net::ERR_INTERNET_DISCONNECTED'))

    await expect(fetchSubscribedCourses('any-token')).rejects.toThrow('Could not reach Udemy')
  })
})
