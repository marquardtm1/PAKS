import { describe, expect, it } from 'vitest'
import { createSeedSnapshot } from './seed'
import { createCase } from './case'
import {
  FIELD_ROWS_MAX,
  FIELD_ROWS_MIN,
  addField,
  moveField,
  renameField,
  setFieldHidden,
  setFieldPrivate,
  setFieldRows,
} from './fieldOps'
import { DESCRIPTION_FIELD_ID, NOTES_FIELD_ID, orderedFields } from './fields'

const ids = (s: ReturnType<typeof createSeedSnapshot>) => orderedFields(s.fieldDefs).map((d) => d.id)

describe('Feld-Operationen', () => {
  it('legt ein neues Feld am Ende an (sichtbar, nicht privat)', () => {
    const s = addField(createSeedSnapshot(), ' Differenzialdiagnose ')
    const added = orderedFields(s.fieldDefs).at(-1)!
    expect(added).toMatchObject({ name: 'Differenzialdiagnose', hidden: false, private: false, order: 2 })
    expect(ids(s).slice(0, 2)).toEqual([DESCRIPTION_FIELD_ID, NOTES_FIELD_ID])
  })

  it('verschiebt und hält die Reihenfolge lückenlos', () => {
    const s = moveField(createSeedSnapshot(), NOTES_FIELD_ID, -1)
    expect(ids(s)).toEqual([NOTES_FIELD_ID, DESCRIPTION_FIELD_ID])
    expect(orderedFields(s.fieldDefs).map((d) => d.order)).toEqual([0, 1])
    // Über den Rand hinaus: unverändert.
    expect(moveField(s, NOTES_FIELD_ID, -1)).toBe(s)
  })

  it('ignoriert leere Namen und begrenzt die Höhe', () => {
    const base = createSeedSnapshot()
    expect(renameField(base, NOTES_FIELD_ID, '  ')).toBe(base)
    const tall = setFieldRows(base, NOTES_FIELD_ID, 999)
    expect(tall.fieldDefs.find((d) => d.id === NOTES_FIELD_ID)!.rows).toBe(FIELD_ROWS_MAX)
    const flat = setFieldRows(base, NOTES_FIELD_ID, 0)
    expect(flat.fieldDefs.find((d) => d.id === NOTES_FIELD_ID)!.rows).toBe(FIELD_ROWS_MIN)
  })

  it('ausblenden und privat setzen lassen die Inhalte der Fälle unberührt', () => {
    const base = createSeedSnapshot()
    const c = createCase({ title: 'T', fields: { [NOTES_FIELD_ID]: 'bleibt' } })
    const withCase = { ...base, cases: [c] }
    const s = setFieldPrivate(setFieldHidden(withCase, NOTES_FIELD_ID, true), NOTES_FIELD_ID, true)
    expect(s.fieldDefs.find((d) => d.id === NOTES_FIELD_ID)).toMatchObject({ hidden: true, private: true })
    expect(s.cases).toBe(withCase.cases)
  })

  it('unbekannte Feld-ID ändert nichts', () => {
    const base = createSeedSnapshot()
    expect(setFieldHidden(base, 'gibt-es-nicht', true)).toBe(base)
  })
})

describe('Platzhalter', () => {
  it('Standardfelder fallen auf den Sprachdatei-Text zurück, eigener Wert gewinnt', async () => {
    const { effectivePlaceholder } = await import('./fields')
    const { setFieldPlaceholder } = await import('./fieldOps')
    const tr = (k: string) => `<${k}>`
    const base = createSeedSnapshot()
    const notes = { ...base.fieldDefs.find((d) => d.id === NOTES_FIELD_ID)!, placeholder: undefined }
    expect(effectivePlaceholder(notes, tr)).toBe('<seed.field.notes.placeholder>')
    expect(effectivePlaceholder({ ...notes, placeholder: '' }, tr)).toBe('')
    expect(effectivePlaceholder({ ...notes, id: 'field-x' }, tr)).toBe('')
    const s = setFieldPlaceholder(base, NOTES_FIELD_ID, '  Eigener Text ')
    expect(s.fieldDefs.find((d) => d.id === NOTES_FIELD_ID)!.placeholder).toBe('Eigener Text')
  })

  it('neue Nutzer bekommen die Beispieltexte ausdrücklich gesetzt', () => {
    const defs = createSeedSnapshot().fieldDefs
    expect(defs.every((d) => typeof d.placeholder === 'string' && d.placeholder.length > 0)).toBe(true)
  })
})
