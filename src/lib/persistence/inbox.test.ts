import { describe, expect, it } from 'vitest'
import { createCase } from '@/lib/case'
import { sha256Hex } from '@/lib/media'
import { FolderAdapter, SNAPSHOT_FILE } from './folder'
import { createEmptySnapshot, serialize } from './format'
import {
  INBOX_DIR,
  INBOX_LOCK_FILE,
  INBOX_LOCK_FRESH_MS,
  clearInboxLock,
  inboxKey,
  isInboxCandidateName,
  lockedByOther,
  openInbox,
  readInboxLock,
  removeEntries,
  removeImported,
  restoreToInbox,
  scanInbox,
  scanInboxStable,
  writeInboxLock,
} from './inbox'
import { MemoryDirectoryHandle, MemoryFileHandle } from './memoryFs'

/** Datei mit Inhalt in einen Speicher-Ordner legen. */
async function put(dir: MemoryDirectoryHandle, name: string, bytes: number[]) {
  const handle = await dir.getFileHandle(name, { create: true })
  const w = await handle.createWritable()
  await w.write(new Blob([new Uint8Array(bytes)]))
  await w.close()
  return handle
}

const hashOf = (bytes: number[]) => sha256Hex(new Uint8Array(bytes))
const asHandle = (d: MemoryDirectoryHandle) => d.asHandle()

describe('isInboxCandidateName', () => {
  it('nimmt normale Dateien, lässt System-, versteckte und Teildateien weg', () => {
    expect(isInboxCandidateName('Infarkt.png')).toBe(true)
    for (const name of [
      'Thumbs.db',
      'desktop.ini',
      '.DS_Store',
      '._Infarkt.png',
      INBOX_LOCK_FILE,
      '~$folie.pptx',
      'video.mp4.crdownload',
      'bild.png.tmp',
      'clip.mp4.partial',
    ]) {
      expect(isInboxCandidateName(name), name).toBe(false)
    }
  })
})

describe('scanInbox', () => {
  it('liest nur Bilder/Videos, ohne leere Dateien und Unterordner, sortiert', async () => {
    const sync = new MemoryDirectoryHandle('Sync')
    const inbox = (await openInbox(asHandle(sync), true)) as unknown as MemoryDirectoryHandle
    expect(sync.children.has(INBOX_DIR)).toBe(true)
    await put(inbox, 'b.png', [1])
    await put(inbox, 'a.mp4', [2])
    await put(inbox, 'doku.pdf', [3])
    await put(inbox, 'Thumbs.db', [4])
    inbox.children.set('leer.png', new MemoryFileHandle('leer.png'))
    await inbox.getDirectoryHandle('Unterordner', { create: true })
    const unreadable = await put(inbox, 'cloud.jpg', [5])
    unreadable.failRead = true

    const scan = await scanInbox(asHandle(inbox))
    expect(scan.entries.map((e) => e.name)).toEqual(['a.mp4', 'b.png'])
    expect(scan.unavailable).toEqual(['cloud.jpg'])
  })

  it('nimmt PowerPoint-Präsentationen (.pptx) auf, alte .ppt nicht (#44)', async () => {
    const inbox = new MemoryDirectoryHandle('Eingang')
    await put(inbox, 'Fälle.pptx', [1])
    await put(inbox, 'Alt.ppt', [2])
    await put(inbox, 'c.png', [3])
    const scan = await scanInbox(asHandle(inbox))
    expect(scan.entries.map((e) => e.name)).toEqual(['c.png', 'Fälle.pptx'])
  })

  it('ohne Eingang: openInbox(create=false) → null', async () => {
    expect(await openInbox(asHandle(new MemoryDirectoryHandle('Sync')), false)).toBeNull()
  })
})

describe('scanInboxStable', () => {
  it('übergeht Dateien, die sich zwischen den Durchläufen ändern', async () => {
    const inbox = new MemoryDirectoryHandle(INBOX_DIR)
    await put(inbox, 'fertig.png', [1])
    await put(inbox, 'kopiert.png', [2])
    const scan = await scanInboxStable(asHandle(inbox), async () => {
      await put(inbox, 'kopiert.png', [2, 2, 2]) // wächst noch
      await put(inbox, 'neu.png', [3]) // erst jetzt aufgetaucht
    })
    expect(scan.entries.map((e) => e.name)).toEqual(['fertig.png'])
    expect(scan.unstable).toBe(2)
  })
})

describe('removeImported', () => {
  it('löscht nur unveränderte Dateien, deren Inhalt im Bestand liegt', async () => {
    const inbox = new MemoryDirectoryHandle(INBOX_DIR)
    await put(inbox, 'import.png', [1])
    await put(inbox, 'nicht-verwendet.png', [2])
    await put(inbox, 'ersetzt.png', [3])
    const { entries } = await scanInbox(asHandle(inbox))
    await put(inbox, 'ersetzt.png', [3]) // neue Änderungszeit → anderes Original

    const referenced = new Set([await hashOf([1]), await hashOf([2 + 100]), await hashOf([3])])
    const removed = await removeImported(asHandle(inbox), entries, referenced)
    expect(removed).toEqual([{ name: 'import.png', hash: await hashOf([1]) }])
    expect([...inbox.children.keys()].sort()).toEqual(['ersetzt.png', 'nicht-verwendet.png'])
  })
})

