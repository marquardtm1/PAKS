import { describe, expect, it } from 'vitest'
import { WELCOME_NOTE_ID } from '@/lib/seed'
import {
  canUse,
  countOwnCases,
  FEATURE_MIN_RANK,
  limitState,
  ownCaseLimit,
  tierFor,
  tierForRank,
  type Feature,
} from './features'

const own = (id: string) => ({ id, origin: { kind: 'own' as const } })
const pkg = (id: string) => ({
  id,
  origin: { kind: 'package' as const, packageId: 'p', packageVersion: '1.0', sourceId: id },
})

describe('Sperr-Matrix', () => {
  it('Gratis (0) darf keine gesperrte Funktion, Plus (2) alle', () => {
    for (const f of Object.keys(FEATURE_MIN_RANK) as Feature[]) {
      expect(canUse(0, f)).toBe(false)
      expect(canUse(2, f)).toBe(true)
    }
  })

  it('nennt den niedrigsten freischaltenden Tarif', () => {
    expect(tierFor('inbox')).toBe('plus')
  })

  it('ordnet Ränge bekannten Tarifen zu', () => {
    expect(tierForRank(0)).toBe('free')
    expect(tierForRank(1)).toBe('free')
    expect(tierForRank(2)).toBe('plus')
    expect(tierForRank(5)).toBe('plus')
  })
})

describe('Fall-Grenze', () => {
  it('50 eigene Fälle für Gratis, unbegrenzt ab Rang 1', () => {
    expect(ownCaseLimit(0)).toBe(50)
    expect(ownCaseLimit(1)).toBeNull()
    expect(ownCaseLimit(2)).toBeNull()
  })

  it('zählt Paket-Fälle und den Willkommens-Fall nicht', () => {
    expect(countOwnCases([own('a'), own('b'), pkg('c'), own(WELCOME_NOTE_ID)])).toBe(2)
  })

  it('unterscheidet unter, an und über der Grenze', () => {
    expect(limitState(49, 50)).toBe('ok')
    expect(limitState(50, 50)).toBe('atLimit')
    expect(limitState(51, 50)).toBe('over')
    expect(limitState(10_000, null)).toBe('ok')
  })
})
