import { describe, expect, it } from 'vitest'
import {
  CURRENT_SCHEMA_VERSION,
  SNAPSHOT_MAGIC,
  SnapshotFormatError,
  createEmptySnapshot,
  deserialize,
  fromParsed,
  normalizeSettings,
  serialize,
} from './format'
import { createSeedSnapshot } from '@/lib/seed'
import { DESCRIPTION_FIELD_ID, NOTES_FIELD_ID } from '@/lib/fields'

describe('Snapshot-Format 2', () => {
  it('übersteht serialize → deserialize unverändert (bis auf savedAt)', () => {
    const snap = createSeedSnapshot()
    snap.learning = { 'demo-welcome': { reviews: [{ at: 1, result: 3, box: 2 }], box: 2, lastAt: 1 } }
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

  it('liest Format 2 (additiv) und hebt es auf Format 3', () => {
    const v2 = JSON.parse(serialize(createEmptySnapshot()))
    v2.schemaVersion = 2
    expect(fromParsed(v2).schemaVersion).toBe(3)
    expect(CURRENT_SCHEMA_VERSION).toBe(3)
  })

  it('verwirft Stapel ohne gültige Schichten, behält gültige', () => {
    const raw = JSON.parse(serialize(createEmptySnapshot()))
    const h = 'a'.repeat(64)
    raw.cases = [
      {
        id: 'c',
        title: 'S',
        created: 1,
        updated: 1,
        items: [
          { id: 'ok', kind: 'stack', slices: [{ id: 'x', media: h, mime: 'image/png' }] },
          { id: 'leer', kind: 'stack', slices: [] },
          { id: 'kaputt', kind: 'stack' },
          { id: 'bild', kind: 'image', media: h, mime: 'image/png' },
        ],
      },
    ]
    expect(fromParsed(raw).cases[0].items.map((i) => i.id)).toEqual(['ok', 'bild'])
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


describe('Karteikasten beim Laden', () => {
  const raw = (extra: Record<string, unknown>) => ({
    ...JSON.parse(serialize(createEmptySnapshot())),
    ...extra,
  })

  it('überträgt den SM-2-Stand in Fächer, der Termin bleibt', () => {
    const due = new Date(2026, 11, 20).getTime()
    const s = fromParsed(
      raw({ learning: { a: { reviews: [{ at: 1, result: 3 }], due, intervalDays: 10, ease: 2.5 } } }),
    )
    expect(s.learning.a.box).toBe(4)
    expect(s.learning.a.reviews).toHaveLength(1)
    expect(new Date(s.learning.a.lastAt!).getDate()).toBe(12) // 20. − 8 Tage (Fach 4)
  })

  it('prüft die Einstellungen des Karteikastens', () => {
    const s = normalizeSettings({
      practiceBoxDays: [1, 1, 2],
      practiceOnFail: 'egal',
      practiceOrder: 'box',
      practiceSessionSize: 0,
      practiceNewPerDay: 7,
    })
    expect(s.practiceBoxDays).toEqual([1, 2, 4, 8, 16])
    expect(s.practiceOnFail).toBe('first')
    expect(s.practiceOrder).toBe('box')
    expect(s.practiceSessionSize).toBe(20)
    expect(s.practiceNewPerSession).toBe(7)
    expect(normalizeSettings({ practiceBoxDays: [2, 5, 9], practiceOnFail: 'back' })).toMatchObject({
      practiceBoxDays: [2, 5, 9],
      practiceOnFail: 'back',
    })
  })

  it('Wiederholung nicht gewusster Karten: Vorgabe einmal, ungültig → Vorgabe', () => {
    expect(normalizeSettings({})).toMatchObject({ practiceRepeat: 'once', practiceRepeatTimes: 3 })
    expect(normalizeSettings({ practiceRepeat: 'times', practiceRepeatTimes: 5 })).toMatchObject({
      practiceRepeat: 'times',
      practiceRepeatTimes: 5,
    })
    expect(normalizeSettings({ practiceRepeat: 'oft', practiceRepeatTimes: 1 })).toMatchObject({
      practiceRepeat: 'once',
      practiceRepeatTimes: 3,
    })
  })

  it('„Stapel durchblättern“ ist an, auch wenn der alte Schalter aus gespeichert war', () => {
    const s = normalizeSettings({ stackWheel: false })
    expect(s.stackScroll).toBe(true)
    expect('stackWheel' in s).toBe(false)
    expect(normalizeSettings({ stackScroll: false }).stackScroll).toBe(false)
  })
})
