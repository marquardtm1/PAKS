import { describe, expect, it } from 'vitest'
import type { LearningState } from '@/lib/types'
import { addDays, dayStart } from './clock'
import {
  applyAnswer,
  boxOf,
  canSetBoxDays,
  dueAt,
  isDue,
  isNew,
  migrateLearning,
  migrateState,
  nextBox,
  recordFree,
  resizeBoxDays,
  validBoxDays,
  type BoxConfig,
} from './leitner'

// Fester Zeitpunkt mitten am Tag (lokal), unabhängig von der Zeitzone der Testmaschine.
const DAY0 = new Date(2026, 11, 14, 10, 30).getTime()
const at = (days: number, hour = 10) => {
  const d = new Date(addDays(DAY0, days))
  d.setHours(hour, 0, 0, 0)
  return d.getTime()
}
const CFG: BoxConfig = { boxDays: [1, 2, 4, 8, 16], onFail: 'first' }
const BACK: BoxConfig = { ...CFG, onFail: 'back' }
const inBox = (box: number, lastDay = 0): LearningState => ({ reviews: [], box, lastAt: at(lastDay) })

describe('Karteikasten: Fächer', () => {
  it('neue Karte: gewusst → Fach 2, nicht gewusst → Fach 1', () => {
    expect(nextBox(null, true, CFG)).toBe(2)
    expect(nextBox(null, false, CFG)).toBe(1)
  })

  it('gewusst → ein Fach höher, im letzten Fach bleibt sie', () => {
    expect(nextBox(1, true, CFG)).toBe(2)
    expect(nextBox(4, true, CFG)).toBe(5)
    expect(nextBox(5, true, CFG)).toBe(5)
  })

  it('nicht gewusst: zurück in Fach 1 oder ein Fach zurück', () => {
    expect(nextBox(4, false, CFG)).toBe(1)
    expect(nextBox(4, false, BACK)).toBe(3)
    expect(nextBox(1, false, BACK)).toBe(1)
  })

  it('weniger Fächer: höhere Fächer zählen als letztes', () => {
    const three: BoxConfig = { boxDays: [1, 3, 7], onFail: 'first' }
    expect(boxOf(inBox(5), three)).toBe(3)
    expect(nextBox(boxOf(inBox(5), three), true, three)).toBe(3)
  })
})

describe('Karteikasten: Fälligkeit', () => {
  it('neue Karten sind nicht fällig', () => {
    expect(isNew(undefined)).toBe(true)
    expect(isNew({ reviews: [] })).toBe(true)
    expect(isDue(undefined, DAY0, CFG)).toBe(false)
    expect(dueAt(undefined, CFG)).toBeNull()
  })

  it('fällig ab Tagesbeginn der letzten Wiederholung + Abstand des Fachs', () => {
    const s = inBox(3, 0) // Fach 3 = 4 Tage
    expect(dueAt(s, CFG)).toBe(dayStart(at(4)))
    expect(isDue(s, at(3, 23), CFG)).toBe(false)
    expect(isDue(s, at(4, 0), CFG)).toBe(true)
    expect(isDue(s, at(9), CFG)).toBe(true)
  })

  it('geänderte Abstände wirken sofort', () => {
    const s = inBox(3, 0)
    expect(isDue(s, at(3), CFG)).toBe(false)
    expect(isDue(s, at(3), { boxDays: [1, 2, 3, 8, 16], onFail: 'first' })).toBe(true)
  })
})

describe('Karteikasten: Antworten', () => {
  it('geplante Antwort setzt Fach, letzte Wiederholung und Verlauf', () => {
    const s = applyAnswer(inBox(2, -2), true, DAY0, CFG, { task: 'selfRating', durationMs: 900 })
    expect(s.box).toBe(3)
    expect(s.lastAt).toBe(DAY0)
    expect(s.reviews.at(-1)).toEqual({ at: DAY0, result: 3, task: 'selfRating', durationMs: 900, box: 3 })
    expect(dueAt(s, CFG)).toBe(dayStart(at(4)))
  })

  it('nicht gewusst: Fach 1, morgen wieder fällig', () => {
    const s = applyAnswer(inBox(4, -8), false, DAY0, CFG)
    expect(s.box).toBe(1)
    expect(s.reviews.at(-1)?.result).toBe(1)
    expect(isDue(s, at(0, 23), CFG)).toBe(false)
    expect(isDue(s, at(1, 0), CFG)).toBe(true)
  })

  it('freies Üben protokolliert nur, das Fach bleibt', () => {
    const before = inBox(3, -1)
    const s = recordFree(before, false, DAY0)
    expect(s.box).toBe(3)
    expect(s.lastAt).toBe(before.lastAt)
    expect(s.reviews.at(-1)).toEqual({ at: DAY0, result: 1, scheduled: false })
    expect(isNew(recordFree(undefined, true, DAY0))).toBe(true)
  })
})

