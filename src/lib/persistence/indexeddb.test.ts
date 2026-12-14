import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  IndexedDBAdapter,
  IndexedDBMediaStore,
  LEGACY_DB_NAMES,
  discardLegacyStorage,
} from './indexeddb'
import { createSeedSnapshot } from '@/lib/seed'
import { sha256Hex } from '@/lib/media'

beforeEach(() => {
  // Jeder Test bekommt einen frischen, leeren Browser-Speicher.
  globalThis.indexedDB = new IDBFactory()
})

async function databaseNames(): Promise<string[]> {
  return (await indexedDB.databases()).map((d) => d.name ?? '')
}

function createDb(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('snapshot')
    req.onsuccess = () => {
      req.result.close()
      resolve()
    }
    req.onerror = () => reject(req.error)
  })
}

describe('IndexedDBAdapter (Snapshot)', () => {
  it('liefert beim Erststart null', async () => {
    expect(await new IndexedDBAdapter().load()).toBeNull()
  })

  it('speichert und lädt den Snapshot', async () => {
    const adapter = new IndexedDBAdapter()
    const snap = createSeedSnapshot()
    await adapter.save(snap)
    expect(await adapter.load()).toEqual(snap)
  })
})

describe('IndexedDBMediaStore (Bilder)', () => {
  const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3])
  const blob = () => new Blob([bytes], { type: 'image/png' })

  it('legt eine Datei unter ihrem SHA-256 ab und liefert sie unverändert zurück', async () => {
    const store = new IndexedDBMediaStore()
    const stored = await store.put(blob())
    expect(stored.hash).toBe(await sha256Hex(bytes))
    expect(stored).toMatchObject({ mime: 'image/png', size: bytes.length })

    const back = await store.get(stored.hash)
    expect(back?.type).toBe('image/png')
    expect(new Uint8Array(await back!.arrayBuffer())).toEqual(bytes)
  })

  it('legt dieselbe Datei nur einmal ab', async () => {
    const store = new IndexedDBMediaStore()
    const a = await store.put(blob())
    const b = await store.put(blob())
    expect(a.hash).toBe(b.hash)
    expect(await store.listHashes()).toEqual([a.hash])
  })

  it('kennt has/delete und liefert null für Unbekanntes', async () => {
    const store = new IndexedDBMediaStore()
    const { hash } = await store.put(blob())
    expect(await store.has(hash)).toBe(true)
    await store.delete(hash)
    expect(await store.has(hash)).toBe(false)
    expect(await store.get(hash)).toBeNull()
  })

  it('beeinflusst den Snapshot-Bereich nicht', async () => {
    const adapter = new IndexedDBAdapter()
    const snap = createSeedSnapshot()
    await adapter.save(snap)
    await new IndexedDBMediaStore().put(blob())
    expect(await adapter.load()).toEqual(snap)
  })
})

describe('discardLegacyStorage', () => {
  it('löscht die Format-1-Datenbanken und lässt v2 stehen', async () => {
    for (const name of LEGACY_DB_NAMES) await createDb(name)
    await new IndexedDBAdapter().save(createSeedSnapshot())

    await discardLegacyStorage()

    const names = await databaseNames()
    for (const name of LEGACY_DB_NAMES) expect(names).not.toContain(name)
    expect(await new IndexedDBAdapter().load()).not.toBeNull()
  })

  it('läuft ohne alte Daten fehlerfrei durch', async () => {
    await expect(discardLegacyStorage()).resolves.toBeUndefined()
  })
})
