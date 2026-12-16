import { useState } from 'react'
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
  const [confirmed, setConfirmed] = useState(false)
  return (
    <Modal
      title={t('anonymize.title')}
      onClose={onCancel}
      maxWidth={460}
      footer={
        <>
          <ModalButton onClick={onCancel}>{t('common.cancel')}</ModalButton>
          <ModalButton variant="primary" onClick={onConfirm} disabled={!confirmed}>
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
          <label className="text-text flex cursor-pointer items-start gap-2 text-[12.5px] font-medium">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 shrink-0 accent-[color:var(--color-accent)]"
            />
            <span>{t('startup.disclaimerConfirm')}</span>
          </label>
        </div>
      </div>
    </Modal>
  )
}
