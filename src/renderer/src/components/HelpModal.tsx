import { useI18n } from '@renderer/contexts/I18nContext'
import React from 'react'
import { HelpModalProps } from 'src/preload/types/ipc-types'
import { Dialog } from './ui/Dialog'

export const HelpModal: React.FC<HelpModalProps> = ({ onClose }) => {
  const { t } = useI18n()

  const steps = [
    t('components.helpModal.loginUdemy', {
      udemyBold: <strong className="font-medium text-ink">Udemy</strong>
    }),
    t('components.helpModal.pressKey', {
      f12Key: <kbd className="kbd">F12</kbd>
    }),
    t('components.helpModal.navigateToApplication', {
      applicationStrong: (
        <strong className="font-medium text-ink">
          {t.components.helpModal.navigateKeys.application}
        </strong>
      ),
      storageBold: (
        <strong className="font-medium text-ink">
          {t.components.helpModal.navigateKeys.storage}
        </strong>
      )
    }),
    t('components.helpModal.cookies.main', {
      cookiesStrong: (
        <strong className="font-medium text-ink">{t.components.helpModal.cookies.cookies}</strong>
      ),
      udemyURL: <code className="text-ink-2 break-all">https://www.udemy.com</code>,
      tokenCode: <code className="kbd">access_token</code>
    })
  ]

  return (
    <Dialog
      title={t.components.helpModal.locateToken}
      description={t.components.helpModal.followSteps}
      onClose={onClose}
      closeLabel={t.words.close}
      footer={
        <button type="button" className="btn btn--primary" onClick={onClose}>
          {t.components.helpModal.gotToken}
        </button>
      }
    >
      <ol className="rows">
        {steps.map((step, i) => (
          <li key={i} className="flex gap-4 py-3 border-b border-rule">
            <span className="figure text-xl! w-6 shrink-0 num text-muted">{i + 1}</span>
            <p className="text-sm leading-relaxed text-ink-2">{step}</p>
          </li>
        ))}
      </ol>
    </Dialog>
  )
}
