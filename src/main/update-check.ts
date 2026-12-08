import { app, net } from 'electron'
import { z } from 'zod'
import type { UpdateInfo } from '../preload/types/ipc-types'

/** New versions are published as GitHub releases of this repository. */
export const RELEASES_REPO = 'M-Younis47/Udeler-Origin'
const LATEST_RELEASE_API = `https://api.github.com/repos/${RELEASES_REPO}/releases/latest`
export const RELEASES_PAGE = `https://github.com/${RELEASES_REPO}/releases`

const ReleaseSchema = z
  .object({
    tag_name: z.string(),
    name: z.string().nullable().optional(),
    html_url: z.string().url(),
    body: z.string().nullable().optional(),
    published_at: z.string().nullable().optional(),
    draft: z.boolean().optional(),
    prerelease: z.boolean().optional()
  })
  .loose()

/** "v3.4.1" or "3.4.1-beta" as [3, 4, 1]; anything unreadable is null. */
export function parseVersion(version: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version.trim())
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
}

/** True when `latest` is a higher version than `current`. */
export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseVersion(latest)
  const b = parseVersion(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i]
  }
  return false
}

/** Asks GitHub for the latest release and compares it with this copy of the app. */
export async function checkForUpdate(): Promise<UpdateInfo> {
  const current = app.getVersion()
  const base: UpdateInfo = {
    available: false,
    current,
    latest: null,
    url: RELEASES_PAGE,
    checkedAt: Date.now()
  }
  try {
    const res = await net.fetch(LATEST_RELEASE_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Udeler-Origin/${current}`
      }
    })
    if (!res.ok) return { ...base, error: `GitHub answered ${res.status}` }
    const release = ReleaseSchema.parse(await res.json())
    if (release.draft || release.prerelease) return base
    const latest = release.tag_name.replace(/^v/, '')
    return {
      ...base,
      available: isNewerVersion(latest, current),
      latest,
      url: release.html_url,
      notes: release.body ?? undefined
    }
  } catch (err) {
    console.warn('Update check failed:', err)
    return { ...base, error: err instanceof Error ? err.message : String(err) }
  }
}
