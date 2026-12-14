import { describe, expect, it } from 'vitest'
import type { FieldDef } from './types'
import { createCase } from './case'
import { createEmptySnapshot } from './persistence/format'
import { setPersonalNote } from './personalNotes'
import { filterCases, viewCounts } from './filter'
import { NOTES_FIELD_ID, PERSONAL_NOTE_ID, withPersonalNote } from './fields'

const DEFS: FieldDef[] = [
  { id: NOTES_FIELD_ID, name: 'Notizen', order: 0, multiline: true, hidden: false, private: false },
]
const pkgCase = (title: string, packageId: string) => ({
  ...createCase({ title }),
  origin: { kind: 'package' as const, packageId, packageVersion: '1.0', sourceId: title },
})

describe('Eigene Notizen', () => {
  it('setzen, ändern, leer entfernt; unverändert → derselbe Stand', () => {
    const s0 = createEmptySnapshot()
    const s1 = setPersonalNote(s0, 'a', '  Merke  ', 5)
    expect(s1.personalNotes.a).toEqual({ text: 'Merke', updated: 5 })
    expect(setPersonalNote(s1, 'a', 'Merke', 9)).toBe(s1)
    expect(setPersonalNote(s1, 'a', '   ', 9).personalNotes.a).toBeUndefined()
  })

  it('Suche und Filter „Mit Notizen" berücksichtigen die eigene Notiz', () => {
    const a = pkgCase('Fall A', 'p')
    const b = createCase({ title: 'Fall B' })
    const notes = { [a.id]: { text: 'Kalkspritzer', updated: 1 } }
    expect(filterCases([a, b], 'kalk', { kind: 'all' }, false, DEFS, notes)).toEqual([a])
    expect(filterCases([a, b], '', { kind: 'notes' }, false, DEFS, notes)).toEqual([a])
    expect(viewCounts([a, b], DEFS, notes).withNotes).toBe(1)
  })

  it('Anzeige-Eintrag nur bei Text', () => {
    expect(withPersonalNote([], '  ', 'Eigene Notiz')).toEqual([])
    const out = withPersonalNote([], 'x', 'Eigene Notiz')
    expect(out.map((e) => [e.def.id, e.text])).toEqual([[PERSONAL_NOTE_ID, 'x']])
  })
})

describe('Herkunfts-Filter', () => {
  it('eigene Fälle bzw. je Paket, mit Zählern', () => {
    const own = createCase({ title: 'eigen' })
    const p1 = pkgCase('p1', 'P')
    const q1 = pkgCase('q1', 'Q')
    const all = [own, p1, q1]
    expect(filterCases(all, '', { kind: 'origin', packageId: null }, false, DEFS)).toEqual([own])
    expect(filterCases(all, '', { kind: 'origin', packageId: 'P' }, false, DEFS)).toEqual([p1])
    const counts = viewCounts(all, DEFS)
    expect(counts.own).toBe(1)
    expect(counts.byPackage.get('Q')).toBe(1)
  })
})
