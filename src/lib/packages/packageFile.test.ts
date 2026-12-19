import { IDBFactory } from 'fake-indexeddb'
import { strToU8, zipSync } from 'fflate'
import { beforeEach, describe, expect, it } from 'vitest'
import type { FieldDef, PackageMeta } from '@/lib/types'
import { createCase } from '@/lib/case'
import { IndexedDBMediaStore } from '@/lib/persistence/indexeddb'
import { MediaService } from '@/lib/persistence/mediaService'
import { BackupError, buildBackup, readBackup } from '@/lib/persistence/backup'
import { createEmptySnapshot } from '@/lib/persistence/format'
import {
  PACKAGE_FILE,
  PACKAGE_FORMAT_VERSION,
  PACKAGE_MAGIC,
  PackageError,
  createPackage,
  packageFilename,
  parsePackage,
  readPackage,
  validateMeta,
  writePackage,
} from './packageFile'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

const meta: PackageMeta = {
  id: 'paket-1',
  name: 'Normalbefunde Schädel',
  kind: 'cases',
  version: '1.2',
  author: 'Autor',
  description: 'Beschreibung',
  license: 'Eigenes Material, alle Rechte vorbehalten',
  createdAt: 1,
}
const defs: FieldDef[] = [
  { id: 'field-description', name: 'Beschreibung', order: 0, multiline: true, hidden: false, private: false },
  { id: 'geheim', name: 'Geheim', order: 1, multiline: true, hidden: false, private: true },
]

