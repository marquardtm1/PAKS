import { useEffect, useRef, useState } from 'react'
import type { Settings } from '@/lib/types'
import { useStore } from '@/store/StoreProvider'
import { usePlan } from '@/store/planContext'
import { hasOwnData } from '@/lib/seed'
import { saveBackup } from '@/lib/backupActions'
import { Modal, ModalButton } from './Modal'
import { DownloadIcon, SyncIcon } from './StorageIcons'
import { useT } from '@/i18n/useT'
import { useRequiredCheck } from '@/hooks/useRequiredCheck'
import { RequiredCheckbox } from './RequiredCheckbox'
import { rich } from '@/i18n/rich'

/**
 * Start-Dialog beim App-Öffnen, wenn KEINE lebende Datei verbunden ist (Weg B).
 * Abgestuft nach Datenlage — und beim ALLERERSTEN Start zusätzlich mit dem
 * Datenschutzhinweis verschmolzen (ein Dialog statt Banner + Dialog):
 *  - Erststart (Disclaimer noch nicht akzeptiert): kombinierter Dialog —
 *    Datenschutzhinweis + Willkommens-/Sicherungs-Teil, EINE Bestätigung. Bewusst
 *    NICHT per Esc/Hintergrund schließbar (Disclaimer muss quittiert werden);
 *    jede Aktion (Verbinden/Export/„Verstanden – später") akzeptiert ihn.
 *  - Fall A (Willkommen): kein eigener Bestand (nur Demo-Seed), Disclaimer bereits
 *    akzeptiert → freundlicher Hinweis, dauerhaft ausblendbar, leicht wegklickbar.
 *  - Fall B (Warnung): echte Fälle nur im flüchtigen IndexedDB → deutliche
 *    Warnung; bewusst NICHT dauerhaft abschaltbar, nur pro Sitzung schließbar.
 *
 * Erscheint ausschließlich bei fileStatus 'none'/'unsupported' — bei 'connected'
 * ist alles gesichert, bei 'needs-reconnect'/'error' besitzt das Reconnect-Band
 * die Aktion (keine Doppelung). Nutzt die bestehenden Funktionen
 * (connectFolder, saveBackup) — kein neuer Pfad.
 *
 * Ohne Konto (Hub konfiguriert, nie angemeldet) übernimmt AccountStartDialog
 * den ersten Start; hier erscheint dann nur die Warnung, falls eigene Fälle
 * nur im Browser liegen (z. B. aus einer geladenen Sicherung). Entschieden
 * wird erst nach der ersten Tarif-Abfrage (`ready`).
 */
