import { describe, expect, it } from 'vitest'
import { WELCOME_NOTE_ID, createSeedSnapshot, hasOwnData } from './seed'
import { DESCRIPTION_FIELD_ID, NOTES_FIELD_ID } from './fields'

describe('Erststart-Seed', () => {
  it('enthält die Standardfelder Beschreibung und Notizen', () => {
    const { fieldDefs } = createSeedSnapshot('de')
    expect(fieldDefs.map((f) => [f.id, f.name, f.hidden, f.private])).toEqual([
      [DESCRIPTION_FIELD_ID, 'Beschreibung', false, false],
      [NOTES_FIELD_ID, 'Notizen', false, false],
    ])
  })

  it('kennt kein Feld für Patientennummern', () => {
    const names = createSeedSnapshot('de').fieldDefs.map((f) => f.name.toLowerCase())
    expect(names.some((n) => n.includes('patient'))).toBe(false)
  })

  it('liefert Kategorien und Werte aus der Sprachdatei', () => {
    const [region, etiology] = createSeedSnapshot('de').tagGroups
    expect(region.name).toBe('Region')
    expect(region.values).toEqual(['Gehirn', 'Kopf/Hals', 'Wirbelsäule'])
    expect(etiology.values).toHaveLength(6)
  })

  it('der Willkommens-Fall ist ein eigener Textfall', () => {
    const [welcome] = createSeedSnapshot('de').cases
    expect(welcome.id).toBe(WELCOME_NOTE_ID)
    expect(welcome.items).toEqual([])
    expect(welcome.origin).toEqual({ kind: 'own' })
    expect(welcome.fields[NOTES_FIELD_ID]).toContain('Textfall')
  })

  it('Englisch fällt bei Platzhaltern auf Deutsch zurück', () => {
    expect(createSeedSnapshot('en').fieldDefs[1].name).toBe('Notizen')
  })
})

describe('hasOwnData', () => {
  it('unterscheidet Seed von eigenem Bestand', () => {
    expect(hasOwnData([])).toBe(false)
    expect(hasOwnData([{ id: WELCOME_NOTE_ID }])).toBe(false)
    expect(hasOwnData([{ id: WELCOME_NOTE_ID }, { id: 'x' }])).toBe(true)
  })
})
