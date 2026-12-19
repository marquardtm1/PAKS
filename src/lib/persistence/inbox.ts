/**
 * Eingangsordner: Unterordner „Eingang" im Sync-Ordner. Bild- und Videodateien,
 * die der Nutzer dort hineinlegt (Explorer, anderes Gerät über einen Cloud-
 * Ordner), bietet PAKS zum Anlegen an — über dieselben Dialoge wie beim Ablegen
 * im Fenster. Nach dem Import verschwinden sie aus dem Eingang, bei Abbrechen
 * bleiben sie liegen.
 *
 * Kein eigenes Protokoll: Was importiert ist, ist nicht mehr im Eingang — der
 * Ordnerinhalt ist selbst der Stand. Gelöscht wird nur, was nachweislich im
 * Bestand angekommen ist (SHA-256 der Datei gehört zu einem neuen Fall) und sich
 * seit dem Einlesen nicht verändert hat.
 *
 * Hier nur Dateilogik (mit den Ordnern aus memoryFs testbar); den Ablauf mit
 * Dialogen steuert `useInbox`.
 */
import { isPresentationName } from '@/lib/pptx/limits'
import { sha256Hex } from '@/lib/media'

/** Fester Name (Teil der Daten, nicht der Oberfläche → unabhängig von der Sprache). */
export const INBOX_DIR = 'Eingang'
/** Markierung „wird gerade auf einem Gerät importiert" (gegen Doppel-Import). */
export const INBOX_LOCK_FILE = '.paks-in-arbeit.json'
/** So lange gilt die Markierung eines anderen Geräts als frisch. */
export const INBOX_LOCK_FRESH_MS = 10 * 60 * 1000
/** Größere Dateien werden vorab nicht gegen den Bestand geprüft (Speicherbedarf). */
export const INBOX_HASH_MAX_BYTES = 100 * 1024 * 1024

const SYSTEM_FILES = new Set(['thumbs.db', 'desktop.ini', 'icon\r'])
const TEMP_SUFFIXES = ['.tmp', '.temp', '.crdownload', '.part', '.partial', '.download', '.opdownload']

/**
 * Kommt der Dateiname als Eingangsdatei in Frage? Ausgeschlossen: versteckte
 * Dateien (auch die Markierung, `._…` von macOS), Office-/Cloud-Temporärdateien,
 * Systemdateien und halbe Downloads.
 */
export function isInboxCandidateName(name: string): boolean {
  const lower = name.toLowerCase()
  if (lower.startsWith('.') || lower.startsWith('~')) return false
  if (SYSTEM_FILES.has(lower)) return false
  return !TEMP_SUFFIXES.some((suffix) => lower.endsWith(suffix))
}

/** Bild oder Video (der Browser leitet den Typ aus der Endung ab). */
export function isMediaFile(file: Pick<File, 'type'>): boolean {
  return file.type.startsWith('image/') || file.type.startsWith('video/')
}

/** Datei, die der Eingang aufnimmt: Bild, Video oder PowerPoint-Präsentation (#44). */
export function isInboxFile(file: Pick<File, 'type' | 'name'>): boolean {
  return isMediaFile(file) || isPresentationName(file.name)
}

/** Eine Datei im Eingang, wie sie beim Einlesen vorgefunden wurde. */
export interface InboxEntry {
  name: string
  size: number
  lastModified: number
  file: File
}

/** Identität einer Eingangsdatei: ändert sich, sobald die Datei ersetzt wird. */
export function inboxKey(entry: Pick<InboxEntry, 'name' | 'size' | 'lastModified'>): string {
  return `${entry.name}|${entry.size}|${entry.lastModified}`
}

export interface InboxScan {
  entries: InboxEntry[]
  /** Dateien, die sich nicht lesen ließen (z. B. nur online in der Cloud). */
  unavailable: string[]
}

