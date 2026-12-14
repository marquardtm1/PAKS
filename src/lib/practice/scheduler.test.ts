import { describe, expect, it } from 'vitest'
import type { LearningState, ReviewResult } from '@/lib/types'
import { addDays, dayStart } from './clock'
import {
  EASE_MIN,
  EASE_START,
  MAX_INTERVAL_DAYS,
  applyGrade,
  introducedDay,
  isDue,
  isNew,
  recordUnscheduled,
} from './scheduler'

// Fester Zeitpunkt mitten am Tag (lokal), unabhängig von der Zeitzone der Testmaschine.
const DAY0 = new Date(2026, 11, 14, 10, 30).getTime()
const at = (days: number, hour = 10) => {
  const d = new Date(addDays(DAY0, days))
  d.setHours(hour, 0, 0, 0)
  return d.getTime()
}
const daysUntilDue = (s: LearningState, now: number) =>
  Math.round((s.due! - dayStart(now)) / 86_400_000)

/** Ein gelernter Fall mit Abstand `interval` und Faktor `ease`, heute fällig. */
const learned = (interval: number, ease = EASE_START): LearningState => ({
  reviews: [{ at: at(-interval), result: 3 }],
  due: dayStart(DAY0),
  intervalDays: interval,
  ease,
  reps: 3,
  lapses: 0,
})

describe('neue Fälle', () => {
  it('sind neu und nicht fällig', () => {
    expect(isNew(undefined)).toBe(true)
    expect(isDue(undefined, DAY0)).toBe(false)
  })

  it.each<[ReviewResult, number, number]>([
    [2, 1, EASE_START - 0.15],
    [3, 1, EASE_START],
    [4, 4, EASE_START + 0.15],
  ])('Stufe %i → in %i Tag(en), Faktor %f', (grade, days, ease) => {
    const s = applyGrade(undefined, grade, DAY0)
    expect(daysUntilDue(s, DAY0)).toBe(days)
    expect(s.intervalDays).toBe(days)
    expect(s.ease).toBeCloseTo(ease)
    expect(s.reps).toBe(1)
    expect(isNew(s)).toBe(false)
    expect(isDue(s, DAY0)).toBe(false)
    expect(isDue(s, at(days))).toBe(true)
  })

  it('„Wieder" lässt den Fall heute fällig, ohne Vergessen zu zählen', () => {
    const s = applyGrade(undefined, 1, DAY0)
    expect(isDue(s, DAY0)).toBe(true)
    expect(s.lapses).toBe(0)
    expect(s.reviews).toHaveLength(1)
  })

  it('nach „Wieder" plant die nächste Bewertung ab „Schwer" für morgen', () => {
    let s = applyGrade(undefined, 1, DAY0)
    s = applyGrade(s, 1, DAY0 + 60_000) // nochmals Wieder → bleibt heute
    expect(isDue(s, DAY0)).toBe(true)
    s = applyGrade(s, 4, DAY0 + 120_000) // auch „Leicht" nur morgen
    expect(daysUntilDue(s, DAY0)).toBe(1)
    expect(s.intervalDays).toBe(1)
    expect(s.ease).toBe(EASE_START)
    expect(s.reviews).toHaveLength(3)
  })
})

