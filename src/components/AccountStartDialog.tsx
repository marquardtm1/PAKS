import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n/useT'
import { rich } from '@/i18n/rich'
import { useStore } from '@/store/StoreProvider'
import { usePlan } from '@/store/planContext'
import { useSaveBeforeLeaving } from '@/hooks/useSaveBeforeLeaving'
import { Modal, ModalButton } from './Modal'

// =============================================================================
// Startdialog „ohne Konto“ (Entscheidung 2026-12-16)
// =============================================================================
// Ohne Anmeldung ist PAKS nur eine Ansicht. Beim ersten Start in diesem Browser
// (ohne Konto) bietet der Dialog an: Willkommensfälle ansehen, anmelden oder
// ein kostenloses Konto erstellen. Vor „Anmelden“ und „Konto erstellen“ steht
// das Pflicht-Häkchen zur Anonymisierung (#32); es setzt
// settings.disclaimerAccepted. „Willkommensfälle ansehen“ braucht es nicht —
// dann fragt PAKS vor dem ersten eigenen Fall (AnonymizationDialog).
//
// Gezeigt nur einmal je Browser (localStorage, wie der Tarif-Stand: gehört zum
// Browser, nicht zum Bestand) und erst nach der ersten Tarif-Abfrage, damit
// ein schon angemeldeter Browser ihn nicht kurz sieht.

const SEEN_KEY = 'paks.accountNotice.v1'

function wasSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) !== null
  } catch {
    return false
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, String(Date.now()))
  } catch {
    // Privater Modus: dann erscheint der Dialog beim nächsten Start wieder.
  }
}

export function AccountStartDialog() {
  const t = useT()
  const { status, snapshot, updateSettings } = useStore()
  const { plan, hubConfigured, ready, login, register } = usePlan()
  const leave = useSaveBeforeLeaving()
  const [open, setOpen] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const evaluated = useRef(false)

  useEffect(() => {
    if (evaluated.current) return
    if (status !== 'ready' || !snapshot || !ready) return
    evaluated.current = true
    if (hubConfigured && !plan.hasAccount && !wasSeen()) setOpen(true)
  }, [status, snapshot, ready, hubConfigured, plan.hasAccount])

  // Im anderen Tab angemeldet o. Ä.: Dialog erübrigt sich.
  useEffect(() => {
    if (open && plan.hasAccount) setOpen(false)
  }, [open, plan.hasAccount])

  if (!open) return null

  const view = () => {
    markSeen()
    setOpen(false)
  }
  const go = (action: () => void) => {
    if (!confirmed) return
    markSeen()
    updateSettings({ disclaimerAccepted: true })
    void leave(action)
  }

  return (
    <Modal
      title={t('accountStart.title')}
      onClose={view}
      maxWidth={480}
      dismissable={false}
      footer={<ModalButton onClick={view}>{t('accountStart.viewWelcome')}</ModalButton>}
    >
      <div className="space-y-4 px-5 py-4 text-[13.5px] leading-relaxed">
        <p className="text-text">{rich(t('accountStart.text'), (s) => <strong>{s}</strong>)}</p>

        <div className="border-warning/40 bg-warning/10 text-text space-y-3 rounded-[var(--radius-card)] border px-3 py-2.5">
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

        <div className="flex flex-wrap gap-2">
          <ModalButton onClick={() => go(login)} disabled={!confirmed}>
            {t('plan.lock.login')}
          </ModalButton>
          <ModalButton variant="primary" onClick={() => go(register)} disabled={!confirmed}>
            {t('accountStart.register')}
          </ModalButton>
        </div>
      </div>
    </Modal>
  )
}
