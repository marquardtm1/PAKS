import type { FileConflict } from '@/store/StoreProvider'
import { Modal, ModalButton } from './Modal'
import { useLocale, useT } from '@/i18n/useT'
import { intlLocale } from '@/lib/dates'

/**
 * Konflikt-Dialog beim Verbinden eines Ordners, dessen Inhalt vom aktuellen lokalen
 * Stand abweicht (z. B. die Stick-Datei wurde an einem anderen Rechner neuer
 * gespeichert). Zeigt beide Seiten mit Fallzahl + Speicherzeit und hebt die
 * neuere hervor, damit der Nutzer informiert entscheidet. Bewusst KEIN
 * automatisches Mergen — eine Seite gewinnt; die andere geht verloren, daher der
 * ausdrückliche Backup-Hinweis.
 *
 * Zweiter Anlass (`reason: 'external'`): paks.json wurde von außen geändert,
 * z. B. von einem anderen Gerät über einen Cloud-Ordner. Dann gibt es kein
 * Abbrechen — bis zur Entscheidung schreibt PAKS nicht in den Ordner.
 */
export function ConflictDialog({
  conflict,
  onResolve,
}: {
  conflict: FileConflict
  onResolve: (choice: 'file' | 'local' | 'cancel') => void
}) {
  const t = useT()
  const fileNewer = isNewer(conflict.fileSavedAt, conflict.localSavedAt)
  const localNewer = isNewer(conflict.localSavedAt, conflict.fileSavedAt)
  const external = conflict.reason === 'external'

  return (
    <Modal
      title={t(external ? 'sync.external.title' : 'sync.conflict.title')}
      onClose={() => onResolve('cancel')}
      dismissable={!external}
      maxWidth={560}
      footer={
        <>
          {!external && (
            <ModalButton onClick={() => onResolve('cancel')}>{t('common.cancel')}</ModalButton>
          )}
          <ModalButton onClick={() => onResolve('local')}>
            {t('sync.conflict.keepBrowser')}
          </ModalButton>
          <ModalButton variant="primary" onClick={() => onResolve('file')}>
            {t('sync.conflict.useFolder')}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-4 p-5">
        <p className="text-text-muted text-[13px] leading-relaxed">
          {t(external ? 'sync.external.body' : 'sync.conflict.body', { name: conflict.fileName })}
        </p>

        <div className="grid grid-cols-2 gap-3">
          <SideCard
            label={t('sync.conflict.sideFolder')}
            caseCount={conflict.fileCaseCount}
            savedAt={conflict.fileSavedAt}
            newer={fileNewer}
          />
          <SideCard
            label={t('sync.conflict.sideBrowser')}
            caseCount={conflict.localCaseCount}
            savedAt={conflict.localSavedAt}
            newer={localNewer}
          />
        </div>

        <p className="text-text-muted text-[12px] leading-relaxed opacity-80">
          {t('sync.conflict.explain')}
        </p>
      </div>
    </Modal>
  )
}

function SideCard({
  label,
  caseCount,
  savedAt,
  newer,
}: {
  label: string
  caseCount: number
  savedAt: string | null
  newer: boolean
}) {
  const t = useT()
  const locale = useLocale()
  return (
    <div
      className={[
        'rounded-[var(--radius-card)] border p-3',
        newer ? 'border-accent bg-accent/10' : 'border-border bg-surface-2',
      ].join(' ')}
    >
      <div className="flex items-center justify-between">
        <span className="text-text text-[13px] font-semibold">{label}</span>
        {newer && (
          <span className="text-accent text-[10px] font-semibold tracking-[0.08em] uppercase">
            {t('sync.conflict.newer')}
          </span>
        )}
      </div>
      <div className="text-text mt-2 text-[13px]">
        {t(caseCount === 1 ? 'sync.conflict.caseOne' : 'sync.conflict.caseOther', {
          count: caseCount,
        })}
      </div>
      <div className="text-text-muted mt-0.5 text-[12px]">
        {savedAt
          ? t('sync.conflict.savedAt', { when: formatWhen(savedAt, t('conflict.unknownDate'), locale) })
          : t('sync.conflict.savedUnknown')}
      </div>
    </div>
  )
}

/** ISO-Zeitstempel als Datum + Uhrzeit in der Sprache der Oberfläche (`unknown` bei ungültigem Wert). */
function formatWhen(iso: string, unknown: string, locale: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return unknown
  return date.toLocaleString(intlLocale(locale), { dateStyle: 'medium', timeStyle: 'short' })
}

/** true, wenn `a` zeitlich nach `b` liegt (ISO-Strings sortieren lexikografisch). */
function isNewer(a: string | null, b: string | null): boolean {
  if (!a) return false
  if (!b) return true
  return a > b
}
