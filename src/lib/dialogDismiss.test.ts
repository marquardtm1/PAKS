import { describe, expect, it } from 'vitest'
import { backdropClickDismisses, dismissAction, draftFingerprint } from './dialogDismiss'

describe('Dialog über den Hintergrund schließen', () => {
  it('nur wenn Drücken und Loslassen auf dem Hintergrund stattfinden', () => {
    expect(backdropClickDismisses(true, true)).toBe(true)
  })

  it('Text markieren im Dialog, Loslassen außerhalb: schließt nicht', () => {
    // Drücken im Dialog, der Klick landet am gemeinsamen Vorfahren (Hintergrund).
    expect(backdropClickDismisses(false, true)).toBe(false)
  })

  it('Drücken auf dem Hintergrund, Loslassen im Dialog: schließt nicht', () => {
    expect(backdropClickDismisses(true, false)).toBe(false)
  })
})

describe('Ungespeicherte Änderungen', () => {
  it('ohne Änderungen sofort schließen, mit Änderungen erst fragen', () => {
    expect(dismissAction(false)).toBe('close')
    expect(dismissAction(true)).toBe('confirm')
  })

  it('Fingerabdruck: Schlüssel-Reihenfolge und undefined zählen nicht', () => {
    expect(draftFingerprint({ a: 1, b: { y: 2, x: 1 } })).toBe(draftFingerprint({ b: { x: 1, y: 2 }, a: 1 }))
    expect(draftFingerprint({ a: 1, b: undefined })).toBe(draftFingerprint({ a: 1 }))
  })

  it('Fingerabdruck: geänderter Text, Tag oder Auswahl wird erkannt', () => {
    const base = { title: 'Infarkt', tags: ['CT'], picked: new Set(['b', 'a']) }
    expect(draftFingerprint({ ...base, picked: new Set(['a', 'b']) })).toBe(draftFingerprint(base))
    expect(draftFingerprint({ ...base, title: 'Infarkt links' })).not.toBe(draftFingerprint(base))
    expect(draftFingerprint({ ...base, tags: ['CT', 'MRT'] })).not.toBe(draftFingerprint(base))
    expect(draftFingerprint({ ...base, picked: new Set(['a']) })).not.toBe(draftFingerprint(base))
  })
})
