import { describe, expect, it } from 'vitest'
import type { FieldDef } from './types'
import { createCase } from './case'
import {
  DESCRIPTION_FIELD_ID,
  NOTES_FIELD_ID,
  cleanFieldValues,
  filledVisibleFields,
  leadText,
  searchableFieldTexts,
  visibleFields,
  visibleNotes,
} from './fields'
import { filterCases, viewCounts } from './filter'

const def = (id: string, order: number, extra: Partial<FieldDef> = {}): FieldDef => ({
  id,
  name: id,
  order,
  multiline: true,
  hidden: false,
  private: false,
  ...extra,
})

const DEFS = [def(NOTES_FIELD_ID, 1), def(DESCRIPTION_FIELD_ID, 0), def('field-secret', 2, { hidden: true })]

describe('Feld-Hilfen', () => {
  it('liefert sichtbare Felder in Reihenfolge, ausgeblendete nicht', () => {
    expect(visibleFields(DEFS).map((d) => d.id)).toEqual([DESCRIPTION_FIELD_ID, NOTES_FIELD_ID])
  })

  it('zeigt nur ausgefüllte, sichtbare Felder', () => {
    const c = createCase({
      title: 'T',
      fields: { [NOTES_FIELD_ID]: '  Notiz  ', [DESCRIPTION_FIELD_ID]: ' ', 'field-secret': 'geheim' },
    })
    expect(filledVisibleFields(c, DEFS).map((e) => [e.def.id, e.text])).toEqual([
      [NOTES_FIELD_ID, 'Notiz'],
    ])
  })

  it('Leittext: Notizen zuerst, sonst erstes ausgefülltes sichtbares Feld', () => {
    const both = createCase({ title: 'T', fields: { [NOTES_FIELD_ID]: 'N', [DESCRIPTION_FIELD_ID]: 'B' } })
    expect(leadText(both, DEFS)).toBe('N')
    const onlyDesc = createCase({ title: 'T', fields: { [DESCRIPTION_FIELD_ID]: 'B' } })
    expect(leadText(onlyDesc, DEFS)).toBe('B')
    const onlyHidden = createCase({ title: 'T', fields: { 'field-secret': 'x' } })
    expect(leadText(onlyHidden, DEFS)).toBe('')
  })

  it('Notizen zählen nicht, wenn das Notizfeld ausgeblendet ist', () => {
    const c = createCase({ title: 'T', fields: { [NOTES_FIELD_ID]: 'N' } })
    expect(visibleNotes(c, DEFS)).toBe('N')
    const hiddenNotes = DEFS.map((d) => (d.id === NOTES_FIELD_ID ? { ...d, hidden: true } : d))
    expect(visibleNotes(c, hiddenNotes)).toBe('')
  })

  it('durchsucht nur sichtbare Felder', () => {
    const c = createCase({ title: 'T', fields: { 'field-secret': 'geheim', [NOTES_FIELD_ID]: 'offen' } })
    expect(searchableFieldTexts(c, DEFS)).toEqual(['', 'offen'])
  })

  it('bereinigt Werte: trimmt, lässt leere weg, behält ausgeblendete', () => {
    expect(cleanFieldValues({ a: ' x ', b: '   ', 'field-secret': 'y' })).toEqual({
      a: 'x',
      'field-secret': 'y',
    })
  })
})

describe('Suche und Filter über Felder', () => {
  const withNotes = createCase({ title: 'Eins', fields: { [NOTES_FIELD_ID]: 'Merkhilfe Kalk' } })
  const withSecret = createCase({ title: 'Zwei', fields: { 'field-secret': 'Kalk' } })
  const cases = [withNotes, withSecret]

  it('findet Text in sichtbaren Feldern, nicht in ausgeblendeten', () => {
    const hits = filterCases(cases, 'kalk', { kind: 'all' }, false, DEFS)
    expect(hits.map((c) => c.title)).toEqual(['Eins'])
  })

  it('„Mit Notizen" und Zähler folgen dem Notizfeld', () => {
    expect(filterCases(cases, '', { kind: 'notes' }, false, DEFS).map((c) => c.title)).toEqual(['Eins'])
    expect(viewCounts(cases, DEFS).withNotes).toBe(1)
    expect(viewCounts(cases, DEFS).noteOnly).toBe(2)
  })
})
