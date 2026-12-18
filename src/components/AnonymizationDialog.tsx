import { useRequiredCheck } from '@/hooks/useRequiredCheck'
import { RequiredCheckbox } from './RequiredCheckbox'
import { useT } from '@/i18n/useT'
import { rich } from '@/i18n/rich'
import { Modal, ModalButton } from './Modal'

/**
 * Pflicht-Häkchen zur Anonymisierung vor dem ersten eigenen Fall (#32,
 * Entscheidung 2026-12-16): einmal, gleich auf welchem Weg sich jemand
 * angemeldet hat. Erscheint nur, solange settings.disclaimerAccepted fehlt —
 * normalerweise ist es schon im Startdialog gesetzt.
 */
export function AnonymizationDialog({
  onConfirm,
  onCancel,
}: {
  onConfirm: () => void
  onCancel: () => void
}) {
  const t = useT()
  const check = useRequiredCheck()
  return (
    <Modal
      title={t('anonymize.title')}
      onClose={onCancel}
      maxWidth={460}
      footer={
        <>
          <ModalButton onClick={onCancel}>{t('common.cancel')}</ModalButton>
          <ModalButton variant="primary" onClick={check.guard(onConfirm)} muted={!check.checked}>
            {t('anonymize.continue')}
          </ModalButton>
        </>
      }
    >
      <div className="space-y-3 px-5 py-4 text-[13.5px] leading-relaxed">
        <div className="border-warning/40 bg-warning/10 text-text space-y-3 rounded-[var(--radius-card)] border px-3 py-2.5">
          <div className="flex items-start gap-2.5">
            <span className="shrink-0 text-base">⚠️</span>
            <p>{rich(t('startup.disclaimer'), (s) => <strong>{s}</strong>)}</p>
          </div>
          <RequiredCheckbox check={check} className="text-text text-[12.5px] font-medium">
            {t('startup.disclaimerConfirm')}
          </RequiredCheckbox>
        </div>
      </div>
    </Modal>
  )
}
