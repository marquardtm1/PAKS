/**
 * Sicherung speichern / laden — die Abläufe, die Kopfzeile, Einstellungen und
 * Start-Dialog gemeinsam nutzen (gleiches Verhalten, gleiche Texte).
 */
import { translate, type Locale } from '@/i18n/translate'
import {
  BackupError,
  buildBackup,
  defaultBackupFilename,
  downloadBytes,
  readBackup,
  type ReadBackup,
} from '@/lib/persistence/backup'
import {
  SnapshotFormatError,
  snapshotFormatErrorText,
  type Snapshot,
} from '@/lib/persistence/format'
import { mediaService } from '@/lib/persistence/mediaService'
import { noteBackupSaved } from '@/lib/backupReminder'
import { notify } from '@/lib/notifications'

function errorText(locale: Locale, error: unknown): string {
  if (error instanceof BackupError) {
    const key =
      error.code === 'not-zip'
        ? 'backup.error.notZip'
        : error.code === 'is-package'
          ? 'backup.error.isPackage'
          : 'backup.error.noSnapshot'
    return translate(locale, key)
  }
  if (error instanceof SnapshotFormatError) return snapshotFormatErrorText(locale, error)
  return error instanceof Error ? error.message : String(error)
}

const casesText = (locale: Locale, count: number) =>
  translate(locale, count === 1 ? 'backup.casesOne' : 'backup.casesOther', { count })

/**
 * Erstellt die ZIP-Sicherung und bietet sie zum Download an. Fehlen Bilder,
 * wird vorher gefragt. Liefert true, wenn eine Datei heruntergeladen wurde.
 */
export async function saveBackup(snapshot: Snapshot): Promise<boolean> {
  const locale = snapshot.settings.locale
  try {
    const built = await buildBackup(snapshot, (hash) => mediaService.get(hash))
    if (
      built.missing.length > 0 &&
      !window.confirm(translate(locale, 'backup.missingOnSave', { count: built.missing.length }))
    ) {
      return false
    }
    downloadBytes(built.bytes, defaultBackupFilename(), 'application/zip')
    noteBackupSaved()
    return true
  } catch (e) {
    notify(translate(locale, 'backup.saveFailed', { error: errorText(locale, e) }), 'error')
    return false
  }
}

/**
 * Liest eine Sicherung, fragt nach (ersetzt den Stand vollständig), legt die
 * Bilder ab und übergibt den Stand an `apply`. Bilder zuerst — der Stand
 * verweist so nie auf eine fehlende Datei (auch nicht im Sync-Ordner).
 */
export async function loadBackup(
  file: File,
  current: Snapshot,
  apply: (snapshot: Snapshot) => void,
): Promise<void> {
  const locale = current.settings.locale
  let read: ReadBackup
  try {
    read = await readBackup(new Uint8Array(await file.arrayBuffer()))
  } catch (e) {
    notify(translate(locale, 'backup.readFailed', { error: errorText(locale, e) }), 'error')
    return
  }
  let question = translate(locale, 'backup.loadConfirm', {
    current: casesText(locale, current.cases.length),
    incoming: casesText(locale, read.snapshot.cases.length),
  })
  if (read.missing.length > 0) {
    question += translate(locale, 'backup.loadMissing', { count: read.missing.length })
  }
  if (!window.confirm(question)) return
  try {
    for (const blob of read.media.values()) await mediaService.put(blob)
  } catch (e) {
    notify(translate(locale, 'backup.readFailed', { error: errorText(locale, e) }), 'error')
    return
  }
  apply(read.snapshot)
  notify(translate(locale, 'backup.loaded'), 'success')
}
