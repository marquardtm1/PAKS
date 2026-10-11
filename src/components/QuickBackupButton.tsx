import { useStore } from '@/store/StoreProvider'
import { downloadSnapshot } from '@/lib/persistence/json'
import { DownloadIcon } from './StorageIcons'

/**
 * „Sicherung speichern" in der Kopfzeile: löst den bestehenden JSON-Export (Weg A,
 * derselbe wie „Daten & Sicherung" im Settings-Modal) mit einem Klick aus — ohne
 * Umweg über die Einstellungen. Kein neuer Export-Pfad, nur ein zusätzlicher
 * Auslöser für `downloadSnapshot`.
 *
 * Deaktiviert, sobald eine lebende Datei verbunden ist (Weg B, fileStatus
 * 'connected') — dort wird ohnehin laufend in die Datei geschrieben, ein
 * manuelles Backup ist redundant. In allen übrigen Zuständen (reiner Browser-/
 * IndexedDB-Betrieb sowie getrennte/fehlerhafte Datei, wo der Stand nur im
 * IndexedDB liegt) ist der Button aktiv.
 */
export function QuickBackupButton() {
  const { snapshot, fileStatus } = useStore()
  const connected = fileStatus === 'connected'
  const disabled = connected || !snapshot

  return (
    <button
      type="button"
      onClick={() => {
        if (snapshot) downloadSnapshot(snapshot)
      }}
      disabled={disabled}
      aria-label="Sicherung speichern"
      title={
        connected
          ? 'Sicherung nicht nötig — mit Datei synchronisiert (jede Änderung wird laufend gespeichert)'
          : 'Sicherung speichern — alle Fälle inkl. Bilder als Datei herunterladen'
      }
      className="text-text-muted hover:text-text hover:border-accent border-border bg-surface-2 inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border transition-colors disabled:cursor-default disabled:opacity-40 disabled:hover:border-[color:var(--color-border)] disabled:hover:text-text-muted"
    >
      <DownloadIcon />
    </button>
  )
}
