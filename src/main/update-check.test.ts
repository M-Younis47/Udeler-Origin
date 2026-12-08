import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn()
vi.mock('electron', () => ({
  app: { getVersion: () => '3.4.1' },
  net: { fetch: (...args: unknown[]) => fetchMock(...args) }
}))

const { checkForUpdate, isNewerVersion, parseVersion, RELEASES_PAGE } =
  await import('./update-check')

const release = (tag: string): Response =>
  new Response(
    JSON.stringify({
      tag_name: tag,
      name: `Udeler Origin ${tag}`,
      html_url: `https://github.com/M-Younis47/Udeler-Origin/releases/tag/${tag}`,
      body: 'Notes'
    }),
    { status: 200 }
  )

describe('comparing versions', () => {
  it('reads tags with or without a leading v', () => {
    expect(parseVersion('v3.4.1')).toEqual([3, 4, 1])
    expect(parseVersion('3.10.0-beta')).toEqual([3, 10, 0])
    expect(parseVersion('latest')).toBeNull()
  })

  it('compares each part as a number', () => {
    expect(isNewerVersion('3.4.2', '3.4.1')).toBe(true)
    expect(isNewerVersion('3.10.0', '3.9.9')).toBe(true)
    expect(isNewerVersion('4.0.0', '3.99.99')).toBe(true)
    expect(isNewerVersion('3.4.1', '3.4.1')).toBe(false)
    expect(isNewerVersion('3.4.0', '3.4.1')).toBe(false)
    expect(isNewerVersion('nonsense', '3.4.1')).toBe(false)
  })
})

describe('checking GitHub', () => {
  beforeEach(() => fetchMock.mockReset())

  it('reports a newer release with its page', async () => {
    fetchMock.mockResolvedValue(release('v3.5.0'))
    const info = await checkForUpdate()
    expect(info.available).toBe(true)
    expect(info.latest).toBe('3.5.0')
    expect(info.url).toContain('/releases/tag/v3.5.0')
  })

  it('reports nothing when this copy is the latest', async () => {
    fetchMock.mockResolvedValue(release('v3.4.1'))
    expect((await checkForUpdate()).available).toBe(false)
  })

  it('turns a failed request into an error, not a crash', async () => {
    fetchMock.mockResolvedValue(new Response('rate limited', { status: 403 }))
    const info = await checkForUpdate()
    expect(info.available).toBe(false)
    expect(info.error).toContain('403')
    expect(info.url).toBe(RELEASES_PAGE)
  })
})
