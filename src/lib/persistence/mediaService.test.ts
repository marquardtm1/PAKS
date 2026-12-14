import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { IndexedDBMediaStore } from './indexeddb'
import { MediaService, type MediaMirror } from './mediaService'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

class MemoryMirror implements MediaMirror {
  files = new Map<string, Blob>()
  has(hash: string) {
    return this.files.has(hash)
  }
  hashes() {
    return [...this.files.keys()]
  }
  async delete(hash: string) {
    this.files.delete(hash)
  }
  async put(hash: string, data: Blob) {
    this.files.set(hash, data)
  }
  async get(hash: string) {
    return this.files.get(hash) ?? null
  }
}

const png = () => new Blob([new Uint8Array([9, 8, 7])], { type: 'image/png' })

describe('MediaService', () => {
  it('schreibt ohne Spiegel nur in den Browser', async () => {
    const service = new MediaService(new IndexedDBMediaStore())
    const { hash } = await service.put(png())
    expect(await service.get(hash)).not.toBeNull()
  })

  it('schreibt mit Spiegel zusätzlich dorthin', async () => {
    const mirror = new MemoryMirror()
    const service = new MediaService(new IndexedDBMediaStore())
    service.attachMirror(mirror)
    const { hash } = await service.put(png())
    expect(mirror.files.get(hash)?.type).toBe('image/png')
  })

  it('holt Fehlendes aus dem Spiegel und übernimmt es in den Browser', async () => {
    const cache = new IndexedDBMediaStore()
    const mirror = new MemoryMirror()
    const other = new MediaService(new IndexedDBMediaStore())
    other.attachMirror(mirror)
    const { hash } = await other.put(png())
    await cache.delete(hash) // anderer „Rechner": Browser leer, Ordner hat die Datei

    const service = new MediaService(cache)
    expect(await service.get(hash)).toBeNull()
    service.attachMirror(mirror)
    expect(await service.get(hash)).not.toBeNull()
    expect(await cache.has(hash)).toBe(true)
  })
})
