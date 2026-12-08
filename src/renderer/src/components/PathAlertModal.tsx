import { useI18n } from '@renderer/contexts/I18nContext'
import { PathAlertModalProps } from 'src/preload/types/ipc-types'
import { Dialog } from './ui/Dialog'

export const PathAlertModal: React.FC<PathAlertModalProps> = ({ isOpen, onClose }) => {
  const { t } = useI18n()

  if (!isOpen) return null

  return (
    <Dialog
      title={t.components.pathAlert.setupRequired}
      description={t('components.pathAlert.selectFolder', {
        downloadFolder: (
          <span className="font-medium text-ink">{t.components.pathAlert.downloadFolder}</span>
        )
      })}
      onClose={onClose}
      closeLabel={t.words.close}
      footer={
        <button type="button" className="btn btn--primary" onClick={onClose}>
          {t.components.pathAlert.gotIt}
        </button>
      }
    />
  )
}
