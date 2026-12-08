import { useI18n } from '@renderer/contexts/I18nContext'
import React from 'react'
import { Dialog } from './ui/Dialog'
import { Spinner } from './ui/Icon'

interface UnsavedSettingsModalProps {
  isOpen: boolean
  onSaveAndLeave: () => Promise<void> | void
  onDiscardAndLeave: () => void
  onCancel: () => void
  isSaving?: boolean
}

export const UnsavedSettingsModal: React.FC<UnsavedSettingsModalProps> = ({
  isOpen,
  onSaveAndLeave,
  onDiscardAndLeave,
  onCancel,
  isSaving = false
}) => {
  const { t } = useI18n()

  if (!isOpen) return null

  return (
    <Dialog
      title={t.views.settings.unsavedModal.title}
      description={t.views.settings.unsavedModal.message}
      onClose={isSaving ? undefined : onCancel}
      closeLabel={t.words.close}
      footer={
        <>
          <button
            type="button"
            className="btn btn--quiet grow"
            onClick={onCancel}
            disabled={isSaving}
          >
            {t.views.settings.unsavedModal.stay}
          </button>
          <button type="button" className="btn" onClick={onDiscardAndLeave} disabled={isSaving}>
            {t.views.settings.unsavedModal.discardAndLeave}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={onSaveAndLeave}
            disabled={isSaving}
            aria-busy={isSaving ? 'true' : undefined}
          >
            {isSaving && <Spinner />}
            {t.views.settings.unsavedModal.saveAndLeave}
          </button>
        </>
      }
    />
  )
}
