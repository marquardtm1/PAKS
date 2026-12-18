// =============================================================================
// Sicherung laden: Auswahl „Sicherung oder aktueller Stand“
// =============================================================================
// loadBackup (lib) fragt, die Anzeige (BackupChoiceHost in AppShell) zeigt
// den Auswahl-Dialog mit zwei Karten wie beim Konflikt Ordner/Browser (#37).
// Ohne angemeldete Anzeige (Tests, sehr früher Start) bleibt es bei einer
// einfachen Rückfrage.

import { translate } from '@/i18n/translate'
import type { Snapshot } from '@/lib/persistence/format'

export interface BackupChoiceRequest {
  /** Dateiname der Sicherung. */
  fileName: string
  /** Stand in der Sicherung. */
  backup: Snapshot
  /** Aktueller Stand im Browser. */
  current: Snapshot
  /** Fehlende oder beschädigte Bilder in der Sicherung. */
  missing: number
}

/** Liefert true, wenn die Sicherung geladen werden soll. */
type Handler = (request: BackupChoiceRequest) => Promise<boolean>

let handler: Handler | null = null

/** Anzeige anmelden (eine zur Zeit); liefert die Abmeldung. */
export function setBackupChoiceHandler(next: Handler): () => void {
  handler = next
  return () => {
    if (handler === next) handler = null
  }
}

export function requestBackupChoice(request: BackupChoiceRequest): Promise<boolean> {
  if (handler) return handler(request)
  const locale = request.current.settings.locale
  const count = (n: number) => translate(locale, n === 1 ? 'backup.casesOne' : 'backup.casesOther', { count: n })
  let question = translate(locale, 'backup.loadConfirm', {
    current: count(request.current.cases.length),
    incoming: count(request.backup.cases.length),
  })
  if (request.missing > 0) question += translate(locale, 'backup.loadMissing', { count: request.missing })
  return Promise.resolve(window.confirm(question))
}