export function StartupStorageDialog() {
  const {
    status,
    snapshot,
    fileStatus,
    fileRestoreSettled,
    updateSettings,
    connectFolder,
  } = useStore()
  const { plan, hubConfigured, ready } = usePlan()
  const t = useT()

  const [open, setOpen] = useState(false)
  const [variant, setVariant] = useState<'welcome' | 'warning'>('welcome')
  // Erststart → Datenschutz-Block einblenden und bewusste Bestätigung verlangen.
  const [includeDisclaimer, setIncludeDisclaimer] = useState(false)
  // Pflicht-Ankreuzen des Anonymisierungs-Hinweises beim Erststart: solange nicht
  // gesetzt, sind alle Aktionen (Verbinden/Export/Schließen) gesperrt.
  const check = useRequiredCheck()
  const [dismiss, setDismiss] = useState(false)
  const [exported, setExported] = useState(false)
  // Genau einmal pro App-Start entscheiden (kein erneutes Aufpoppen, wenn der
  // Nutzer später in der Sitzung trennt o. Ä.).
  const evaluated = useRef(false)

  useEffect(() => {
    if (evaluated.current) return
    if (status !== 'ready' || !snapshot || !fileRestoreSettled || !ready) return

    // Ab hier ist fileStatus verlässlich → genau einmal entscheiden.
    evaluated.current = true
    if (fileStatus !== 'none' && fileStatus !== 'unsupported') return // verbunden / Band

    if (hubConfigured && !plan.hasAccount) {
      // Ohne Konto: Start und Anonymisierung regelt AccountStartDialog.
      if (hasOwnData(snapshot.cases)) {
        setVariant('warning')
        setOpen(true)
      }
      return
    }

    if (!snapshot.settings.disclaimerAccepted) {
      // Allererster Start: Disclaimer + Willkommen in EINEM Dialog. (Echte Daten
      // kann es hier noch nicht geben — vor dem ersten Akzept keine Datei/Import.)
      setIncludeDisclaimer(true)
      setVariant('welcome')
      setOpen(true)
    } else if (hasOwnData(snapshot.cases)) {
      setVariant('warning')
      setOpen(true)
    } else if (!snapshot.settings.startupNoticeDismissed) {
      setVariant('welcome')
      setOpen(true)
    }
  }, [status, snapshot, fileStatus, fileRestoreSettled, ready, hubConfigured, plan.hasAccount])

  // Erfolgreich verbunden → Dialog schließen (egal über welchen Flow). Der
  // Disclaimer ist dann über den Verbinden-Knopf bereits quittiert (ack()).
  useEffect(() => {
    if (open && fileStatus === 'connected') setOpen(false)
  }, [open, fileStatus])

  if (!open || !snapshot) return null

  const supported = fileStatus !== 'unsupported'
  const isWarning = variant === 'warning'
  // Warnung bietet immer Export; Willkommen nur, wenn keine lebende Datei möglich
  // ist (unsupported) — sonst ist „Datei verbinden" dort der bessere Weg.
  const showExport = isWarning || !supported
  const caseCount = snapshot.cases.length

  // Beim Erststart muss der Anonymisierungs-Hinweis aktiv angekreuzt werden, bevor
  // irgendeine Aktion (inkl. Schließen) möglich ist.
  // Erststart: alle Aktionen hinter dem Pflicht-Häkchen (grau, aber anklickbar).
  const blocked = includeDisclaimer && !check.checked
  const gated = <A extends unknown[]>(fn: (...args: A) => void) => (includeDisclaimer ? check.guard(fn) : fn)

  // Beim Erststart akzeptiert JEDE bewusste Aktion den Datenschutzhinweis.
  const ackDisclaimer = () => {
    if (includeDisclaimer) updateSettings({ disclaimerAccepted: true })
  }

  const close = () => {
    const patch: Partial<Settings> = {}
    if (includeDisclaimer) patch.disclaimerAccepted = true
    if (variant === 'welcome' && dismiss) patch.startupNoticeDismissed = true
    if (Object.keys(patch).length > 0) updateSettings(patch)
    setOpen(false)
  }

  const onConnect = () => {
    ackDisclaimer()
    void connectFolder()
  }
  const onExport = () => {
    ackDisclaimer()
    void saveBackup(snapshot).then((saved) => {
      if (saved) setExported(true)
    })
  }

  const closeLabel = includeDisclaimer
    ? t('startup.closeFirstRun')
    : isWarning
      ? t('common.close')
      : t('startup.closeLater')

  return (
    <Modal
      title={isWarning ? t('startup.titleWarning') : t('startup.titleWelcome')}
      onClose={close}
      maxWidth={460}
      // Erststart: nur per Knopf schließbar (Disclaimer bewusst quittieren).
      dismissable={!includeDisclaimer}
      footer={
        <ModalButton onClick={gated(close)} muted={blocked}>
          {closeLabel}
        </ModalButton>
      }
    >
      <div className="space-y-4 px-5 py-4 text-[13.5px] leading-relaxed">
        {includeDisclaimer && (
          <div className="border-warning/40 bg-warning/10 text-text space-y-3 rounded-[var(--radius-card)] border px-3 py-2.5">
            <div className="flex items-start gap-2.5">
              <span className="shrink-0 text-base">⚠️</span>
              <p>{rich(t('startup.disclaimer'), (s) => <strong>{s}</strong>)}</p>
            </div>
            <RequiredCheckbox check={check} className="text-text text-[12.5px] font-medium">
              {t('startup.disclaimerConfirm')}
            </RequiredCheckbox>
          </div>
        )}

        {isWarning ? (
          <p className="text-text">
            {rich(
              t(caseCount === 1 ? 'startup.warningOne' : 'startup.warningOther', { count: caseCount }),
              (s) => <span className="text-warning font-semibold">{s}</span>,
            )}
          </p>
        ) : (
          <p className="text-text">
            {rich(t('startup.welcome'), (s) => <strong>{s}</strong>)}
          </p>
        )}

        {supported && (
          <div className="flex flex-wrap gap-2">
            <ModalButton variant="primary" onClick={gated(onConnect)} muted={blocked}>
              <SyncIcon size={14} />
              {t('sync.chooseFolder')}
            </ModalButton>
          </div>
        )}

        {showExport && (
          <ModalButton
            variant={supported ? 'default' : 'primary'}
            onClick={gated(onExport)}
            muted={blocked}
          >
            <DownloadIcon size={14} />
            {exported ? t('backup.saved') : t('backup.saveNow')}
          </ModalButton>
        )}

        {!supported && (
          <p className="text-text-muted text-[12px] leading-relaxed">
            {rich(t('startup.unsupported'), (s) => <strong>{s}</strong>)}
          </p>
        )}

        {!isWarning && (
          <label className="text-text-muted flex items-center gap-2 text-[12px]">
            <input
              type="checkbox"
              checked={dismiss}
              onChange={(e) => setDismiss(e.target.checked)}
              className="accent-[color:var(--color-accent)]"
            />
            {t('startup.dontShowAgain')}
          </label>
        )}
      </div>
    </Modal>
  )
}

