/**
 * Daten von diesem Gerät löschen (Anmeldebildschirm „Daten löschen“ und
 * „Abmelden“ → „Daten von diesem Gerät löschen“, für gemeinsam genutzte
 * Rechner; Entscheidung 2026-12-19).
 *
 * Gelöscht wird alles, was PAKS im Browser ablegt: Stand und Bilder
 * (`paks-v2`), der gemerkte Sync-Ordner (`paks-v2-handles`; der Ordner selbst
 * bleibt unberührt), Reste aus Format 1 und die kleinen Merkzettel in
 * localStorage/sessionStorage (Tarif-Stand, Erinnerungen, Geräte-ID). Nur das
 * Farbschema bleibt (kein persönliches Datum, verhindert ein Aufblitzen).
 *
 * Der Store muss vorher aufhören zu schreiben (StoreProvider.wipeDevice),
 * sonst legte ein verzögertes Speichern die Datenbank sofort wieder an.
 */
import { DB_NAME, LEGACY_DB_NAMES } from './indexeddb'
import { HANDLE_DB_NAME } from './handleStore'

/** Bleibt beim Löschen stehen (Farbschema, siehe index.html). */
const KEEP_KEYS = new Set(['paks-theme'])

/** Wie lange auf eine blockierte Löschung gewartet wird (andere Tabs). */
const BLOCKED_WAIT_MS = 3_000

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const request = indexedDB.deleteDatabase(name)
      request.onsuccess = () => {
        clearTimeout(timer)
        resolve()
      }
      request.onerror = () => {
        clearTimeout(timer)
        reject(request.error ?? new Error(`IndexedDB ${name}`))
      }
      // Noch in einem anderen Tab geöffnet: der Browser löscht, sobald er frei
      // ist. Nicht endlos warten — die Seite verlässt PAKS ohnehin gleich.
      request.onblocked = () => {
        timer = setTimeout(resolve, BLOCKED_WAIT_MS)
      }
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)))
    }
  })
}

/** Schlüssel, die PAKS in einem Web-Speicher löschen soll. */
export function paksStorageKeys(keys: readonly string[]): string[] {
  return keys.filter((k) => k.startsWith('paks') && !KEEP_KEYS.has(k))
}

function clearWebStorage(storage: Storage | undefined): void {
  if (!storage) return
  try {
    const keys: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i)
      if (k !== null) keys.push(k)
    }
    for (const k of paksStorageKeys(keys)) storage.removeItem(k)
  } catch {
    // Privater Modus o. Ä.: dann gibt es dort nichts Dauerhaftes.
  }
}

/** Löscht alle PAKS-Daten dieses Browsers. Wirft, wenn der Stand nicht gelöscht werden konnte. */
export async function wipeDeviceStorage(): Promise<void> {
  await Promise.all([
    deleteDatabase(DB_NAME),
    deleteDatabase(HANDLE_DB_NAME),
    ...LEGACY_DB_NAMES.map((n) => deleteDatabase(n).catch(() => undefined)),
  ])
  clearWebStorage(globalThis.localStorage)
  clearWebStorage(globalThis.sessionStorage)
}
