import type {
  CoursesProgress,
  DownloadedFile,
  IntegrityProgress,
  IpcChannels,
  UpdateInfo
} from '../../../preload/types/ipc-types'

declare global {
  interface Window {
    api: {
      invoke: <Channel extends keyof IpcChannels>(
        channel: Channel,
        ...args: IpcChannels[Channel]['args']
      ) => Promise<IpcChannels[Channel]['returns']>

      onDownloadProgress: (
        callback: (data: {
          lectureId: number
          /** -1 while a lecture waits to retry: keep the last value. */
          percentage: number
          speed: number
          retryAttempt?: number
          retryMax?: number
        }) => void
      ) => () => void
      onSchedulePause: (callback: () => void) => () => void
      onScheduleResume: (callback: () => void) => () => void
      onTrayAction: (callback: (action: 'pause' | 'resume' | 'cancel') => void) => () => void
      onNavigateCourse: (callback: (courseId: number) => void) => () => void
      onPlayRecentMedia: (callback: (file: DownloadedFile) => void) => () => void
      onUpdateAvailable: (callback: (info: UpdateInfo) => void) => () => void
      onCoursesProgress: (callback: (data: CoursesProgress) => void) => () => void
      onIntegrityProgress: (callback: (data: IntegrityProgress) => void) => () => void
      onVolumeMappingsUpdated: (
        callback: (mappings: Record<number, CourseVolumeMapping>) => void
      ) => () => void
    }
  }
}
