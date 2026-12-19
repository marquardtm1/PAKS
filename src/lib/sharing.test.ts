import { describe, expect, it } from 'vitest'
import type { FieldDef } from './types'
import { createCase } from './case'
import { stripForSharing } from './sharing'

const def = (id: string, extra: Partial<FieldDef> = {}): FieldDef => ({
  id,
  name: id,
  order: 0,
  multiline: true,
  hidden: false,
  private: false,
  ...extra,
})

describe('stripForSharing', () => {
  const fieldDefs = [def('public'), def('secret', { private: true }), def('hidden', { hidden: true })]
  const c = createCase({
    title: 'T',
    fields: { public: 'darf raus', secret: 'Patientenbezug', hidden: 'ausgeblendet', orphan: 'unbekannt' },
  })

  it('entfernt private Felder samt Werten und verwaiste Werte', () => {
    const out = stripForSharing({ cases: [c], fieldDefs })
    expect(out.fieldDefs.map((d) => d.id)).toEqual(['public', 'hidden'])
    expect(out.cases[0].fields).toEqual({ public: 'darf raus', hidden: 'ausgeblendet' })
    expect(JSON.stringify(out)).not.toContain('Patientenbezug')
  })

  it('verändert die Eingabe nicht', () => {
    const before = JSON.stringify({ c, fieldDefs })
    stripForSharing({ cases: [c], fieldDefs })
    expect(JSON.stringify({ c, fieldDefs })).toBe(before)
  })

  it('übernimmt alles andere am Fall unverändert', () => {
    const out = stripForSharing({ cases: [c], fieldDefs })
    const { fields: _f, ...rest } = out.cases[0]
    const { fields: _g, ...orig } = c
    expect(rest).toEqual(orig)
  })
})

describe('stripForSharing — Pakete', () => {
  const groups = [
    { id: 'g1', name: 'Region', colorHex: '#2ea043', required: false, values: ['Gehirn'], order: 0 },
    { id: 'g2', name: 'Privat', colorHex: '#000000', required: false, values: ['x'], order: 1 },
  ]
  const own = {
    ...createCase({
      title: 'Eigen',
      groupValues: { g1: ['Gehirn'], g2: ['x'], weg: [] },
      freeTags: ['merken'],
      items: [
        {
          id: 'i',
          kind: 'image' as const,
          media: 'a'.repeat(64),
          mime: 'image/png',
          annotations: [
            { id: 'a1', type: 'circle' as const, color: 'red' as const, x: 0.1, y: 0.1, w: 0.2, h: 0.2, label: 'Befund', solution: true },
            { id: 't1', type: 'text' as const, color: 'white' as const, x: 0.5, y: 0.6, size: 0.022, label: 'Ödem' },
          ],
        },
        { id: 'r', kind: 'video-ref' as const, path: 'C:\\Users\\ich\\Videos\\fall.mp4' },
      ],
    }),
    fileModified: 123,
  }
  const pkg = createCase({
    title: 'Fremd',
    origin: { kind: 'package', packageId: 'p', packageVersion: '1.0', sourceId: 's' },
  })
  const refOnly = createCase({ title: 'Nur Pfad', items: [{ id: 'v', kind: 'video-ref', path: 'D:\\x.mp4' }] })

  it('nur eigene Fälle; Pfadverweise entfernt; Herkunft neutral; Datei-Datum weg', () => {
    const out = stripForSharing({ cases: [own, pkg, refOnly], fieldDefs: [], tagGroups: groups })
    expect(out.cases.map((c) => c.title)).toEqual(['Eigen'])
    expect(out.excluded.map((e) => [e.title, e.reason])).toEqual([
      ['Fremd', 'package'],
      ['Nur Pfad', 'video-ref'],
    ])
    expect(out.cases[0].items.map((i) => i.kind)).toEqual(['image'])
    expect(out.cases[0].origin).toEqual({ kind: 'own' })
    expect('fileModified' in out.cases[0]).toBe(false)
    expect(JSON.stringify(out)).not.toContain('Users')
  })

  it('Markierungen gehen vollständig mit, inkl. Lösung, Beschriftung und Text', () => {
    const out = stripForSharing({ cases: [own], fieldDefs: [], tagGroups: groups })
    expect(out.cases[0].items[0].annotations).toEqual(own.items[0].annotations)
  })

  it('nur gewählte Kategorien und Zuordnungen; freie Stichwörter abschaltbar', () => {
    const out = stripForSharing(
      { cases: [own], fieldDefs: [], tagGroups: groups },
      { tagGroupIds: ['g1'], freeTags: false },
    )
    expect(out.tagGroups.map((g) => g.id)).toEqual(['g1'])
    expect(out.cases[0].groupValues).toEqual({ g1: ['Gehirn'] })
    expect(out.cases[0].freeTags).toEqual([])
  })

  it('Paket-Fälle nur mit ausdrücklicher Erlaubnis, private Felder auch dann weg', () => {
    const fieldDefs = [def('public'), def('secret', { private: true })]
    const pkg = {
      ...createCase({ title: 'T', fields: { public: 'ja', secret: 'Patientenbezug' } }),
      id: 'p1',
      origin: { kind: 'package' as const, packageId: 'pk', packageVersion: '1.0', sourceId: 's' },
    }
    expect(stripForSharing({ cases: [pkg], fieldDefs }).excluded).toEqual([{ id: 'p1', title: 'T', reason: 'package' }])
    const out = stripForSharing({ cases: [pkg], fieldDefs }, { allowPackageCase: (x) => x.id === 'p1' })
    expect(out.excluded).toEqual([])
    expect(out.cases[0].origin).toEqual({ kind: 'own' })
    expect(JSON.stringify(out)).not.toContain('Patientenbezug')
  })

  it('nennt die zurückgehaltenen privaten Felder', () => {
    const out = stripForSharing({ cases: [], fieldDefs: [def('a'), def('b', { private: true, name: 'Geheim' })] })
    expect(out.privateFieldNames).toEqual(['Geheim'])
  })
})