/** Den Eingang im Sync-Ordner öffnen (beim Verbinden anlegen, damit er sichtbar ist). */
export async function openInbox(
  syncDir: FileSystemDirectoryHandle,
  create: boolean,
): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await syncDir.getDirectoryHandle(INBOX_DIR, { create })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return null
    throw error
  }
}

/** Bild-, Video- und Präsentationsdateien im Eingang (ohne Unterordner), nach Namen sortiert. */
export async function scanInbox(inbox: FileSystemDirectoryHandle): Promise<InboxScan> {
  const entries: InboxEntry[] = []
  const unavailable: string[] = []
  for await (const [name, handle] of inbox.entries()) {
    if (handle.kind !== 'file' || !isInboxCandidateName(name)) continue
    let file: File
    try {
      file = await (handle as FileSystemFileHandle).getFile()
    } catch {
      unavailable.push(name)
      continue
    }
    if (file.size === 0 || !isInboxFile(file)) continue
    entries.push({ name, size: file.size, lastModified: file.lastModified, file })
  }
  entries.sort((a, b) => a.name.localeCompare(b.name))
  unavailable.sort((a, b) => a.localeCompare(b))
  return { entries, unavailable }
}

/**
 * Zweimal einlesen und nur Dateien übernehmen, deren Größe und Änderungszeit
 * dazwischen gleich blieben — eine Datei, die gerade noch kopiert oder vom
 * Cloud-Dienst geladen wird, gilt noch nicht. `unstable` > 0 → später erneut prüfen.
 */
export async function scanInboxStable(
  inbox: FileSystemDirectoryHandle,
  wait: () => Promise<void>,
): Promise<InboxScan & { unstable: number }> {
  const first = await scanInbox(inbox)
  if (first.entries.length === 0) return { ...first, unstable: 0 }
  await wait()
  const second = await scanInbox(inbox)
  const before = new Set(first.entries.map(inboxKey))
  const entries = second.entries.filter((e) => before.has(inboxKey(e)))
  return { entries, unavailable: second.unavailable, unstable: second.entries.length - entries.length }
}

/** SHA-256 einer Datei, oder null, wenn sie für die Vorab-Prüfung zu groß ist. */
export async function hashInboxFile(file: File): Promise<string | null> {
  if (file.size > INBOX_HASH_MAX_BYTES) return null
  return sha256Hex(await file.arrayBuffer())
}

/** Eine aus dem Eingang entfernte Datei — genug, um sie bei Rückgängig zurückzulegen. */
export interface RemovedInboxFile {
  name: string
  hash: string
}

/**
 * Importierte Dateien aus dem Eingang löschen. Gelöscht wird eine Datei nur,
 * wenn sie unverändert ist (Größe + Änderungszeit wie beim Einlesen) und ihr
 * Inhalt im Bestand liegt (`referenced`). Liefert die gelöschten Dateien;
 * nicht löschbare (gesperrt, inzwischen ersetzt) bleiben stehen.
 */
export async function removeImported(
  inbox: FileSystemDirectoryHandle,
  entries: readonly InboxEntry[],
  referenced: ReadonlySet<string>,
): Promise<RemovedInboxFile[]> {
  const removed: RemovedInboxFile[] = []
  for (const entry of entries) {
    try {
      const file = await (await inbox.getFileHandle(entry.name)).getFile()
      if (file.size !== entry.size || file.lastModified !== entry.lastModified) continue
      const hash = await sha256Hex(await file.arrayBuffer())
      if (!referenced.has(hash)) continue
      await inbox.removeEntry(entry.name)
      removed.push({ name: entry.name, hash })
    } catch (error) {
      console.warn(`[PAKS] Eingang: „${entry.name}" konnte nicht entfernt werden:`, error)
    }
  }
  return removed
}

async function fileExists(dir: FileSystemDirectoryHandle, name: string): Promise<File | null> {
  try {
    return await (await dir.getFileHandle(name)).getFile()
  } catch {
    return null
  }
}

