import { useState } from 'react'
import { useT } from '@/i18n/useT'
import { rich } from '@/i18n/rich'
import { saveBackup } from '@/lib/backupActions'
import { storedCaseCount } from '@/lib/seed'
import { useStore } from '@/store/StoreProvider'
import { Modal, ModalButton } from './Modal'
import { DownloadIcon } from './StorageIcons'

// =============================================================================
// „Daten von diesem Gerät löschen“ (Entscheidung 2026-12-19)
// =============================================================================
// Gemeinsam für den Anmeldebildschirm („Daten löschen …“) und „Abmelden“ →
// „Daten von diesem Gerät löschen“. Nennt, was verloren geht, bietet vorher
// „Sicherung speichern“ an und löscht erst nach dem ausdrücklichen Knopf
// (StoreProvider.wipeDevice). Danach verlässt die Seite PAKS (`after`).

export function WipeDataDialog({
  confirmLabel,
  onCancel,
  after,
}: {
  confirmLabel: string
  onCancel: () => void
  /** Nach dem Löschen: Seite neu laden bzw. im Hub abmelden. */
  after: () => void
}) {
  const t = useT()
  const { snapshot, wipeDevice } = useStore()
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const count = snapshot ? storedCaseCount(snapshot.cases) : 0

  const backup = async () => {
    if (!snapshot) return
    setBusy(true)
    try {
      if (await saveBackup(snapshot)) setSaved(true)
    } finally {
      setBusy(false)
    }
  }

  const wipe = async () => {
    setBusy(true)
    setFailed(null)
    try {
      await wipeDevice()
      after()
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  const text =
    count === 0
      ? t('wipe.textNone')
      : t(count === 1 ? 'wipe.textOne' : 'wipe.textOther', { count })

  return (
    <Modal
      title={t('wipe.title')}
      onClose={onCancel}
      maxWidth={480}
      footer={
        <>
          <ModalButton onClick={onCancel} disabled={busy}>
            {t('common.cancel')}
          </ModalButton>
          <button
            type="button"
            onClick={() => void wipe()}
            disabled={busy}
            className="bg-danger-fill border-danger-fill inline-flex items-center gap-1.5 rounded-[var(--radius-card)] border px-3.5 py-1.5 text-[13px] text-white transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-60"
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="text-text space-y-3 px-5 py-4 text-[13px] leading-relaxed">
        <p>{rich(text, (s) => <strong>{s}</strong>)}</p>
        <p className="text-text-muted text-[12px]">{t('wipe.folder')}</p>
        {count > 0 && (
          <div className="border-border flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border px-3 py-2.5">
            <span className="flex-1">{t('wipe.backupHint')}</span>
            <ModalButton onClick={() => void backup()} disabled={busy}>
              <DownloadIcon size={14} />
              {t('signIn.saveBackup')}
            </ModalButton>
            {saved && <span className="text-success w-full text-[12px]">{t('wipe.backupSaved')}</span>}
          </div>
        )}
        {failed && <p className="text-danger text-[12px]">{t('wipe.failed', { error: failed })}</p>}
      </div>
    </Modal>
  )
}
