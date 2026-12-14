/**
 * Browser-Speicher (IndexedDB) für Format 2.
 *
 * Eine Datenbank `paks-v2` mit zwei Bereichen:
 *   - snapshot: der Snapshot (ohne Bild-Bytes) unter einem festen Schlüssel.
 *   - media:    Bild-/Video-Bytes, inhaltsadressiert (SHA-256 → Datensatz).
 *
 * Der Browser-Speicher ist der immer verfügbare Sicherheits-Spiegel; ist ein
 * Sync-Ordner verbunden, schreibt der PersistenceManager zusätzlich dorthin.
 *
 * Format-1-Daten lagen in einer anderen Datenbank (`paks`) und werden NICHT
 * übernommen — discardLegacyStorage() verwirft sie beim Start still.
 */
import type { PersistenceAdapter, PersistenceCapabilities } from './adapter'
import { fromParsed, type Snapshot } from './format'
import { sha256Hex } from '@/lib/media'

export const DB_NAME = 'paks-v2'
const DB_VERSION = 1
const SNAPSHOT_STORE = 'snapshot'
const MEDIA_STORE = 'media'
const SNAPSHOT_KEY = 'current'

/** Datenbanken aus Format 1, die beim Start verworfen werden. */
export const LEGACY_DB_NAMES = ['paks', 'paks-filehandle'] as const

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE)
      }
      if (!db.objectStoreNames.contains(MEDIA_STORE)) {
        db.createObjectStore(MEDIA_STORE)
      }
    }
    request.onsuccess = () => {
      const db = request.result
      // Öffnet eine neuere App-Version die DB mit höherer Version, diese
      // Verbindung freigeben statt das Upgrade zu blockieren.
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  })
}

function tx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(storeName, mode)
        const request = run(transaction.objectStore(storeName))
        transaction.oncomplete = () => {
          db.close()
          resolve(request.result)
        }
        transaction.onerror = () => {
          db.close()
          reject(transaction.error)
        }
        transaction.onabort = () => {
          db.close()
          reject(transaction.error)
        }
      }),
  )
}

export class IndexedDBAdapter implements PersistenceAdapter {
  readonly name = 'indexeddb'
  readonly capabilities: PersistenceCapabilities = {
    livePersist: true,
    pickFile: false,
  }

  async load(): Promise<Snapshot | null> {
    const stored = await tx<unknown>(SNAPSHOT_STORE, 'readonly', (store) =>
      store.get(SNAPSHOT_KEY),
    )
    if (stored == null) return null
    // Validiert über das gemeinsame Format — kein Sonderweg.
    return fromParsed(stored)
  }

  async save(snapshot: Snapshot): Promise<void> {
    // Als reines Objekt ablegen (strukturiert klonbar); Validierung beim Laden.
    await tx(SNAPSHOT_STORE, 'readwrite', (store) =>
      store.put(snapshot, SNAPSHOT_KEY),
    )
  }
}

/** Ergebnis des Ablegens einer Datei im Bild-Speicher. */
export interface StoredMedia {
  /** SHA-256 der Bytes (Hex) — der Schlüssel, unter dem `MediaItem.media` verweist. */
  hash: string
  mime: string
  size: number
}

/**
 * Datensatz im media-Bereich. Bewusst ArrayBuffer statt Blob: überall
 * strukturiert klonbar und in Tests (Node) ohne Sonderbehandlung nutzbar.
 */
interface MediaRecord {
  mime: string
  bytes: ArrayBuffer
}

/**
 * Inhaltsadressierter Bild-Speicher im Browser. Einmal geschriebene Einträge
 * ändern sich nie; dieselbe Datei wird nur einmal abgelegt.
 */
export class IndexedDBMediaStore {
  /** Datei ablegen; liefert ihren Schlüssel. Bereits vorhandene Bytes werden nicht erneut geschrieben. */
  async put(data: Blob): Promise<StoredMedia> {
    const bytes = await data.arrayBuffer()
    const hash = await sha256Hex(bytes)
    const mime = data.type || 'application/octet-stream'
    if (!(await this.has(hash))) {
      const record: MediaRecord = { mime, bytes }
      await tx(MEDIA_STORE, 'readwrite', (store) => store.put(record, hash))
    }
    return { hash, mime, size: bytes.byteLength }
  }

  /** Bytes zum Schlüssel als Blob, oder null wenn nicht vorhanden. */
  async get(hash: string): Promise<Blob | null> {
    const record = await tx<MediaRecord | undefined>(
      MEDIA_STORE,
      'readonly',
      (store) => store.get(hash),
    )
    if (!record) return null
    return new Blob([record.bytes], { type: record.mime })
  }

  async has(hash: string): Promise<boolean> {
    const count = await tx<number>(MEDIA_STORE, 'readonly', (store) =>
      store.count(hash),
    )
    return count > 0
  }

  /** Alle gespeicherten Schlüssel (für Abgleich mit Sync-Ordner und Bereinigung). */
  async listHashes(): Promise<string[]> {
    const keys = await tx<IDBValidKey[]>(MEDIA_STORE, 'readonly', (store) =>
      store.getAllKeys(),
    )
    return keys.map(String)
  }

  async delete(hash: string): Promise<void> {
    await tx(MEDIA_STORE, 'readwrite', (store) => store.delete(hash))
  }
}

/**
 * Verwirft Format-1-Daten im Browser still (ohne Rückfrage, ohne Absturz).
 * Best effort: Fehler werden geschluckt; ist die alte DB noch in einem anderen
 * Tab geöffnet („blocked"), wird nicht gewartet — der Browser löscht sie, sobald
 * dieser Tab schließt.
 */
export async function discardLegacyStorage(): Promise<void> {
  await Promise.all(
    LEGACY_DB_NAMES.map(
      (name) =>
        new Promise<void>((resolve) => {
          try {
            const request = indexedDB.deleteDatabase(name)
            request.onsuccess = () => resolve()
            request.onerror = () => resolve()
            request.onblocked = () => resolve()
          } catch {
            resolve()
          }
        }),
    ),
  )
}