async function source() {
  const service = new MediaService(new IndexedDBMediaStore())
  const img = await service.put(new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' }))
  const cases = [
    createCase({
      title: 'Bild',
      fields: { 'field-description': 'öffentlich', geheim: 'Patientenbezug' },
      items: [
        {
          id: 'i',
          kind: 'image',
          media: img.hash,
          mime: 'image/png',
          annotations: [{ id: 'a', type: 'arrow', color: 'red', x1: 0, y1: 0, x2: 1, y2: 1, solution: true }],
        },
      ],
    }),
    createCase({ title: 'Textfall' }),
  ]
  return { service, cases, hash: img.hash }
}

describe('Paket erstellen', () => {
  it('läuft über stripForSharing (keine privaten Felder)', async () => {
    const { cases } = await source()
    const { file } = createPackage(meta, { cases, fieldDefs: defs })
    expect(file.magic).toBe(PACKAGE_MAGIC)
    // Ohne Stapel Format 1 (ältere PAKS-Versionen können es installieren).
    expect(file.formatVersion).toBe(1)
    expect(file.fieldDefs.map((d) => d.id)).toEqual(['field-description'])
    expect(JSON.stringify(file)).not.toContain('Patientenbezug')
    expect(file.cases).toHaveLength(2)
  })

  it('mit Stapel Format 2', async () => {
    const { cases, hash } = await source()
    const withStack = [
      { ...cases[0], items: [{ id: 's', kind: 'stack' as const, slices: [{ id: 'a', media: hash, mime: 'image/png' }] }] },
    ]
    const { file } = createPackage(meta, { cases: withStack, fieldDefs: defs })
    expect(file.formatVersion).toBe(2)
    expect(PACKAGE_FORMAT_VERSION).toBe(2)
  })

  it('Vorlage enthält keine Fälle', async () => {
    const { cases } = await source()
    const { file } = createPackage({ ...meta, kind: 'template' }, { cases, fieldDefs: defs })
    expect(file.cases).toEqual([])
    expect(file.fieldDefs).toHaveLength(1)
  })

  it('verlangt Name, gültige Version und Lizenz', () => {
    expect(validateMeta({ ...meta, name: ' ', version: '1', license: '' })).toEqual([
      'name',
      'version',
      'license',
    ])
    expect(() => createPackage({ ...meta, version: '1.0.0' }, { cases: [], fieldDefs: [] })).toThrow(
      PackageError,
    )
  })

  it('sprechender Dateiname', () => {
    expect(packageFilename(meta)).toBe('paket-normalbefunde-schaedel-1.2.zip')
    expect(packageFilename({ name: '***', version: '1.0' })).toBe('paket-paket-1.0.zip')
  })
})

describe('Paket schreiben und lesen', () => {
  it('Round-trip mit Bildern, Lösungsmarkierung bleibt erhalten', async () => {
    const { service, cases, hash } = await source()
    const { file } = createPackage(meta, { cases, fieldDefs: defs })
    const { bytes, missing } = await writePackage(file, (h) => service.get(h))
    expect(missing).toEqual([])
    const read = await readPackage(bytes)
    expect(read.file).toEqual(file)
    expect(read.missing).toEqual([])
    expect(read.media.has(hash)).toBe(true)
    expect(read.file.cases[0].items[0].annotations?.[0]).toMatchObject({ solution: true })
  })

  it('meldet fehlende Bilder', async () => {
    const { cases } = await source()
    const { file } = createPackage(meta, { cases, fieldDefs: defs })
    const { bytes, missing } = await writePackage(file, async () => null)
    expect(missing).toHaveLength(1)
    expect((await readPackage(bytes)).missing).toHaveLength(1)
  })

  it('verwechselt Sicherung und Paket nicht', async () => {
    const backup = await buildBackup(createEmptySnapshot(), async () => null)
    await expect(readPackage(backup.bytes)).rejects.toMatchObject({ code: 'is-backup' })
    const { file } = createPackage(meta, { cases: [], fieldDefs: [] })
    const pkg = await writePackage(file, async () => null)
    await expect(readBackup(pkg.bytes)).rejects.toBeInstanceOf(BackupError)
    await expect(readBackup(pkg.bytes)).rejects.toMatchObject({ code: 'is-package' })
  })

  it('weist kaputte und fremde Dateien ab', async () => {
    await expect(readPackage(new Uint8Array([1, 2, 3]))).rejects.toMatchObject({ code: 'not-zip' })
    const other = zipSync({ 'hallo.txt': strToU8('x') })
    await expect(readPackage(other)).rejects.toMatchObject({ code: 'no-package' })
    const broken = zipSync({ [PACKAGE_FILE]: strToU8('{kaputt') })
    await expect(readPackage(broken)).rejects.toMatchObject({ code: 'invalid' })
  })
})

describe('paket.json prüfen', () => {
  const valid = () => ({
    magic: PACKAGE_MAGIC,
    formatVersion: 1,
    meta,
    fieldDefs: [],
    tagGroups: [],
    cases: [{ id: 'c1', title: 'A', created: 1, updated: 1, origin: { kind: 'package' } }],
  })

  it('neuere Formatversion wird abgewiesen', () => {
    expect(() => parsePackage({ ...valid(), formatVersion: 3 })).toThrow(/neuer/)
    expect(() => parsePackage({ ...valid(), formatVersion: 2 })).not.toThrow()
  })

  it('ungültige Angaben und doppelte IDs werden abgewiesen', () => {
    expect(() => parsePackage({ ...valid(), meta: { ...meta, id: '' } })).toThrow(PackageError)
    expect(() => parsePackage({ ...valid(), meta: { ...meta, version: 'x' } })).toThrow(PackageError)
    const dup = valid()
    dup.cases.push({ ...dup.cases[0] })
    expect(() => parsePackage(dup)).toThrow(/eindeutig/)
  })

  it('„Nutzung in Vorträgen erlaubt“: nur true zählt, fehlt sonst', () => {
    expect(parsePackage({ ...valid(), meta: { ...meta, presentationUse: true } }).meta.presentationUse).toBe(true)
    expect(parsePackage({ ...valid(), meta: { ...meta, presentationUse: 'ja' } }).meta).not.toHaveProperty('presentationUse')
    expect(parsePackage(valid()).meta).not.toHaveProperty('presentationUse')
  })

  it('Fälle werden vereinheitlicht; Herkunft im Paket ist immer neutral', () => {
    const file = parsePackage(valid())
    expect(file.cases[0]).toMatchObject({ fields: {}, items: [], freeTags: [], origin: { kind: 'own' } })
  })
})
