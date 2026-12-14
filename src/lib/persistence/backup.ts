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
import { strFromU8, strToU8, unzip, zip, type AsyncZippable, type Unzipped } from 'fflate'
import { deserialize, serialize, type Snapshot } from './format'
import { SNAPSHOT_FILE, MEDIA_DIR } from './folder'
import { allReferencedHashes } from '@/lib/caseMedia'
import { extensionForMime, isMediaHash, mimeForExtension, sha256Hex } from '@/lib/media'

/** Fehlerarten beim Laden — der Aufrufer übersetzt sie für die Oberfläche. */
export type BackupErrorCode = 'not-zip' | 'no-snapshot'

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
  const media: AsyncZippable = {}
  const missing: string[] = []
  for (const hash of allReferencedHashes(snapshot.cases)) {
    const blob = await getMedia(hash)
    if (!blob) {
      missing.push(hash)
      continue
    }
    const bytes = new Uint8Array(await blob.arrayBuffer())
    media[`${hash}.${extensionForMime(blob.type)}`] = [bytes, { level: 0 }]
  }
  const files: AsyncZippable = {
    [SNAPSHOT_FILE]: [strToU8(serialize(snapshot)), { level: 6 }],
    [MEDIA_DIR]: media,
  }
  const bytes = await new Promise<Uint8Array>((resolve, reject) =>
    zip(files, (err, data) => (err ? reject(err) : resolve(data))),
  )
  return { bytes, missing }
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
  let entries: Unzipped
  try {
    entries = await new Promise<Unzipped>((resolve, reject) =>
      unzip(bytes, (err, data) => (err ? reject(err) : resolve(data))),
    )
  } catch {
    throw new BackupError('not-zip', 'Keine gültige ZIP-Datei.')
  }
  const json = entries[SNAPSHOT_FILE]
  if (!json) throw new BackupError('no-snapshot', `${SNAPSHOT_FILE} fehlt in der Sicherung.`)
  const snapshot = deserialize(strFromU8(json))

  const media = new Map<string, Blob>()
  const prefix = `${MEDIA_DIR}/`
  for (const [path, data] of Object.entries(entries)) {
    if (!path.startsWith(prefix)) continue
    const name = path.slice(prefix.length)
    const dot = name.lastIndexOf('.')
    const hash = dot > 0 ? name.slice(0, dot) : name
    if (!isMediaHash(hash)) continue
    if ((await sha256Hex(data)) !== hash) continue // beschädigt
    const ext = dot > 0 ? name.slice(dot + 1) : ''
    media.set(hash, new Blob([data as BlobPart], { type: mimeForExtension(ext) }))
  }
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
