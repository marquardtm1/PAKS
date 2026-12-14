import { describe, expect, it } from 'vitest'
import type { FieldDef } from '@/lib/types'
import { createCase } from '@/lib/case'
import { DEFAULT_SETTINGS } from '@/lib/persistence/format'
import { createSeedSnapshot } from '@/lib/seed'
import { setFieldPracticeRole } from '@/lib/fieldOps'
import { addDays, dayStart, resolveNow, sameDay } from './clock'
import { fieldsWithRole, practiceRoleOf, titleRoleOf } from './roles'

const def = (id: string, order: number, extra: Partial<FieldDef> = {}): FieldDef => ({
  id,
  name: id,
  order,
  multiline: true,
  hidden: false,
  private: false,
  ...extra,
})

describe('Rollen im Übungsmodus', () => {
  it('Felder ohne Rolle gehören zur Auflösung — auch die Standardfelder', () => {
    for (const d of createSeedSnapshot().fieldDefs) expect(practiceRoleOf(d)).toBe('answer')
  })

  it('Rolle ist einstellbar und unabhängig von „ausgeblendet"', () => {
    const s = createSeedSnapshot()
    const id = s.fieldDefs[0].id
    const next = setFieldPracticeRole(s, id, 'question')
    const changed = next.fieldDefs.find((d) => d.id === id)!
    expect(practiceRoleOf(changed)).toBe('question')
    expect(changed.hidden).toBe(false)
  })

  it('fieldsWithRole: nur gefüllte Felder der Rolle, in Feld-Reihenfolge, ausgeblendete eingeschlossen', () => {
    const defs = [
      def('b', 1, { practiceRole: 'question', hidden: true }),
      def('a', 0, { practiceRole: 'question' }),
      def('c', 2),
      def('d', 3, { practiceRole: 'none' }),
      def('e', 4, { practiceRole: 'question' }),
    ]
    const c = createCase({ title: 'T', fields: { a: 'A', b: ' B ', c: 'C', d: 'D', e: '   ' } })
    expect(fieldsWithRole(c, defs, 'question').map((f) => [f.def.id, f.text])).toEqual([
      ['a', 'A'],
      ['b', 'B'],
    ])
    expect(fieldsWithRole(c, defs, 'answer').map((f) => f.def.id)).toEqual(['c'])
    expect(fieldsWithRole(c, defs, 'none').map((f) => f.def.id)).toEqual(['d'])
  })

  it('Titel: Bild-/Videofälle Auflösung, Textfälle Frage (Vorgabe), einstellbar', () => {
    const text = createCase({ title: 'Fazekas' })
    const image = createCase({
      title: 'Infarkt',
      items: [{ id: 'i', kind: 'image', media: 'a'.repeat(64), mime: 'image/png', annotations: [] }],
    })
    expect(titleRoleOf(text, DEFAULT_SETTINGS)).toBe('question')
    expect(titleRoleOf(image, DEFAULT_SETTINGS)).toBe('answer')
    expect(titleRoleOf(image, { ...DEFAULT_SETTINGS, practiceTitleRoleMedia: 'none' })).toBe('none')
  })
})

describe('Datum', () => {
  const real = new Date(2026, 11, 14, 15, 45).getTime()

  it('Tagesbeginn, Tage addieren, gleicher Tag', () => {
    expect(new Date(dayStart(real)).getHours()).toBe(0)
    expect(new Date(addDays(real, 1)).getDate()).toBe(15)
    expect(new Date(addDays(real, 18)).getMonth()).toBe(0) // über den Jahreswechsel
    expect(sameDay(dayStart(real), real)).toBe(true)
  })

  it('Prüfschalter ?heute= wirkt nur in der Entwicklungsversion und behält die Uhrzeit', () => {
    const shifted = new Date(resolveNow('?heute=2027-01-03', true, real))
    expect([shifted.getFullYear(), shifted.getMonth(), shifted.getDate()]).toEqual([2027, 0, 3])
    expect([shifted.getHours(), shifted.getMinutes()]).toEqual([15, 45])
    expect(resolveNow('?heute=2027-01-03', false, real)).toBe(real)
    expect(resolveNow('?heute=morgen', true, real)).toBe(real)
    expect(resolveNow('', true, real)).toBe(real)
  })
})
