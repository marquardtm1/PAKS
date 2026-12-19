import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { IndexedDBAdapter } from './indexeddb'
import { HANDLE_DB_NAME } from './handleStore'
import { paksStorageKeys, wipeDeviceStorage } from './wipe'
import { createSeedSnapshot } from '@/lib/seed'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

async function databaseNames(): Promise<string[]> {
  return (await indexedDB.databases()).map((d) => d.name ?? '')
}

describe('Daten von diesem Gerät löschen', () => {
  it('löscht Stand und gemerkten Sync-Ordner', async () => {
    await new IndexedDBAdapter().save(createSeedSnapshot())
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(HANDLE_DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore('handles')
      req.onsuccess = () => {
        req.result.close()
        resolve()
      }
      req.onerror = () => reject(req.error)
    })
    expect(await databaseNames()).toEqual(expect.arrayContaining(['paks-v2', HANDLE_DB_NAME]))

    await wipeDeviceStorage()

    expect(await databaseNames()).toEqual([])
    expect(await new IndexedDBAdapter().load()).toBeNull()
  })

  it('räumt PAKS-Schlüssel weg, das Farbschema und Fremdes bleiben', () => {
    expect(
      paksStorageKeys([
        'paks.entitlement.v1',
        'paks.backupReminder.v1',
        'paks-device-id',
        'paks-theme',
        'other',
      ]),
    ).toEqual(['paks.entitlement.v1', 'paks.backupReminder.v1', 'paks-device-id'])
  })
})
