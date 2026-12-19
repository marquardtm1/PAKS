import { describe, expect, it } from 'vitest'
import {
  WELCOME_NOTE_ID,
  createSeedSnapshot,
  createStartSnapshot,
  hasOwnData,
  welcomeStep,
  withWelcomeNote,
} from './seed'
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

describe('Willkommens-Notiz erst nach der Anmeldung', () => {
  it('ein neuer Browser startet ohne Notiz', () => {
    const start = createStartSnapshot('de')
    expect(start.cases).toEqual([])
    expect(start.settings.welcomeAdded).toBe(false)
    expect(start.fieldDefs).toHaveLength(2)
  })

  it('leerer Stand → anlegen; mit Fällen → nur merken; erledigt → nichts', () => {
    const start = createStartSnapshot('de')
    expect(welcomeStep(start, false)).toBe('add')
    const withCase = { ...start, cases: createSeedSnapshot('de').cases.map((c) => ({ ...c, id: 'x' })) }
    expect(welcomeStep(withCase, false)).toBe('mark')
    expect(welcomeStep(createSeedSnapshot('de'), false)).toBe('none')
  })

  it('wartet auf einen gemerkten, noch nicht verbundenen Sync-Ordner', () => {
    expect(welcomeStep(createStartSnapshot('de'), true)).toBe('wait')
  })

  it('withWelcomeNote stellt die Notiz vorne an und merkt es', () => {
    const next = withWelcomeNote(createStartSnapshot('de'), 'de')
    expect(next.cases.map((c) => c.id)).toEqual([WELCOME_NOTE_ID])
    expect(next.settings.welcomeAdded).toBe(true)
    expect(hasOwnData(next.cases)).toBe(false)
  })
})
