import { SubtitleLanguagesDialog } from '@renderer/components/SubtitleLanguagesDialog'
import { useSubtitleSummary } from '@renderer/lib/subtitleLanguages'
import { Dialog } from '@renderer/components/ui/Dialog'
import { Icon, IconName, Spinner } from '@renderer/components/ui/Icon'
import { useI18n } from '@renderer/contexts/I18nContext'
import React, { useEffect, useState } from 'react'

export interface SettingsTabProps {
  onDirtyChange?: (isDirty: boolean) => void
  registerSaveRef?: (save: () => Promise<boolean>) => void
  registerResetRef?: (reset: () => void) => void
}

interface SettingsState {
  downloadPath: string
  videoQuality: string
  skipAttachments: boolean
  skipSubtitles: boolean
  /** Language codes of the subtitles to save; empty or missing saves all. */
  subtitleLanguages?: string[]
  autoRetry: boolean
  maxKbps: number
  scheduleEnabled: boolean
  scheduleStart: string
  scheduleEnd: string
  closeToTray: boolean
  vaultMode: boolean
  /** Look for a newer release on GitHub; on unless switched off. */
  checkUpdates?: boolean
}

const Chevron: React.FC = () => <Icon name="chevronDown" size={14} />

/** Download speed limits offered, in KB/s; 0 is no limit. */
const SPEED_LIMITS = [128, 256, 512, 1024, 2048, 4096, 8192, 0]

/** One Windows-style setting: icon, name and description, its control on the right. */
const Row: React.FC<{
  icon?: IconName
  title: React.ReactNode
  desc?: React.ReactNode
  control: React.ReactNode
  htmlFor?: string
  /** A row inside the card above it, lined up with that card's text. */
  sub?: boolean
}> = ({ icon, title, desc, control, htmlFor, sub }) => (
  <div className={`setting ${sub ? 'setting--sub' : ''}`}>
    {icon && <Icon name={icon} size={18} className="setting__icon" />}
    <div className="setting__text">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="setting__title">
          {title}
        </label>
      ) : (
        <span className="setting__title">{title}</span>
      )}
      {desc && <span className="setting__desc">{desc}</span>}
    </div>
    <div className="setting__control">{control}</div>
  </div>
)

/** A setting that is a switch: the whole row toggles it. */
const Toggle: React.FC<{
  icon: IconName
  title: string
  desc?: string
  checked: boolean
  stateLabel: string
  onChange: (next: boolean) => void
}> = ({ icon, title, desc, checked, stateLabel, onChange }) => (
  <label className="setting cursor-pointer">
    <Icon name={icon} size={18} className="setting__icon" />
    <span className="setting__text">
      <span className="setting__title">{title}</span>
      {desc && <span className="setting__desc">{desc}</span>}
    </span>
    <span className="setting__control toggle">
      {stateLabel}
      <input
        type="checkbox"
        role="switch"
        className="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </span>
  </label>
)

