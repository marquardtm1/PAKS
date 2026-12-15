import { describe, expect, it } from 'vitest'
import {
  CURRENT_SCHEMA_VERSION,
  SNAPSHOT_MAGIC,
  SnapshotFormatError,
  createEmptySnapshot,
  deserialize,
  fromParsed,
  serialize,
} from './format'
import { createSeedSnapshot } from '@/lib/seed'
import { DESCRIPTION_FIELD_ID, NOTES_FIELD_ID } from '@/lib/fields'

describe('Snapshot-Format 2', () => {
  it('übersteht serialize → deserialize unverändert (bis auf savedAt)', () => {
    const snap = createSeedSnapshot()
    snap.learning = { 'demo-welcome': { reviews: [{ at: 1, result: 3 }], due: 2 } }
    snap.packages = [
      {
        id: 'p',
        name: 'Paket',
        kind: 'cases',
        version: '1.0',
        author: 'A',
        description: 'B',
        license: 'Eigenes Material, alle Rechte vorbehalten',
        createdAt: 4,
        installedAt: 5,
        excludedSourceIds: ['x'],
      },
    ]
    snap.authoredPackages = [{ ...snap.packages[0], id: 'q' }]
    snap.personalNotes = { 'demo-welcome': { text: 'Merke', updated: 7 } }
    const back = deserialize(serialize(snap))
    expect({ ...back, savedAt: '' }).toEqual({ ...snap, savedAt: '' })
    expect(back.schemaVersion).toBe(CURRENT_SCHEMA_VERSION)
  })

  it('weist Format 1 ab (keine Migration)', () => {
    const v1 = { magic: SNAPSHOT_MAGIC, schemaVersion: 1, cases: [], tagGroups: [] }
    expect(() => fromParsed(v1)).toThrow(SnapshotFormatError)
    expect(() => fromParsed(v1)).toThrow(/älteren PAKS-Version/)
  })

  it('weist neuere Formate ab', () => {
    expect(() =>
      fromParsed({ magic: SNAPSHOT_MAGIC, schemaVersion: CURRENT_SCHEMA_VERSION + 1 }),
    ).toThrow(/neueren PAKS-Version/)
  })

  it('weist fremde Daten und kaputtes JSON ab', () => {
    expect(() => fromParsed({ hello: 'world' })).toThrow(SnapshotFormatError)
    expect(() => deserialize('{kaputt')).toThrow(SnapshotFormatError)
  })

  it('ergänzt fehlende Teile mit Defaults', () => {
    const snap = fromParsed({
      magic: SNAPSHOT_MAGIC,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      cases: [{ id: 'a', title: 'A', created: 1, updated: 1 }],
      settings: { theme: 'dark' },
    })
    expect(snap.fieldDefs).toEqual([])
    expect(snap.learning).toEqual({})
    expect(snap.packages).toEqual([])
    expect(snap.authoredPackages).toEqual([])
    expect(snap.personalNotes).toEqual({})
    expect(snap.settings.theme).toBe('dark')
    expect(snap.settings.locale).toBe(createEmptySnapshot().settings.locale)
    expect(snap.cases[0]).toMatchObject({
      fields: {},
      items: [],
      origin: { kind: 'own' },
      groupValues: {},
      freeTags: [],
    })
  })

  it('übernimmt Beschreibung/Notizen früher Entwicklungsstände in die Standardfelder', () => {
    const snap = fromParsed({
      magic: SNAPSHOT_MAGIC,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      cases: [
        { id: 'a', title: 'A', description: 'Beschr.', notes: 'Notiz' },
        { id: 'b', title: 'B', notes: 'alt', fields: { [NOTES_FIELD_ID]: 'neu' } },
      ],
    })
    expect(snap.cases[0].fields).toEqual({ [DESCRIPTION_FIELD_ID]: 'Beschr.', [NOTES_FIELD_ID]: 'Notiz' })
    expect('notes' in snap.cases[0]).toBe(false)
    expect('description' in snap.cases[0]).toBe(false)
    // Vorhandene Feldwerte gewinnen.
    expect(snap.cases[1].fields).toEqual({ [NOTES_FIELD_ID]: 'neu' })
  })

  it('ergänzt Angaben älterer Paket-Einträge', () => {
    const snap = fromParsed({
      magic: SNAPSHOT_MAGIC,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      packages: [{ id: 'p', name: 'Alt', version: '1.0', installedAt: 9 }],
    })
    expect(snap.packages[0]).toEqual({
      id: 'p',
      name: 'Alt',
      kind: 'cases',
      version: '1.0',
      author: '',
      description: '',
      license: '',
      createdAt: 9,
      installedAt: 9,
      excludedSourceIds: [],
    })
  })
})
