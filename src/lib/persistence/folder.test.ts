import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { createCase } from '@/lib/case'
import { allReferencedHashes } from '@/lib/caseMedia'
import {
  FolderAdapter,
  FolderMediaMirror,
  MEDIA_DIR,
  PACKAGE_FILE,
  SNAPSHOT_FILE,
  inspectFolder,
} from './folder'
import { createEmptySnapshot } from './format'
import { IndexedDBMediaStore } from './indexeddb'
import { MediaService } from './mediaService'
import { MemoryDirectoryHandle, MemoryFileHandle } from './memoryFs'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

const png = (n: number) => new Blob([new Uint8Array([n, n, n])], { type: 'image/png' })

describe('FolderAdapter (paks.json)', () => {
  it('leerer Ordner → kein Stand; nach dem Schreiben wieder lesbar', async () => {
    const dir = new MemoryDirectoryHandle('Stick')
    const adapter = new FolderAdapter(dir.asHandle())
    expect(await adapter.load()).toBeNull()

    const snap = { ...createEmptySnapshot(), cases: [createCase({ title: 'A' })] }
    await adapter.save(snap)
    expect(dir.children.has(SNAPSHOT_FILE)).toBe(true)
    const back = await adapter.load()
    expect(back?.cases.map((c) => c.title)).toEqual(['A'])
  })

  it('leere paks.json gilt als kein Stand', async () => {
    const dir = new MemoryDirectoryHandle('Stick')
    dir.children.set(SNAPSHOT_FILE, new MemoryFileHandle(SNAPSHOT_FILE))
    expect(await new FolderAdapter(dir.asHandle()).load()).toBeNull()
  })
})

describe('FolderMediaMirror (media/)', () => {
  it('legt Dateien als <hash>.<endung> ab und findet sie nach erneutem Öffnen', async () => {
    const dir = new MemoryDirectoryHandle('Stick')
    const service = new MediaService(new IndexedDBMediaStore())
    const mirror = await FolderMediaMirror.open(dir.asHandle())
    service.attachMirror(mirror)
    const { hash } = await service.put(png(1))

    const media = dir.children.get(MEDIA_DIR) as MemoryDirectoryHandle
    expect([...media.children.keys()]).toEqual([`${hash}.png`])

    const reopened = await FolderMediaMirror.open(dir.asHandle())
    expect(reopened.has(hash)).toBe(true)
    expect((await reopened.get(hash))?.type).toBe('image/png')
  })

  it('ignoriert fremde Dateien im media-Ordner', async () => {
    const dir = new MemoryDirectoryHandle('Stick')
    const media = await dir.getDirectoryHandle(MEDIA_DIR, { create: true })
    await media.getFileHandle('Thumbs.db', { create: true })
    const mirror = await FolderMediaMirror.open(dir.asHandle())
    expect(mirror.hashes()).toEqual([])
  })

  it('von außen gelöschte Datei → get liefert null statt Fehler', async () => {
    const dir = new MemoryDirectoryHandle('Stick')
    const mirror = await FolderMediaMirror.open(dir.asHandle())
    const blob = png(2)
    const hash = 'a'.repeat(64)
    await mirror.put(hash, blob)
    const media = dir.children.get(MEDIA_DIR) as MemoryDirectoryHandle
    media.children.clear()
    expect(await mirror.get(hash)).toBeNull()
    expect(mirror.has(hash)).toBe(false)
  })
})

