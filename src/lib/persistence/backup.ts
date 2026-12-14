/**
 * Sicherung als ZIP-Datei (Weg A): dieselbe Struktur wie der Sync-Ordner —
 *   paks.json          der Stand
 *   media/<hash>.<ext> alle Bilder/Videos, auf die ein Fall verweist
 * Eine entpackte Sicherung ist damit zugleich ein gültiger Sync-Ordner.
 *
 * Die Sicherung ist für den Nutzer selbst und enthält ALLES, auch private
 * Felder und den Lernstand (Weitergabe an andere läuft über stripForSharing).
 *
 * Bilder sind bereits komprimiert (PNG/JPEG/MP4) → im ZIP nur gespeichert
 * (level 0), das spart Zeit ohne nennenswerten Platzverlust.
 */
import { strFromU8, strToU8 } from 'fflate'
import { deserialize, serialize, type Snapshot } from './format'
import { SNAPSHOT_FILE } from './folder'
import { readMediaEntries, unzipBytes, zipWithMedia } from './zipMedia'
import { allReferencedHashes } from '@/lib/caseMedia'
import { PACKAGE_FILE } from '@/lib/packages/packageFile'

/** Fehlerarten beim Laden — der Aufrufer übersetzt sie für die Oberfläche. */
export type BackupErrorCode = 'not-zip' | 'no-snapshot' | 'is-package'

export class BackupError extends Error {
  constructor(
    readonly code: BackupErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'BackupError'
  }
}

/** Dateiname mit Datum, z. B. paks-sicherung-2026-12-14.zip */
export function defaultBackupFilename(date = new Date()): string {
  return `paks-sicherung-${date.toISOString().slice(0, 10)}.zip`
}

export interface BuiltBackup {
  bytes: Uint8Array
  /** Verwiesene Dateien, die nirgends gefunden wurden (fehlen in der Sicherung). */
  missing: string[]
}

/** Erstellt die Sicherung. `getMedia` liefert die Datei zu einem Schlüssel. */
export async function buildBackup(
  snapshot: Snapshot,
  getMedia: (hash: string) => Promise<Blob | null>,
): Promise<BuiltBackup> {
  return zipWithMedia(
    { [SNAPSHOT_FILE]: strToU8(serialize(snapshot)) },
    allReferencedHashes(snapshot.cases),
    getMedia,
  )
}

export interface ReadBackup {
  snapshot: Snapshot
  /** Schlüssel → Datei (nur Dateien, deren Inhalt zum Schlüssel passt). */
  media: Map<string, Blob>
  /** Verwiesene Dateien, die in der Sicherung fehlen oder beschädigt sind. */
  missing: string[]
}

/**
 * Liest eine Sicherung. Jede Datei wird gegen ihren Schlüssel (SHA-256)
 * geprüft — beschädigte oder fremde Dateien werden nicht übernommen.
 */
export async function readBackup(bytes: Uint8Array): Promise<ReadBackup> {
  const entries = await unzipBytes(bytes)
  if (!entries) throw new BackupError('not-zip', 'Keine gültige ZIP-Datei.')
  const json = entries[SNAPSHOT_FILE]
  if (!json) {
    if (entries[PACKAGE_FILE]) {
      throw new BackupError('is-package', 'Das ist ein Paket, keine Sicherung.')
    }
    throw new BackupError('no-snapshot', `${SNAPSHOT_FILE} fehlt in der Sicherung.`)
  }
  const snapshot = deserialize(strFromU8(json))
  const media = await readMediaEntries(entries)
  const missing = [...allReferencedHashes(snapshot.cases)].filter((h) => !media.has(h))
  return { snapshot, media, missing }
}

/** Bytes zum Download anbieten. */
export function downloadBytes(bytes: Uint8Array, filename: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }))
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
  } finally {
    // Kurz verzögert freigeben: manche Browser starten den Download asynchron.
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
}