/** Freier Name: „bild.png" → „bild (2).png", „bild (3).png" … */
async function freeName(dir: FileSystemDirectoryHandle, name: string): Promise<string> {
  if (!(await fileExists(dir, name))) return name
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  for (let i = 2; ; i++) {
    const candidate = `${base} (${i})${ext}`
    if (!(await fileExists(dir, candidate))) return candidate
  }
}

/**
 * Dateien in den Eingang zurücklegen (Rückgängig eines Eingangs-Imports). Liegt
 * dort schon dieselbe Datei, wird nichts geschrieben; ein gleichnamiges anderes
 * Bild bleibt unberührt, die Datei bekommt einen freien Namen. Liefert die
 * zurückgelegten Dateien (für ein späteres Wiederherstellen).
 */
export async function restoreToInbox(
  inbox: FileSystemDirectoryHandle,
  files: readonly { name: string; hash: string; data: Blob }[],
): Promise<InboxEntry[]> {
  const restored: InboxEntry[] = []
  for (const { name, hash, data } of files) {
    const existing = await fileExists(inbox, name)
    if (existing && existing.size === data.size) {
      if ((await sha256Hex(await existing.arrayBuffer())) === hash) continue
    }
    const target = await freeName(inbox, name)
    const handle = await inbox.getFileHandle(target, { create: true })
    const writable = await handle.createWritable()
    try {
      await writable.write(data)
      await writable.close()
    } catch (error) {
      try {
        await writable.abort()
      } catch {
        // egal
      }
      throw error
    }
    const file = await handle.getFile()
    restored.push({ name: target, size: file.size, lastModified: file.lastModified, file })
  }
  return restored
}

/**
 * Zurückgelegte Dateien wieder entfernen (Wiederherstellen nach Rückgängig).
 * Nur unveränderte Dateien — hat der Nutzer sie inzwischen bearbeitet, bleiben sie.
 */
export async function removeEntries(
  inbox: FileSystemDirectoryHandle,
  entries: readonly InboxEntry[],
): Promise<void> {
  for (const entry of entries) {
    const file = await fileExists(inbox, entry.name)
    if (!file || file.size !== entry.size || file.lastModified !== entry.lastModified) continue
    try {
      await inbox.removeEntry(entry.name)
    } catch (error) {
      console.warn(`[PAKS] Eingang: „${entry.name}" konnte nicht entfernt werden:`, error)
    }
  }
}

// ── Markierung „in Arbeit" (mehrere Geräte über einen Cloud-Ordner) ───────────

export interface InboxLock {
  device: string
  at: number
}

export async function readInboxLock(inbox: FileSystemDirectoryHandle): Promise<InboxLock | null> {
  const file = await fileExists(inbox, INBOX_LOCK_FILE)
  if (!file) return null
  try {
    const parsed: unknown = JSON.parse(await file.text())
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as InboxLock).device === 'string' &&
      typeof (parsed as InboxLock).at === 'number'
    ) {
      return parsed as InboxLock
    }
  } catch {
    // kaputte Markierung = keine
  }
  return null
}

/** true, wenn ein ANDERES Gerät den Eingang gerade (frisch) bearbeitet. */
export function lockedByOther(lock: InboxLock | null, device: string, now: number): boolean {
  return lock !== null && lock.device !== device && now - lock.at < INBOX_LOCK_FRESH_MS
}

export async function writeInboxLock(
  inbox: FileSystemDirectoryHandle,
  device: string,
  now: number,
): Promise<void> {
  const handle = await inbox.getFileHandle(INBOX_LOCK_FILE, { create: true })
  const writable = await handle.createWritable()
  await writable.write(JSON.stringify({ device, at: now } satisfies InboxLock))
  await writable.close()
}

/** Eigene Markierung entfernen (eine fremde bleibt stehen). */
export async function clearInboxLock(
  inbox: FileSystemDirectoryHandle,
  device: string,
): Promise<void> {
  const lock = await readInboxLock(inbox)
  if (!lock || lock.device !== device) return
  try {
    await inbox.removeEntry(INBOX_LOCK_FILE)
  } catch {
    // schon weg
  }
}
