import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/i18n/useT'
import { rich } from '@/i18n/rich'
import { saveBackup } from '@/lib/backupActions'
import { legalUrl, type LegalDocument } from '@/lib/legal'
import { storedCaseCount } from '@/lib/seed'
import { subscribeNotifications } from '@/lib/notifications'
import { pushToast, removeToast, type Toast } from '@/lib/toasts'
import { useStore } from '@/store/StoreProvider'
import { usePlan } from '@/store/planContext'
import { ModalButton } from './Modal'
import { BetaBadge } from './BetaBadge'
import { DownloadIcon } from './StorageIcons'
import { ToastStack } from './ToastStack'
import { WipeDataDialog } from './WipeDataDialog'

// =============================================================================
// Anmeldebildschirm: PAKS liegt komplett hinter der Anmeldung (2026-12-19)
// =============================================================================
// Ohne Anmeldung (lib/plan/gate.ts) zeigt PAKS nur diesen Bildschirm:
// Anmelden und kostenloses Konto erstellen. Liegen schon Fälle auf dem Gerät
// (nach dem Abmelden, aus einer früheren Sitzung), zusätzlich „Sicherung
// speichern“ und „Daten löschen …“ — sonst nichts. Der Stand ist geladen, der
// Sync-Ordner bleibt bis zur Anmeldung unverbunden (StoreProvider).

let toastSeq = 0

const LEGAL_LINKS: readonly LegalDocument[] = ['agb', 'datenschutz', 'impressum']

export function SignInScreen({ checking }: { checking: boolean }) {
  const t = useT()
  const { status, snapshot } = useStore()
  const { login, register, refresh, lastCheckFailed, checking: refreshing } = usePlan()
  const [wipeOpen, setWipeOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const count = snapshot ? storedCaseCount(snapshot.cases) : 0
  // Meldungen (z. B. Sicherung fehlgeschlagen) auch hier zeigen, nicht erst in der App.
  const [toasts, setToasts] = useState<Toast[]>([])
  const dismissToast = useCallback((id: number) => setToasts((list) => removeToast(list, id)), [])
  useEffect(
    () =>
      subscribeNotifications((n) =>
        setToasts((list) => pushToast(list, { id: ++toastSeq, kind: n.kind, text: n.text, action: n.action })),
      ),
    [],
  )

  const backup = async () => {
    if (!snapshot) return
    setBusy(true)
    try {
      await saveBackup(snapshot)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bg-bg flex h-full items-center justify-center overflow-auto p-6">
      <div className="flex w-full max-w-[460px] flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline gap-2.5">
            <span className="text-accent-text text-[30px] leading-none font-bold tracking-[0.04em]">
              PA<span className="text-text-muted font-semibold">KS</span>
            </span>
            <BetaBadge />
          </div>
          <span className="text-text-muted text-[13px]">{t('header.subtitle')}</span>
        </div>

        {checking ? (
          <p className="text-text-muted text-sm">{t('signIn.checking')}</p>
        ) : (
          <div className="border-border bg-surface flex flex-col gap-4 rounded-[var(--radius-card)] border p-5">
            <h1 className="text-text text-[17px] font-semibold">{t('signIn.heading')}</h1>
            <p className="text-text text-[13.5px] leading-relaxed">
              {rich(t('signIn.text'), (s) => <strong>{s}</strong>)}
            </p>
            {lastCheckFailed && (
              <p className="text-warning text-[12.5px] leading-relaxed">{t('signIn.unreachable')}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <ModalButton variant="primary" onClick={login}>
                {t('signIn.login')}
              </ModalButton>
              <ModalButton onClick={register}>{t('signIn.register')}</ModalButton>
              {lastCheckFailed && (
                <ModalButton onClick={() => void refresh()} disabled={refreshing}>
                  {t('signIn.retry')}
                </ModalButton>
              )}
            </div>
          </div>
        )}

        {status === 'ready' && count > 0 && (
          <div className="border-border flex flex-col gap-3 rounded-[var(--radius-card)] border p-5">
            <p className="text-text text-[13px] leading-relaxed">
              {rich(t(count === 1 ? 'signIn.dataOne' : 'signIn.dataOther', { count }), (s) => (
                <strong>{s}</strong>
              ))}
            </p>
            <div className="flex flex-wrap gap-2">
              <ModalButton onClick={() => void backup()} disabled={busy}>
                <DownloadIcon size={14} />
                {t('signIn.saveBackup')}
              </ModalButton>
              <ModalButton onClick={() => setWipeOpen(true)} disabled={busy}>
                {t('signIn.wipe')}
              </ModalButton>
            </div>
          </div>
        )}

        <nav className="text-text-muted flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
          {LEGAL_LINKS.map((doc) => (
            <a
              key={doc}
              href={legalUrl(doc)}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-text underline-offset-2 hover:underline"
            >
              {t(`legal.${doc}`)}
            </a>
          ))}
        </nav>
      </div>

      {wipeOpen && (
        <WipeDataDialog
          confirmLabel={t('wipe.confirm')}
          onCancel={() => setWipeOpen(false)}
          after={() => window.location.reload()}
        />
      )}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
