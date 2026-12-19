import { describe, expect, it } from 'vitest'
import type { Case, FieldDef, PackageInfo } from '@/lib/types'
import { createCase } from '@/lib/case'
import { prepareExport, type ExportContext } from './prepare'

const def = (id: string, order: number, extra: Partial<FieldDef> = {}): FieldDef => ({
  id,
  name: id,
  order,
  multiline: true,
  hidden: false,
  private: false,
  ...extra,
})

const pkg = (id: string, presentationUse?: boolean): PackageInfo => ({
  id,
  name: `Paket ${id}`,
  kind: 'cases',
  version: '1.0',
  author: 'Dr. A',
  description: '',
  license: 'Eigenes Material',
  createdAt: 0,
  installedAt: 0,
  excludedSourceIds: [],
  ...(presentationUse ? { presentationUse } : {}),
})

const fromPackage = (packageId: string, title: string): Case => ({
  ...createCase({ title, fields: { pub: 'Text', geheim: 'privat im Paket-Fall' } }),
  origin: { kind: 'package', packageId, packageVersion: '1.0', sourceId: title },
})

const ctx = (extra: Partial<ExportContext> = {}): ExportContext => ({
  fieldDefs: [def('geheim', 0, { private: true, name: 'Geheim' }), def('pub', 1)],
  tagGroups: [],
  packages: [pkg('frei', true), pkg('zu')],
  personalNotes: {},
  ...extra,
})

describe('prepareExport', () => {
  const own1 = createCase({ title: 'Eins', fields: { pub: 'öffentlich', geheim: 'Patientenbezug' } })
  const own2 = createCase({ title: 'Zwei', items: [{ id: 'v', kind: 'video-ref', path: 'C:/Videos/x.mp4' }] })
  const allowed = fromPackage('frei', 'Erlaubt')
  const denied = fromPackage('zu', 'Gesperrt')

  it('behält die Reihenfolge der Quelle und nennt Ausgeschlossene mit Grund', () => {
    const out = prepareExport([denied, own1, allowed, own2], ctx())
    expect(out.cases.map((c) => c.case.title)).toEqual(['Eins', 'Erlaubt'])
    expect(out.excluded).toEqual([
      { id: denied.id, title: 'Gesperrt', reason: 'package-not-allowed' },
      { id: own2.id, title: 'Zwei', reason: 'video-ref' },
    ])
  })

  it('Paket-Fall mit Erlaubnis trägt die Quellenangabe, eigener nicht', () => {
    const out = prepareExport([own1, allowed], ctx())
    expect(out.cases[0].attribution).toBeUndefined()
    expect(out.cases[1].attribution).toEqual({ packageName: 'Paket frei', author: 'Dr. A', license: 'Eigenes Material' })
  })

  it('ohne Wahl: keine privaten Felder, keine eigene Notiz, aber Hinweis darauf', () => {
    const out = prepareExport([own1, allowed], ctx({ personalNotes: { [own1.id]: { text: 'Merke', updated: 1 } } }))
    expect(JSON.stringify(out.cases)).not.toContain('Patientenbezug')
    expect(JSON.stringify(out.cases)).not.toContain('Merke')
    expect(out.cases.every((c) => c.privateEntries.length === 0)).toBe(true)
    expect(out.privateFieldNames).toEqual(['Geheim'])
    expect(out.hasPersonalNotes).toBe(true)
    expect(out.fieldDefs.map((d) => d.id)).toEqual(['pub'])
  })

  it('mit Wahl: private Felder und eigene Notiz getrennt nachgereicht', () => {
    const out = prepareExport([own1], ctx({ personalNotes: { [own1.id]: { text: ' Merke ', updated: 1 } } }), {
      includePrivate: true,
    })
    expect(out.cases[0].case.fields).toEqual({ pub: 'öffentlich' })
    expect(out.cases[0].privateEntries).toEqual([
      { fieldId: 'geheim', name: 'Geheim', text: 'Patientenbezug' },
      { fieldId: null, name: '', text: 'Merke' },
    ])
  })

  it('kein Lernstand im Ergebnis, Herkunft neutral', () => {
    const out = prepareExport([allowed], ctx())
    expect(out.cases[0].case.origin).toEqual({ kind: 'own' })
    expect(JSON.stringify(out)).not.toMatch(/learning|reviews/)
  })
})
