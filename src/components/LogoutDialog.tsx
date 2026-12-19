import { useState } from 'react'
import { useT } from '@/i18n/useT'
import { usePlan } from '@/store/planContext'
import { useSaveBeforeLeaving } from '@/hooks/useSaveBeforeLeaving'
import { Modal, ModalButton } from './Modal'
import { WipeDataDialog } from './WipeDataDialog'

// =============================================================================
// „Abmelden“: Daten auf diesem Gerät behalten oder löschen (2026-12-19)
// =============================================================================
// Geöffnet über usePlan().requestLogout (Symbolleiste → Konto, Einstellungen →
// Konto). „Behalten“ speichert sofort und meldet ab; danach zeigt PAKS bis zur
// nächsten Anmeldung nur den Anmeldebildschirm. „Löschen“ (gemeinsam genutzte
// Rechner) führt in WipeDataDialog mit „Sicherung speichern“ vorab.

export function LogoutDialog() {
  const t = useT()
  const { logoutRequested, cancelLogout, logout } = usePlan()
  const leave = useSaveBeforeLeaving()
  const [step, setStep] = useState<'choose' | 'wipe'>('choose')
  if (!logoutRequested) return null

  const cancel = () => {
    setStep('choose')
    cancelLogout()
  }

  if (step === 'wipe') {
    return (
      <WipeDataDialog
        confirmLabel={t('wipe.confirmLogout')}
        onCancel={() => setStep('choose')}
        after={logout}
      />
    )
  }

  const choiceClass =
    'border-border hover:border-accent bg-surface-2 flex w-full flex-col items-start gap-1 rounded-[var(--radius-card)] border px-4 py-3 text-left transition-colors'

  return (
    <Modal
      title={t('logout.title')}
      onClose={cancel}
      maxWidth={460}
      footer={<ModalButton onClick={cancel}>{t('common.cancel')}</ModalButton>}
    >
      <div className="text-text space-y-3 px-5 py-4 text-[13px] leading-relaxed">
        <p>{t('logout.text')}</p>
        <button type="button" className={choiceClass} onClick={() => void leave(logout)} autoFocus>
          <span className="font-semibold">{t('logout.keep')}</span>
          <span className="text-text-muted text-[12px]">{t('logout.keepHint')}</span>
        </button>
        <button type="button" className={choiceClass} onClick={() => setStep('wipe')}>
          <span className="font-semibold">{t('logout.wipe')}</span>
          <span className="text-text-muted text-[12px]">{t('logout.wipeHint')}</span>
        </button>
      </div>
    </Modal>
  )
}