describe('gelernte Fälle', () => {
  it('Schwer → ×1,2, Gut → ×Faktor, Leicht → ×Faktor×1,3', () => {
    expect(applyGrade(learned(10), 2, DAY0).intervalDays).toBe(12)
    expect(applyGrade(learned(10), 3, DAY0).intervalDays).toBe(25)
    expect(applyGrade(learned(10), 4, DAY0).intervalDays).toBe(33)
  })

  it('Faktor: Schwer −0,15, Gut unverändert, Leicht +0,15', () => {
    expect(applyGrade(learned(10), 2, DAY0).ease).toBeCloseTo(2.35)
    expect(applyGrade(learned(10), 3, DAY0).ease).toBeCloseTo(2.5)
    expect(applyGrade(learned(10), 4, DAY0).ease).toBeCloseTo(2.65)
  })

  it('jede höhere Stufe gibt mindestens einen Tag mehr (auch bei kleinem Abstand)', () => {
    const [hard, good, easy] = ([2, 3, 4] as const).map(
      (g) => applyGrade(learned(1, EASE_MIN), g, DAY0).intervalDays!,
    )
    expect(hard).toBeGreaterThanOrEqual(1)
    expect(good).toBeGreaterThan(hard)
    expect(easy).toBeGreaterThan(good)
  })

  it('Vergessen: heute erneut, Faktor −0,20, danach beginnt der Abstand bei 1', () => {
    let s = applyGrade(learned(20), 1, DAY0)
    expect(isDue(s, DAY0)).toBe(true)
    expect(s.lapses).toBe(1)
    expect(s.ease).toBeCloseTo(2.3)
    s = applyGrade(s, 3, DAY0 + 60_000) // wieder gelernt → morgen
    expect(daysUntilDue(s, DAY0)).toBe(1)
    s = applyGrade(s, 3, at(1)) // am nächsten Tag Gut → 1 × 2,3 ≈ 2
    expect(s.intervalDays).toBe(2)
  })

  it('Faktor fällt nie unter 1,3', () => {
    let s = learned(5, 1.35)
    for (let i = 0; i < 5; i++) s = applyGrade(s, 2, at(i * 10))
    expect(s.ease).toBe(EASE_MIN)
  })

  it('Abstand ist auf 3650 Tage begrenzt', () => {
    expect(applyGrade(learned(3000, 2.5), 4, DAY0).intervalDays).toBe(MAX_INTERVAL_DAYS)
  })

  it('überfällige Fälle bleiben fällig, bis sie bewertet sind', () => {
    expect(isDue(learned(3), at(30))).toBe(true)
  })
})

describe('Tagesgrenze', () => {
  it('fällig ab Mitternacht Ortszeit des Fälligkeitstags', () => {
    const s = applyGrade(undefined, 3, at(0, 23)) // spät abends bewertet
    expect(isDue(s, at(0, 23) + 30 * 60_000)).toBe(false) // 23:30 noch nicht
    expect(isDue(s, at(1, 0) + 60_000)).toBe(true) // 00:01 am nächsten Tag
  })

  it('Einführungstag = Tag der ersten geplanten Antwort', () => {
    let s = recordUnscheduled(undefined, 3, at(-2)) // freies Üben zählt nicht
    expect(introducedDay(s)).toBeNull()
    s = applyGrade(s, 3, DAY0)
    expect(introducedDay(s)).toBe(dayStart(DAY0))
  })
})

describe('freies Üben', () => {
  it('protokolliert, verändert den Plan aber nicht', () => {
    const before = learned(10)
    const after = recordUnscheduled(before, 1, DAY0, { durationMs: 1200 })
    expect(after.due).toBe(before.due)
    expect(after.intervalDays).toBe(before.intervalDays)
    expect(after.ease).toBe(before.ease)
    expect(after.reviews.at(-1)).toEqual({ at: DAY0, result: 1, durationMs: 1200, scheduled: false })
  })

  it('ein nur frei geübter Fall bleibt neu', () => {
    expect(isNew(recordUnscheduled(undefined, 3, DAY0))).toBe(true)
  })

  it('„Wieder" im freien Üben löst kein Wiederlernen aus', () => {
    const s = recordUnscheduled(learned(10), 1, DAY0)
    expect(applyGrade(s, 3, DAY0 + 1000).intervalDays).toBe(25)
  })
})

describe('Protokoll', () => {
  it('trägt Aufgabentyp, Dauer und Antwortdaten mit und verändert die Eingabe nicht', () => {
    const before = learned(10)
    const snapshot = JSON.stringify(before)
    const s = applyGrade(before, 3, DAY0, {
      task: 'selfRating',
      durationMs: 4200,
      answer: { note: 'x' },
    })
    expect(s.reviews.at(-1)).toEqual({
      at: DAY0,
      result: 3,
      task: 'selfRating',
      durationMs: 4200,
      answer: { note: 'x' },
    })
    expect(JSON.stringify(before)).toBe(snapshot)
  })
})