describe('restoreToInbox / removeEntries', () => {
  it('legt zurück, weicht bei fremder Datei auf freien Namen aus, überspringt identische', async () => {
    const inbox = new MemoryDirectoryHandle(INBOX_DIR)
    await put(inbox, 'a.png', [9]) // anderes Bild gleichen Namens
    await put(inbox, 'b.png', [2]) // identisch zurückgelegt → nichts tun
    const restored = await restoreToInbox(asHandle(inbox), [
      { name: 'a.png', hash: await hashOf([1]), data: new Blob([new Uint8Array([1])]) },
      { name: 'b.png', hash: await hashOf([2]), data: new Blob([new Uint8Array([2])]) },
      { name: 'c.png', hash: await hashOf([3]), data: new Blob([new Uint8Array([3])]) },
    ])
    expect(restored.map((e) => e.name)).toEqual(['a (2).png', 'c.png'])
    expect([...inbox.children.keys()].sort()).toEqual(['a (2).png', 'a.png', 'b.png', 'c.png'])

    // Wiederherstellen: nur die unverändert zurückgelegten verschwinden wieder.
    await put(inbox, 'c.png', [3, 3]) // inzwischen bearbeitet → bleibt
    await removeEntries(asHandle(inbox), restored)
    expect([...inbox.children.keys()].sort()).toEqual(['a.png', 'b.png', 'c.png'])
  })
})

describe('Markierung „in Arbeit"', () => {
  it('fremde frische Markierung sperrt, eigene und alte nicht', async () => {
    const inbox = new MemoryDirectoryHandle(INBOX_DIR)
    expect(await readInboxLock(asHandle(inbox))).toBeNull()
    await writeInboxLock(asHandle(inbox), 'gerät-a', 1000)
    const lock = await readInboxLock(asHandle(inbox))
    expect(lock).toEqual({ device: 'gerät-a', at: 1000 })
    expect(lockedByOther(lock, 'gerät-b', 2000)).toBe(true)
    expect(lockedByOther(lock, 'gerät-a', 2000)).toBe(false)
    expect(lockedByOther(lock, 'gerät-b', 1000 + INBOX_LOCK_FRESH_MS)).toBe(false)

    await clearInboxLock(asHandle(inbox), 'gerät-b') // fremde bleibt
    expect(inbox.children.has(INBOX_LOCK_FILE)).toBe(true)
    await clearInboxLock(asHandle(inbox), 'gerät-a')
    expect(inbox.children.has(INBOX_LOCK_FILE)).toBe(false)
  })

  it('die Markierung selbst gilt nie als Eingangsdatei', async () => {
    const inbox = new MemoryDirectoryHandle(INBOX_DIR)
    await writeInboxLock(asHandle(inbox), 'gerät-a', 1)
    expect((await scanInbox(asHandle(inbox))).entries).toEqual([])
  })
})

describe('inboxKey', () => {
  it('ändert sich mit Größe oder Änderungszeit', () => {
    const base = { name: 'a.png', size: 1, lastModified: 1 }
    expect(inboxKey(base)).not.toBe(inboxKey({ ...base, size: 2 }))
    expect(inboxKey(base)).not.toBe(inboxKey({ ...base, lastModified: 2 }))
  })
})

describe('FolderAdapter.readIfChangedExternally', () => {
  it('meldet nur fremde Stände, nicht das eigene Schreiben', async () => {
    const dir = new MemoryDirectoryHandle('Sync')
    const adapter = new FolderAdapter(dir.asHandle())
    // Vor dem ersten Lesen/Schreiben gibt es keinen Vergleich.
    expect(await adapter.readIfChangedExternally()).toBeNull()

    await adapter.save({ ...createEmptySnapshot(), cases: [createCase({ title: 'A' })] })
    expect(await adapter.readIfChangedExternally()).toBeNull()

    // Ein anderes Gerät schreibt einen neuen Stand.
    const other = {
      ...createEmptySnapshot(),
      cases: [createCase({ title: 'A' }), createCase({ title: 'B' })],
    }
    await put(dir, SNAPSHOT_FILE, [...new TextEncoder().encode(serialize(other, '2030-01-01T00:00:00.000Z'))])
    const seen = await adapter.readIfChangedExternally()
    expect(seen?.cases.map((c) => c.title)).toEqual(['A', 'B'])

    // Gelesen → bekannt; erneute Prüfung ist ruhig.
    await adapter.load()
    expect(await adapter.readIfChangedExternally()).toBeNull()
  })

  it('gleicher Stand, neu abgelegt (Cloud-Dienst) → keine Meldung', async () => {
    const dir = new MemoryDirectoryHandle('Sync')
    const adapter = new FolderAdapter(dir.asHandle())
    await adapter.save(createEmptySnapshot())
    const handle = await dir.getFileHandle(SNAPSHOT_FILE)
    const text = await (await handle.getFile()).text()
    await put(dir, SNAPSHOT_FILE, [...new TextEncoder().encode(text)])
    expect(await adapter.readIfChangedExternally()).toBeNull()
  })
})
