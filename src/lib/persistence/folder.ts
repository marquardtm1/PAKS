/**
 * Synchronisieren mit einem Ordner über die File System Access API (nur Chromium).
 *
 * Aufbau des Ordners:
 *   paks.json          der Stand (Fälle, Kategorien, Felder, Lernstand, Einstellungen)
 *   media/<hash>.<ext> Bild-/Videodateien, inhaltsadressiert (SHA-256), nie verändert
 *
 * paks.json wird über `createWritable()` geschrieben: der Browser schreibt in eine
 * temporäre Kopie und tauscht beim `close()` — ein Absturz mitten im Schreiben
 * zerstört die bestehende Datei nicht. Bilder werden vor dem Stand geschrieben,
 * damit paks.json nie auf eine fehlende Datei verweist.
 */
import type { PersistenceAdapter, PersistenceCapabilities } from './adapter'
import { deserialize, serialize, type Snapshot } from './format'
import type { MediaMirror } from './mediaService'
import { extensionForMime, isMediaHash } from '@/lib/media'

export const SNAPSHOT_FILE = 'paks.json'
export const MEDIA_DIR = 'media'
/** Hauptdatei eines Pakets (siehe lib/packages/packageFile.ts). */
export const PACKAGE_FILE = 'paket.json'

/** Systemdateien, die einen Ordner nicht „belegt" machen. */
const IGNORED_ENTRIES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini'])

/** Was liegt in einem gewählten Ordner? */
export type FolderContents =
  | { kind: 'paks' }
  | { kind: 'empty' }
  | { kind: 'package' }
  | { kind: 'other'; count: number; examples: string[] }

/**
 * Inhalt eines zum Synchronisieren gewählten Ordners prüfen — BEVOR PAKS
 * hineinschreibt. paks.json → PAKS-Daten (Abgleich). paket.json → entpacktes
 * Paket (ablehnen: Paket installieren). Sonst belegt → nur nach Rückfrage
 * schreiben (der Stand enthält auch private Felder).
 */
export async function inspectFolder(dir: FileSystemDirectoryHandle): Promise<FolderContents> {
  const names: string[] = []
  for await (const [name] of dir.entries()) {
    if (!IGNORED_ENTRIES.has(name.toLowerCase())) names.push(name)
  }
  if (names.includes(SNAPSHOT_FILE)) return { kind: 'paks' }
  if (names.includes(PACKAGE_FILE)) return { kind: 'package' }
  if (names.length === 0) return { kind: 'empty' }
  return { kind: 'other', count: names.length, examples: names.sort().slice(0, 3) }
}

/** true, wenn der Browser Ordner wählen und beschreiben kann (Chromium). */
export function supportsFolderSync(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window
}

/** AbortError = der Nutzer hat den Auswahl-Dialog abgebrochen (kein echter Fehler). */
export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function isNotFoundError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'NotFoundError'
}

/**
 * Stellt sicher, dass Schreibrecht besteht. `request=false` fragt nur den Status ab
 * (Start ohne Nutzergeste), `request=true` fordert es an (nur in einer Nutzergeste).
 */
export async function ensureReadwritePermission(
  handle: FileSystemHandle,
  request: boolean,
): Promise<PermissionState> {
  const descriptor: FileSystemHandlePermissionDescriptor = { mode: 'readwrite' }
  const current = await handle.queryPermission(descriptor)
  if (current === 'granted') return 'granted'
  if (!request) return current
  return handle.requestPermission(descriptor)
}

async function writeFile(
  dir: FileSystemDirectoryHandle,
  name: string,
  data: Blob | string,
): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true })
  const writable = await handle.createWritable()
  try {
    await writable.write(data)
    await writable.close()
  } catch (error) {
    // Angefangene Schreibsitzung verwerfen → bestehende Datei bleibt unangetastet.
    try {
      await writable.abort()
    } catch {
      // abort kann selbst scheitern (Ordner weg) — irrelevant.
    }
    throw error
  }
}

/** Der Stand (paks.json) im Sync-Ordner. */
export class FolderAdapter implements PersistenceAdapter {
  readonly name = 'folder'
  readonly capabilities: PersistenceCapabilities = { livePersist: true, pickFile: true }

  /**
   * Der Stand, den PAKS zuletzt aus paks.json gelesen oder hineingeschrieben hat
   * (savedAt + Dateimerkmale). Grundlage, um Änderungen von außen zu erkennen
   * (anderes Gerät über einen Cloud-Ordner, Kopie vom Stick).
   */
  private known: { savedAt: string; lastModified: number; size: number } | null = null
  /** Laufende Schreibvorgänge + Zähler aller Schreibvorgänge (gegen Fehlalarme). */
  private writing = 0
  private generation = 0

