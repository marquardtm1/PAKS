/**
 * Merkt sich den verbundenen Sync-Ordner (FileSystemDirectoryHandle).
 *
 * Ein Handle ist strukturiert-klonbar und lässt sich daher in IndexedDB ablegen —
 * so „erinnert" sich die App nach einem Reload an den zuletzt verbundenen Ordner. Der Handle allein gibt aber KEIN Schreibrecht: das muss
 * nach jedem Neustart per Nutzergeste neu erteilt werden (siehe filesystem.ts /
 * Reconnect-Band).
 *
 * Bewusst eine EIGENE Datenbank, getrennt vom Snapshot-Cache (`indexeddb.ts`).
 * Format 2 nutzt einen neuen Namen: die in Format 1 gemerkte Datei (alte
 * Datendatei) wird so nie wieder angesprochen oder überschrieben; die alte DB
 * `paks-filehandle` verwirft discardLegacyStorage().
 */

export const HANDLE_DB_NAME = 'paks-v2-handles'
const STORE_NAME = 'handles'
/** Eigener Schlüssel: ein früher (Entwicklungsstand) gemerkter Datei-Handle wird ignoriert. */
const HANDLE_KEY = 'folder'
const DB_VERSION = 1

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(HANDLE_DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function tx<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode)
    const request = run(transaction.objectStore(STORE_NAME))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

/** Zuletzt verbundenen Handle merken. */
export async function saveHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openDb()
  try {
    await tx(db, 'readwrite', (store) => store.put(handle, HANDLE_KEY))
  } finally {
    db.close()
  }
}

/** Gemerkten Ordner laden (null, wenn nie einer verbunden war). */
export async function loadHandle(): Promise<FileSystemDirectoryHandle | null> {
  const db = await openDb()
  try {
    const stored = await tx<unknown>(db, 'readonly', (store) =>
      store.get(HANDLE_KEY),
    )
    // Defensive: nur echte Ordner-Handles zurückgeben.
    if (stored && (stored as FileSystemHandle).kind === 'directory') {
      return stored as FileSystemDirectoryHandle
    }
    return null
  } finally {
    db.close()
  }
}

/** Verbindung vergessen (beim „Trennen"). */
export async function clearHandle(): Promise<void> {
  const db = await openDb()
  try {
    await tx(db, 'readwrite', (store) => store.delete(HANDLE_KEY))
  } finally {
    db.close()
  }
}