describe('Abgleich Browser ↔ Ordner', () => {
  it('pushTo kopiert fehlende Dateien in den Ordner, pullFrom zurück', async () => {
    const service = new MediaService(new IndexedDBMediaStore())
    const a = await service.put(png(3))
    const b = await service.put(png(4))
    const dir = new MemoryDirectoryHandle('Stick')
    const mirror = await FolderMediaMirror.open(dir.asHandle())

    expect(await service.pushTo(mirror, [a.hash, b.hash, a.hash])).toBe(2)
    expect(await service.pushTo(mirror, [a.hash, b.hash])).toBe(0)

    // Anderer „Rechner": leerer Browser, gleicher Ordner.
    globalThis.indexedDB = new IDBFactory()
    const other = new MediaService(new IndexedDBMediaStore())
    expect(await other.pullFrom(mirror, [a.hash, b.hash])).toBe(2)
    expect(await other.get(a.hash)).not.toBeNull()
  })

  it('Bereinigung entfernt nur Unbenutztes — Sitzungs-Dateien bleiben', async () => {
    const cache = new IndexedDBMediaStore()
    const old = new MediaService(cache)
    const used = await old.put(png(5))
    const unused = await old.put(png(6))
    const dir = new MemoryDirectoryHandle('Stick')
    const mirror = await FolderMediaMirror.open(dir.asHandle())
    await old.pushTo(mirror, [used.hash, unused.hash])

    // Neuer Start: frische Sitzung mit demselben Speicher.
    const service = new MediaService(cache)
    service.attachMirror(mirror)
    const fresh = await service.put(png(7)) // z. B. gerade ins Formular eingefügt

    const c = createCase({
      title: 'A',
      items: [{ id: 'i', kind: 'image', media: used.hash, mime: 'image/png', annotations: [] }],
    })
    const removed = await service.removeUnreferenced(allReferencedHashes([c]))
    expect(removed).toEqual({ browser: 1, folder: 1 })
    expect(await cache.has(unused.hash)).toBe(false)
    expect(mirror.has(unused.hash)).toBe(false)
    expect(await cache.has(used.hash)).toBe(true)
    expect(await cache.has(fresh.hash)).toBe(true)
    expect(mirror.has(fresh.hash)).toBe(true)
  })

  it('Schreibfehler im Ordner: Datei bleibt im Browser, Fehler wird gemeldet', async () => {
    const service = new MediaService(new IndexedDBMediaStore())
    const errors: unknown[] = []
    service.onMirrorError = (e) => errors.push(e)
    service.attachMirror({
      has: () => false,
      hashes: () => [],
      put: async () => {
        throw new Error('Stick weg')
      },
      get: async () => null,
      delete: async () => {},
    })
    const { hash } = await service.put(png(8))
    expect(errors).toHaveLength(1)
    expect(await service.get(hash)).not.toBeNull()
  })
})

describe('Ordner prüfen, bevor PAKS hineinschreibt', () => {
  const withFiles = (...names: string[]) => {
    const dir = new MemoryDirectoryHandle('Ordner')
    for (const n of names) dir.children.set(n, new MemoryFileHandle(n))
    return dir
  }

  it('leer (Systemdateien zählen nicht)', async () => {
    expect(await inspectFolder(withFiles().asHandle())).toEqual({ kind: 'empty' })
    expect(await inspectFolder(withFiles('Thumbs.db', '.DS_Store').asHandle())).toEqual({ kind: 'empty' })
  })

  it('PAKS-Sync-Ordner', async () => {
    expect(await inspectFolder(withFiles(SNAPSHOT_FILE, 'x.txt').asHandle())).toEqual({ kind: 'paks' })
  })

  it('entpacktes Paket wird erkannt', async () => {
    const dir = withFiles(PACKAGE_FILE)
    dir.children.set(MEDIA_DIR, new MemoryDirectoryHandle(MEDIA_DIR))
    expect(await inspectFolder(dir.asHandle())).toEqual({ kind: 'package' })
  })

  it('belegter fremder Ordner → Rückfrage mit Beispielen', async () => {
    const dir = withFiles('c.pdf', 'a.docx', 'b.png', 'd.txt')
    expect(await inspectFolder(dir.asHandle())).toEqual({
      kind: 'other',
      count: 4,
      examples: ['a.docx', 'b.png', 'c.pdf'],
    })
  })
})
