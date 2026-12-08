import { BrandMark } from '@renderer/components/ui/BrandMark'
import { Icon, IconName, Spinner } from '@renderer/components/ui/Icon'
import { useI18n } from '@renderer/contexts/I18nContext'
import { appVersion } from '@renderer/version'
import React, { useEffect, useState } from 'react'
import type { UpdateInfo } from 'src/preload/types/ipc-types'

const Row: React.FC<{
  icon: IconName
  title: string
  desc: string
  pill?: string
  tone?: 'success' | 'error'
}> = ({ icon, title, desc, pill, tone }) => (
  <div className="setting">
    <Icon name={icon} size={18} className="setting__icon" />
    <span className="setting__text">
      <span className="setting__title">{title}</span>
      <span className="setting__desc">{desc}</span>
    </span>
    {pill && (
      <span className="setting__control">
        <span className={`pill ${tone ? `pill--${tone}` : ''}`}>{pill}</span>
      </span>
    )}
  </div>
)

interface AboutTabProps {
  /** The latest check's result, from the background check or the button here. */
  update: UpdateInfo | null
  onUpdateInfo: (info: UpdateInfo) => void
}

export const AboutTab: React.FC<AboutTabProps> = ({ update, onUpdateInfo }) => {
  const { t } = useI18n()
  const r = t.views.about.rows
  const u = t.views.about.updates
  const [auditStats, setAuditStats] = useState({ passedChecks: 0, anomalies: 0 })
  const [isChecking, setIsChecking] = useState(false)

  const checkNow = async (): Promise<void> => {
    setIsChecking(true)
    try {
      onUpdateInfo(await window.api.invoke('check-for-updates'))
    } finally {
      setIsChecking(false)
    }
  }

  const updateDesc = isChecking
    ? u.checking
    : !update
      ? u.source
      : update.error
        ? u.failed
        : update.available
          ? String(t('views.about.updates.available', { version: update.latest ?? '' }))
          : u.upToDate

  useEffect(() => {
    window.api.invoke('get-security-audit-stats').then(setAuditStats)
    const interval = setInterval(() => {
      window.api.invoke('get-security-audit-stats').then(setAuditStats)
    }, 3000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="container max-w-4xl!">
      <div className="screen-head">
        <h1>{t.components.sidebar.about}</h1>
      </div>

      <section className="card flex flex-wrap items-center gap-6 p-6 mb-4">
        <span className="grid place-items-center w-22 h-22 rounded-2xl bg-shell">
          <BrandMark size={52} />
        </span>
        <div className="grid gap-1 min-w-0">
          <p className="font-display font-semibold text-2xl">{t.views.about.app.name}</p>
          <p className="text-ink-2">{t.views.about.app.description}</p>
          <p className="text-sm text-muted num">
            {t('views.about.updateTab.version', { appVersion })}
          </p>
        </div>
      </section>

      <div className="settings-list">
        <div className="setting">
          <Icon name="refresh" size={18} className="setting__icon" />
          <span className="setting__text" role="status">
            <span className="setting__title">{u.title}</span>
            <span className={`setting__desc ${update?.error && !isChecking ? 'text-error!' : ''}`}>
              {updateDesc}
            </span>
          </span>
          <span className="setting__control">
            {update?.available && !isChecking && (
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => window.open(update.url, '_blank')}
              >
                <Icon name="download" size={14} />
                {u.download}
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={checkNow}
              disabled={isChecking}
              aria-busy={isChecking ? 'true' : undefined}
            >
              {isChecking && <Spinner size={14} />}
              {u.check}
            </button>
          </span>
        </div>
        <Row
          icon="shield"
          title={r.audit}
          desc={r.auditDesc}
          pill={String(
            auditStats.anomalies > 0
              ? t('views.about.rows.auditAnomalies', { anomalies: auditStats.anomalies })
              : t('views.about.rows.auditPassed', {
                  passedChecks: auditStats.passedChecks.toLocaleString()
                })
          )}
          tone={auditStats.anomalies > 0 ? 'error' : 'success'}
        />
        <Row icon="key" title={r.signIn} desc={r.signInDesc} pill={r.connected} tone="success" />
        <Row icon="grid" title={r.builtWith} desc={r.builtWithValue} />
        <Row icon="file" title={r.licence} desc={r.licenceDesc} pill="MIT" />
      </div>
    </div>
  )
}
