import { IDBFactory } from 'fake-indexeddb'
import { strToU8, zipSync } from 'fflate'
import { beforeEach, describe, expect, it } from 'vitest'
import { createCase } from '@/lib/case'
import { BackupError, buildBackup, readBackup } from './backup'
import { createEmptySnapshot, type Snapshot } from './format'
import { IndexedDBMediaStore } from './indexeddb'
import { MediaService } from './mediaService'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

const blob = (n: number, type: string) => new Blob([new Uint8Array([n, n + 1, n + 2, n])], { type })

async function fixture() {
  const service = new MediaService(new IndexedDBMediaStore())
  const img = await service.put(blob(1, 'image/png'))
  const vid = await service.put(blob(2, 'video/mp4'))
  const poster = await service.put(blob(3, 'image/jpeg'))
  const snapshot: Snapshot = {
    ...createEmptySnapshot(),
    cases: [
      createCase({
        title: 'Bild',
        fields: { geheim: 'privat bleibt in der eigenen Sicherung' },
        items: [
          {
            id: 'a',
            kind: 'image',
            media: img.hash,
            mime: 'image/png',
            // Text-Markierung geht wie jede andere Markierung mit.
            annotations: [{ id: 't', type: 'text', color: 'yellow', x: 0.2, y: 0.3, size: 0.055, label: 'Infarkt', solution: true }],
          },
        ],
      }),
      createCase({
        title: 'Video',
        items: [{ id: 'b', kind: 'video', media: vid.hash, mime: 'video/mp4', poster: poster.hash }],
      }),
      createCase({ title: 'Textfall' }),
    ],
    fieldDefs: [{ id: 'geheim', name: 'Geheim', order: 0, multiline: true, hidden: false, private: true }],
  }
  snapshot.learning = { [snapshot.cases[0].id]: { reviews: [{ at: 1, result: 3 }] } }
  return { service, snapshot, hashes: [img.hash, vid.hash, poster.hash] }
}

describe('ZIP-Sicherung', () => {
  it('Round-trip: Stand, private Felder, Lernstand und alle Dateien bleiben erhalten', async () => {
    const { service, snapshot, hashes } = await fixture()
    const built = await buildBackup(snapshot, (h) => service.get(h))
    expect(built.missing).toEqual([])

    const back = await readBackup(built.bytes)
    const { savedAt: _a, ...restBack } = back.snapshot
    const { savedAt: _b, ...restOrig } = snapshot
    expect(restBack).toEqual(restOrig)
    expect(back.missing).toEqual([])
    expect([...back.media.keys()].sort()).toEqual([...hashes].sort())
    for (const h of hashes) {
      const orig = new Uint8Array(await (await service.get(h))!.arrayBuffer())
      expect(new Uint8Array(await back.media.get(h)!.arrayBuffer())).toEqual(orig)
    }
    expect(back.media.get(hashes[0])!.type).toBe('image/png')
    expect(back.media.get(hashes[1])!.type).toBe('video/mp4')
  })

  it('meldet fehlende Dateien beim Erstellen', async () => {
    const { snapshot } = await fixture()
    const built = await buildBackup(snapshot, async () => null)
    expect(built.missing).toHaveLength(3)
    const back = await readBackup(built.bytes)
    expect(back.missing).toHaveLength(3)
    expect(back.snapshot.cases).toHaveLength(3)
  })

  it('übernimmt keine beschädigten Dateien (Inhalt passt nicht zum Schlüssel)', async () => {
    const { snapshot } = await fixture()
    const hash = snapshot.cases[0].items[0].media!
    const bytes = zipSync({
      'paks.json': strToU8(JSON.stringify({ ...snapshot })),
      media: { [`${hash}.png`]: new Uint8Array([0, 0, 0]) },
    })
    const back = await readBackup(bytes)
    expect(back.media.size).toBe(0)
    expect(back.missing).toContain(hash)
  })

  it('lehnt Nicht-ZIP und ZIP ohne paks.json ab', async () => {
    await expect(readBackup(strToU8('kein zip'))).rejects.toBeInstanceOf(BackupError)
    await expect(readBackup(zipSync({ 'x.txt': strToU8('x') }))).rejects.toMatchObject({
      code: 'no-snapshot',
    })
  })
})