describe('Karteikasten: Übertragung des SM-2-Stands', () => {
  const sm2 = (intervalDays: number, dueDay: number): LearningState => ({
    reviews: [{ at: at(-intervalDays), result: 3 }],
    due: dayStart(at(dueDay)),
    intervalDays,
    ease: 2.5,
    reps: 3,
    lapses: 0,
  })

  it('nach dem bisherigen Abstand ins passende Fach', () => {
    expect(migrateState(sm2(0, 0), CFG).box).toBe(1)
    expect(migrateState(sm2(1, 1), CFG).box).toBe(1)
    expect(migrateState(sm2(3, 2), CFG).box).toBe(2)
    expect(migrateState(sm2(10, 5), CFG).box).toBe(4)
    expect(migrateState(sm2(30, 20), CFG).box).toBe(5)
  })

  it('der bisherige Termin bleibt erhalten', () => {
    for (const [interval, dueDay] of [
      [0, 0],
      [3, 2],
      [10, 5],
      [30, -4],
    ]) {
      const m = migrateState(sm2(interval, dueDay), CFG)
      expect(dueAt(m, CFG)).toBe(dayStart(at(dueDay)))
    }
  })

  it('nie geplant geübt bleibt neu; Verlauf bleibt; schon übertragen bleibt unverändert', () => {
    const free: LearningState = { reviews: [{ at: DAY0, result: 3, scheduled: false }] }
    expect(migrateState(free, CFG)).toBe(free)
    const m = migrateState(sm2(10, 5), CFG)
    expect(m.reviews).toHaveLength(1)
    expect(migrateState(m, CFG)).toBe(m)
  })

  it('ganzer Lernstand: dasselbe Objekt, wenn nichts zu tun ist', () => {
    const done = { a: inBox(2) }
    expect(migrateLearning(done, CFG)).toBe(done)
    const mixed = migrateLearning({ a: done.a, b: sm2(4, 1) }, CFG)
    expect(mixed.a).toBe(done.a)
    expect(mixed.b.box).toBe(3)
  })
})

describe('Fächer-Abstände prüfen', () => {
  it('gültig: 3–10 Fächer, ganze Tage, aufsteigend', () => {
    expect(validBoxDays([1, 2, 4, 8, 16])).toEqual([1, 2, 4, 8, 16])
    expect(validBoxDays([1, 3, 7])).toEqual([1, 3, 7])
  })
  it('ungültig', () => {
    expect(validBoxDays([1, 2])).toBeNull()
    expect(validBoxDays([1, 2, 2, 4])).toBeNull()
    expect(validBoxDays([1, 2.5, 4])).toBeNull()
    expect(validBoxDays([0, 2, 4])).toBeNull()
    expect(validBoxDays('1,2,4')).toBeNull()
    expect(validBoxDays(Array.from({ length: 11 }, (_, i) => i + 1))).toBeNull()
  })
})

describe('Fächerzahl ändern', () => {
  it('weniger Fächer schneidet ab, mehr verdoppelt', () => {
    expect(resizeBoxDays([1, 2, 4, 8, 16], 3)).toEqual([1, 2, 4])
    expect(resizeBoxDays([1, 2, 4, 8, 16], 7)).toEqual([1, 2, 4, 8, 16, 32, 64])
    expect(resizeBoxDays([1, 2, 4], 2)).toEqual([1, 2, 4])
    expect(resizeBoxDays([1, 2, 3000], 5)).toEqual([1, 2, 3000, 3650])
  })
  it('einzelner Abstand nur zwischen den Nachbarn', () => {
    expect(canSetBoxDays([1, 2, 4, 8], 2, 3)).toBe(true)
    expect(canSetBoxDays([1, 2, 4, 8], 2, 2)).toBe(false)
    expect(canSetBoxDays([1, 2, 4, 8], 2, 8)).toBe(false)
    expect(canSetBoxDays([1, 2, 4, 8], 3, 400)).toBe(true)
    expect(canSetBoxDays([1, 2, 4, 8], 0, 0)).toBe(false)
  })
})
