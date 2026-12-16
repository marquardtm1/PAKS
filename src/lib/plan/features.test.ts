import { describe, expect, it } from 'vitest'
import { WELCOME_NOTE_ID } from '@/lib/seed'
import {
  canUse,
  countOwnCases,
  FEATURE_MIN_RANK,
  FREE_RANK,
  GUEST_RANK,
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
  it('Plus (2) darf alles, ohne Konto (−1) nichts Sperrbares', () => {
    for (const f of Object.keys(FEATURE_MIN_RANK) as Feature[]) {
      expect(canUse(GUEST_RANK, f)).toBe(false)
      expect(canUse(2, f)).toBe(true)
    }
  })

  it('Gratis: Pakete installieren ja, Plus-Funktionen nein', () => {
    expect(canUse(FREE_RANK, 'packageInstall')).toBe(true)
    expect(canUse(FREE_RANK, 'inbox')).toBe(false)
    expect(canUse(FREE_RANK, 'scheduledPractice')).toBe(false)
    expect(canUse(FREE_RANK, 'packageCreate')).toBe(false)
  })

  it('nennt den niedrigsten freischaltenden Tarif', () => {
    expect(tierFor('inbox')).toBe('plus')
    expect(tierFor('packageInstall')).toBe('free')
  })

  it('ordnet Ränge bekannten Tarifen zu', () => {
    expect(tierForRank(GUEST_RANK)).toBe('guest')
    expect(tierForRank(0)).toBe('free')
    expect(tierForRank(1)).toBe('free')
    expect(tierForRank(2)).toBe('plus')
    expect(tierForRank(5)).toBe('plus')
  })
})

describe('Fall-Grenze', () => {
  it('ohne Konto 0, Gratis 50 eigene Fälle, unbegrenzt ab Rang 1', () => {
    expect(ownCaseLimit(GUEST_RANK)).toBe(0)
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