  constructor(readonly dir: FileSystemDirectoryHandle) {}

  private async readSnapshotFile(): Promise<File | null> {
    try {
      return await (await this.dir.getFileHandle(SNAPSHOT_FILE)).getFile()
    } catch (error) {
      if (isNotFoundError(error)) return null
      throw error
    }
  }

  /** Liegt bereits ein Stand im Ordner? null = noch keiner (neuer/leerer Ordner). */
  async load(): Promise<Snapshot | null> {
    const file = await this.readSnapshotFile()
    if (!file) return null
    const text = await file.text()
    if (text.trim() === '') return null
    const snapshot = deserialize(text)
    this.known = { savedAt: snapshot.savedAt, lastModified: file.lastModified, size: file.size }
    return snapshot
  }

  async save(snapshot: Snapshot): Promise<void> {
    const savedAt = new Date().toISOString()
    this.writing++
    this.generation++
    try {
      await writeFile(this.dir, SNAPSHOT_FILE, serialize(snapshot, savedAt))
      const file = await this.readSnapshotFile()
      this.known = file
        ? { savedAt, lastModified: file.lastModified, size: file.size }
        : { savedAt, lastModified: 0, size: 0 }
    } finally {
      this.writing--
    }
  }

  /**
   * Wurde paks.json seit dem letzten Lesen/Schreiben durch PAKS von außen
   * geändert? Liefert dann den fremden Stand, sonst null. Günstig: gelesen wird
   * nur, wenn sich Änderungszeit oder Größe der Datei geändert haben; ein Stand
   * mit demselben savedAt (z. B. vom Cloud-Dienst neu abgelegt) zählt nicht.
   * Läuft gerade ein eigenes Schreiben, wird nicht geprüft (kein Fehlalarm).
   */
  async readIfChangedExternally(): Promise<Snapshot | null> {
    if (this.writing > 0 || !this.known) return null
    const generation = this.generation
    const file = await this.readSnapshotFile()
    if (!file) return null
    const known = this.known
    if (file.lastModified === known.lastModified && file.size === known.size) return null
    const text = await file.text()
    if (text.trim() === '') return null
    const snapshot = deserialize(text)
    // Inzwischen selbst geschrieben → das Ergebnis ist nicht mehr aussagekräftig.
    if (this.writing > 0 || generation !== this.generation) return null
    if (snapshot.savedAt === known.savedAt) {
      this.known = { ...known, lastModified: file.lastModified, size: file.size }
      return null
    }
    return snapshot
  }
}

/**
 * Der media/-Ordner als Spiegel des Bild-Speichers. Beim Öffnen wird der Inhalt
 * einmal gelistet (Schlüssel → Dateiname); danach ist `has` ohne Dateizugriff.
 */
export class FolderMediaMirror implements MediaMirror {
  private readonly names = new Map<string, string>()

  private constructor(private readonly media: FileSystemDirectoryHandle) {}

  static async open(dir: FileSystemDirectoryHandle): Promise<FolderMediaMirror> {
    const media = await dir.getDirectoryHandle(MEDIA_DIR, { create: true })
    const mirror = new FolderMediaMirror(media)
    await mirror.rescan()
    return mirror
  }

  /**
   * Inhalt von media/ neu einlesen — nötig, wenn ein anderes Gerät (Cloud-Ordner)
   * Dateien hinzugefügt hat, auf die ein übernommener Stand verweist.
   */
  async rescan(): Promise<void> {
    for await (const [name, handle] of this.media.entries()) {
      if (handle.kind !== 'file') continue
      const hash = name.split('.')[0]
      if (isMediaHash(hash)) this.names.set(hash, name)
    }
  }

  has(hash: string): boolean {
    return this.names.has(hash)
  }

  hashes(): string[] {
    return [...this.names.keys()]
  }

  async put(hash: string, data: Blob): Promise<void> {
    if (this.names.has(hash)) return // inhaltsadressiert: schon da = identisch
    const name = `${hash}.${extensionForMime(data.type)}`
    await writeFile(this.media, name, data)
    this.names.set(hash, name)
  }

  async get(hash: string): Promise<Blob | null> {
    const name = this.names.get(hash)
    if (!name) return null
    try {
      // File.type leitet der Browser aus der Endung ab.
      return await (await this.media.getFileHandle(name)).getFile()
    } catch (error) {
      if (!isNotFoundError(error)) throw error
      this.names.delete(hash) // von außen gelöscht
      return null
    }
  }

  async delete(hash: string): Promise<void> {
    const name = this.names.get(hash)
    if (!name) return
    try {
      await this.media.removeEntry(name)
    } catch (error) {
      if (!isNotFoundError(error)) throw error
    }
    this.names.delete(hash)
  }
}