export const SettingsTab: React.FC<SettingsTabProps> = ({
  onDirtyChange,
  registerSaveRef,
  registerResetRef
}) => {
  // --- STATES ---
  const [appSettings, setAppSettings] = useState<SettingsState>({
    downloadPath: '',
    videoQuality: 'Auto',
    skipAttachments: false,
    skipSubtitles: false,
    subtitleLanguages: [],
    autoRetry: false,
    maxKbps: 0,
    scheduleEnabled: false,
    scheduleStart: '01:00',
    scheduleEnd: '06:00',
    closeToTray: false,
    vaultMode: false,
    checkUpdates: true
  })
  const [savedSettings, setSavedSettings] = useState<SettingsState | null>(null)
  const { currentLocale, setLocale, availableLocales, t } = useI18n()
  const [isSavingSettings, setIsSavingSettings] = useState<boolean>(false)
  const [justSaved, setJustSaved] = useState<boolean>(false)

  const [isMoveModalOpen, setIsMoveModalOpen] = useState<boolean>(false)
  const [isSubtitleDialogOpen, setIsSubtitleDialogOpen] = useState<boolean>(false)
  const subtitleSummary = useSubtitleSummary()
  const [pendingPath, setPendingPath] = useState<string>('')
  const [isMovingFiles, setIsMovingFiles] = useState<boolean>(false)
  const [moveError, setMoveError] = useState<string | null>(null)

  const [reclaimedBytes, setReclaimedBytes] = useState<number>(0)
  const [isCleaning, setIsCleaning] = useState<boolean>(false)
  const [gcResult, setGcResult] = useState<{ purgedCount: number; freedBytes: number } | null>(null)
  const [logsMessage, setLogsMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const qualityOptions = [
    { id: 'Auto', label: t.views.settings.quality.auto },
    { id: 'Highest', label: t.views.settings.quality.highest },
    { id: '1080p', label: '1080p' },
    { id: '720p', label: '720p' },
    { id: '480p', label: '480p' },
    { id: '360p', label: '360p' },
    { id: 'Lowest', label: t.views.settings.quality.lowest }
  ]

  // --- INITIALIZATION ---
  useEffect(() => {
    const loadSettings = async (): Promise<void> => {
      let current = (await window.api.invoke('store-get', 'app_settings')) as
        SettingsState | undefined
      if (!current || !current.downloadPath) {
        try {
          const defaultPath = (await window.api.invoke('get-default-download-path')) as string
          current = {
            downloadPath: defaultPath,
            videoQuality: 'Auto',
            skipAttachments: false,
            skipSubtitles: false,
            subtitleLanguages: [],
            autoRetry: false,
            maxKbps: 0,
            scheduleEnabled: false,
            scheduleStart: '01:00',
            scheduleEnd: '06:00',
            closeToTray: false,
            vaultMode: false,
            checkUpdates: true,
            ...(current || {})
          }
        } catch (e) {
          console.warn('Could not retrieve default download path', e)
        }
      }
      if (current) {
        // Settings saved before update checks existed have them on.
        current = { ...current, checkUpdates: current.checkUpdates ?? true }
        setAppSettings(current)
        setSavedSettings(current)
      }
    }
    loadSettings()
    window.api.invoke('get-storage-stats').then(setReclaimedBytes)
  }, [])

  const isDirty = savedSettings
    ? JSON.stringify(appSettings) !== JSON.stringify(savedSettings)
    : false

  useEffect(() => {
    if (!savedSettings) return
    onDirtyChange?.(isDirty)
  }, [isDirty, savedSettings, onDirtyChange])

  // --- HANDLERS ---
  const handleExportLogs = async (): Promise<void> => {
    try {
      const success = await window.api.invoke('export-debug-logs')
      if (success) setLogsMessage({ ok: true, text: t.views.settings.debug.saved })
    } catch (error) {
      console.error('Failed to export logs:', error)
      setLogsMessage({ ok: false, text: t.views.settings.debug.failed })
    }
  }

  const handleSelectFolder = async (): Promise<void> => {
    const newPath = await window.api.invoke('select-folder')
    if (!newPath) return

    const currentPath = appSettings.downloadPath

    if (currentPath && currentPath !== newPath) {
      setPendingPath(newPath)
      setIsMoveModalOpen(true)
    } else {
      setAppSettings((prev) => ({ ...prev, downloadPath: newPath }))
    }
  }

  const handleConfirmMove = async (shouldMove: boolean): Promise<void> => {
    if (shouldMove) {
      setIsMovingFiles(true)
      try {
        await window.api.invoke('moveDownloadsFolder', appSettings.downloadPath, pendingPath)
      } catch (error) {
        console.error('Failed to move files:', error)
        setMoveError(
          error instanceof Error ? error.message : 'An unknown error occurred while moving files.'
        )
        setTimeout(() => setMoveError(null), 8000)
        setIsMovingFiles(false)
        return
      } finally {
        setIsMovingFiles(false)
      }
    }

    const updatedSettings = { ...appSettings, downloadPath: pendingPath }
    setAppSettings(updatedSettings)
    setSavedSettings(updatedSettings)
    onDirtyChange?.(false)
    setIsMoveModalOpen(false)
    setPendingPath('')

    await window.api.invoke('store-set', 'app_settings', updatedSettings)
  }

  const handleSaveSettings = async (): Promise<boolean> => {
    setIsSavingSettings(true)
    try {
      await window.api.invoke('store-set', 'app_settings', appSettings)
      setSavedSettings(appSettings)
      onDirtyChange?.(false)
      setJustSaved(true)
      setTimeout(() => setJustSaved(false), 2500)
      return true
    } catch (error) {
      console.error('Failed to save settings', error)
      return false
    } finally {
      setIsSavingSettings(false)
    }
  }

  const handleResetSettings = (): void => {
    if (savedSettings) {
      setAppSettings(savedSettings)
      onDirtyChange?.(false)
    }
  }

  useEffect(() => {
    registerSaveRef?.(handleSaveSettings)
    registerResetRef?.(handleResetSettings)
  })

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }

  const handleRunGC = async (): Promise<void> => {
    setIsCleaning(true)
    setGcResult(null)
    try {
      const result = await window.api.invoke('run-garbage-collector')
      setGcResult(result)
      setReclaimedBytes(result.newTotalReclaimed)
    } catch (error) {
      console.error('GC failed:', error)
    } finally {
      setIsCleaning(false)
      setTimeout(() => setGcResult(null), 8000)
    }
  }

  const p = t.views.settings.preferences

  // Speed limits in KB/s, 0 meaning none. A value saved by an older version that is not
  // in the list stays selectable, so opening Settings never changes it by itself.
  const speedOptions = SPEED_LIMITS.includes(appSettings.maxKbps || 0)
    ? SPEED_LIMITS
    : [...SPEED_LIMITS.slice(0, -1), appSettings.maxKbps, 0].sort((a, b) =>
        a === 0 ? 1 : b === 0 ? -1 : a - b
      )
  const speedLabel = (kbps: number): string =>
    kbps === 0 ? t.words.unlimited : kbps >= 1024 ? `${kbps / 1024} MB/s` : `${kbps} KB/s`

  type SwitchKey =
    | 'skipAttachments'
    | 'skipSubtitles'
    | 'autoRetry'
    | 'closeToTray'
    | 'vaultMode'
    | 'scheduleEnabled'
    | 'checkUpdates'
  const switchProps = (
    id: SwitchKey
  ): { checked: boolean; stateLabel: string; onChange: (next: boolean) => void } => ({
    checked: Boolean(appSettings[id]),
    stateLabel: appSettings[id] ? t.words.on : t.words.off,
    onChange: (next) => setAppSettings((prev) => ({ ...prev, [id]: next }))
  })

  return (
    <div className="container">
      <div className="screen-head">
        <div className="screen-head__title">
          <h1>{t.views.settings.title}</h1>
        </div>
        <div className="toolbar" role="status">
          {justSaved && (
            <span className="pill pill--success">{t.views.settings.buttons.savedSuccess}</span>
          )}
          {isDirty && !justSaved && (
            <span className="pill pill--caution">{t.views.settings.unsaved}</span>
          )}
          {isDirty && (
            <button type="button" className="btn" onClick={handleResetSettings}>
              {t.views.settings.buttons.discard}
            </button>
          )}
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleSaveSettings}
            disabled={isSavingSettings || !isDirty}
            aria-busy={isSavingSettings ? 'true' : undefined}
          >
            {isSavingSettings ? <Spinner /> : <Icon name="check" size={16} />}
            {t.views.settings.buttons.saveAll}
          </button>
        </div>
      </div>

      <div className="settings-columns">
        <div>
          {/* --- Downloads --- */}
          <section className="settings-group" aria-labelledby="set-downloads">
            <h2 id="set-downloads">{p.downloadPref}</h2>
            <div className="settings-list">
              <Row
                icon="folder"
                title={t.views.settings.location.downloadLocation}
                desc={appSettings.downloadPath}
                control={
                  <button type="button" className="btn" onClick={handleSelectFolder}>
                    {t.views.settings.location.browse}
                  </button>
                }
              />
              <Row
                icon="video"
                title={p.videoQual}
                desc={p.videoQualDesc}
                htmlFor="set-quality"
                control={
                  <div className="select w-52">
                    <select
                      id="set-quality"
                      className="field"
                      value={appSettings.videoQuality}
                      onChange={(e) =>
                        setAppSettings((prev) => ({ ...prev, videoQuality: e.target.value }))
                      }
                    >
                      {qualityOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <Chevron />
                  </div>
                }
              />
              <Toggle
                {...switchProps('skipAttachments')}
                icon="paperclip"
                title={p.skipAttachments}
                desc={p.skipAttachmentsDesc}
              />
              {/* The languages belong to the subtitles switch, as one card. */}
              <div className="setting-stack">
                <Toggle
                  {...switchProps('skipSubtitles')}
                  icon="captions"
                  title={p.skipSub}
                  desc={p.skipSubDesc}
                />
                {!appSettings.skipSubtitles && (
                  <Row
                    sub
                    title={t.views.settings.subtitles.title}
                    desc={subtitleSummary(appSettings.subtitleLanguages ?? [])}
                    control={
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setIsSubtitleDialogOpen(true)}
                      >
                        {t.views.settings.subtitles.choose}
                      </button>
                    }
                  />
                )}
              </div>
              <Toggle
                {...switchProps('autoRetry')}
                icon="refresh"
                title={p.autoRetry}
                desc={p.autoRetryDesc}
              />
            </div>
          </section>

          {/* --- Network and schedule --- */}
          <section className="settings-group" aria-labelledby="set-network">
            <h2 id="set-network">{t.views.settings.network.title}</h2>
            <div className="settings-list">
              <Row
                icon="gauge"
                title={t.views.settings.network.maxDownload}
                desc={t.views.settings.network.speedDesc}
                htmlFor="set-speed"
                control={
                  <div className="select w-40">
                    <select
                      id="set-speed"
                      className="field"
                      value={String(appSettings.maxKbps || 0)}
                      onChange={(e) =>
                        setAppSettings((prev) => ({ ...prev, maxKbps: Number(e.target.value) }))
                      }
                    >
                      {speedOptions.map((kbps) => (
                        <option key={kbps} value={String(kbps)}>
                          {speedLabel(kbps)}
                        </option>
                      ))}
                    </select>
                    <Chevron />
                  </div>
                }
              />
              {/* The times belong to the switch above them, as one card that opens. */}
              <div className="setting-stack">
                <Toggle
                  {...switchProps('scheduleEnabled')}
                  icon="clock"
                  title={t.views.settings.schedule.enable}
                  desc={
                    appSettings.scheduleEnabled
                      ? String(
                          t('views.settings.schedule.between', {
                            start: appSettings.scheduleStart || '00:00',
                            end: appSettings.scheduleEnd || '23:59'
                          })
                        )
                      : t.views.settings.schedule.enableDesc
                  }
                />
                {appSettings.scheduleEnabled && (
                  <Row
                    sub
                    title={t.views.settings.schedule.window}
                    desc={t.views.settings.schedule.windowDesc}
                    control={
                      <span className="flex items-center gap-2 text-sm text-ink-2">
                        <label htmlFor="set-start">{t.views.settings.schedule.from}</label>
                        <input
                          id="set-start"
                          type="time"
                          className="field w-32 num"
                          value={appSettings.scheduleStart || '00:00'}
                          onChange={(e) =>
                            setAppSettings((prev) => ({ ...prev, scheduleStart: e.target.value }))
                          }
                        />
                        <label htmlFor="set-end">{t.views.settings.schedule.to}</label>
                        <input
                          id="set-end"
                          type="time"
                          className="field w-32 num"
                          value={appSettings.scheduleEnd || '23:59'}
                          onChange={(e) =>
                            setAppSettings((prev) => ({ ...prev, scheduleEnd: e.target.value }))
                          }
                        />
                      </span>
                    }
                  />
                )}
              </div>
            </div>
          </section>
        </div>

        <div>
          {/* --- App --- */}
          <section className="settings-group" aria-labelledby="set-app">
            <h2 id="set-app">{t.views.settings.app.title}</h2>
            <div className="settings-list">
              <Row
                icon="globe"
                title={t.views.settings.language.title}
                desc={t.views.settings.language.select}
                htmlFor="set-locale"
                control={
                  <div className="select w-52">
                    <select
                      id="set-locale"
                      className="field"
                      value={currentLocale}
                      onChange={(e) => setLocale(e.target.value)}
                    >
                      {availableLocales.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.name}
                        </option>
                      ))}
                    </select>
                    <Chevron />
                  </div>
                }
              />
              <Toggle
                {...switchProps('closeToTray')}
                icon="tray"
                title={p.runBackground}
                desc={p.runBackgroundDesc}
              />
              <Toggle
                {...switchProps('vaultMode')}
                icon="lock"
                title={t.views.settings.vault.title}
                desc={t.views.settings.vault.subtitle}
              />
              <Toggle
                {...switchProps('checkUpdates')}
                icon="refresh"
                title={p.checkUpdates}
                desc={p.checkUpdatesDesc}
              />
            </div>
          </section>

          {/* --- Storage --- */}
          <section className="settings-group" aria-labelledby="set-storage">
            <h2 id="set-storage">{t.views.settings.storage.title}</h2>
            <div className="settings-list">
              <Row
                icon="broom"
                title={t.views.settings.storage.reclaimedSpace}
                desc={
                  gcResult
                    ? gcResult.purgedCount > 0
                      ? t('views.settings.storage.completeRemoved', {
                          purgedCount: gcResult.purgedCount,
                          freedBytes: formatBytes(gcResult.freedBytes)
                        })
                      : t.views.settings.storage.completeNoFiles
                    : t('views.settings.storage.reclaimedDesc', {
                        bytes: formatBytes(reclaimedBytes)
                      })
                }
                control={
                  <button
                    type="button"
                    className="btn"
                    onClick={handleRunGC}
                    disabled={isCleaning}
                    aria-busy={isCleaning ? 'true' : undefined}
                  >
                    {isCleaning && <Spinner />}
                    {isCleaning
                      ? t.views.settings.storage.sweeping
                      : t.views.settings.buttons.cleanOrphaned}
                  </button>
                }
              />
            </div>
          </section>

          {/* --- Troubleshooting --- */}
          <section className="settings-group" aria-labelledby="set-debug">
            <h2 id="set-debug">{t.views.settings.debug.title}</h2>
            <div className="settings-list">
              <Row
                icon="bug"
                title={t.views.settings.debug.export}
                desc={
                  logsMessage ? (
                    <span className={logsMessage.ok ? '' : 'text-error'} role="status">
                      {logsMessage.text}
                    </span>
                  ) : (
                    t.views.settings.debug.exportDesc
                  )
                }
                control={
                  <button type="button" className="btn" onClick={handleExportLogs}>
                    {t.views.settings.buttons.exportDebug}
                  </button>
                }
              />
            </div>
          </section>
        </div>
      </div>

      {/* --- Moving the download folder --- */}
      {isSubtitleDialogOpen && (
        <SubtitleLanguagesDialog
          value={appSettings.subtitleLanguages ?? []}
          onCancel={() => setIsSubtitleDialogOpen(false)}
          onDone={(codes) => {
            setAppSettings((prev) => ({ ...prev, subtitleLanguages: codes }))
            setIsSubtitleDialogOpen(false)
          }}
        />
      )}

      {isMoveModalOpen && (
        <Dialog
          title={t.views.settings.moveFolder.title}
          description={t.views.settings.moveFolder.subtitle}
          onClose={
            isMovingFiles
              ? undefined
              : () => {
                  setIsMoveModalOpen(false)
                  setPendingPath('')
                }
          }
          closeLabel={t.words.close}
          footer={
            <>
              {!isMovingFiles && (
                <button
                  type="button"
                  className="btn btn--quiet grow"
                  onClick={() => {
                    setIsMoveModalOpen(false)
                    setPendingPath('')
                  }}
                >
                  {t.views.settings.moveFolder.cancel}
                </button>
              )}
              {!isMovingFiles && (
                <button type="button" className="btn" onClick={() => handleConfirmMove(false)}>
                  {t.views.settings.moveFolder.noMove}
                </button>
              )}
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => handleConfirmMove(true)}
                disabled={isMovingFiles}
                aria-busy={isMovingFiles ? 'true' : undefined}
              >
                {isMovingFiles && <Spinner />}
                {isMovingFiles
                  ? t.views.settings.moveFolder.moving
                  : t.views.settings.moveFolder.yesMove}
              </button>
            </>
          }
        >
          <p className="text-sm text-muted break-all">{pendingPath}</p>
        </Dialog>
      )}

      {moveError && (
        <div className="toast" role="alert">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="font-semibold text-error">{t.views.settings.error.migrationFailed}</p>
              <p className="mt-1 text-sm text-muted break-words">{moveError}</p>
            </div>
            <button
              type="button"
              className="btn btn--sm btn--icon btn--quiet"
              onClick={() => setMoveError(null)}
              aria-label={t.words.close}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
