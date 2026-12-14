import { describe, expect, it } from 'vitest'
import type { Case, LearningState } from '@/lib/types'
import { createCase } from '@/lib/case'
import { addDays, dayStart } from './clock'
import { applyGrade } from './scheduler'
import { buildQueue, dueCounts, interleave, introducedToday, shuffled, type Random } from './queue'

const DAY0 = new Date(2026, 11, 14, 10, 30).getTime()

/** Deterministischer Zufall (mulberry32). */
function seeded(seed: number): Random {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const cases = (n: number, prefix: string): Case[] =>
  Array.from({ length: n }, (_, i) => ({ ...createCase({ title: `${prefix}${i}` }), id: `${prefix}${i}` }))

/** Lernstand „fällig seit `overdue` Tagen". */
const dueSince = (overdue: number): LearningState => ({
  reviews: [{ at: addDays(DAY0, -overdue - 5), result: 3 }],
  due: addDays(DAY0, -overdue),
  intervalDays: 5,
  ease: 2.5,
})

describe('Hilfsfunktionen', () => {
  it('shuffled ist eine Permutation und verändert die Eingabe nicht', () => {
    const input = [1, 2, 3, 4, 5, 6]
    const out = shuffled(input, seeded(1))
    expect([...out].sort()).toEqual(input)
    expect(input).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('interleave behält die Reihenfolge innerhalb beider Listen', () => {
    const out = interleave(['a1', 'a2', 'a3', 'a4'], ['b1', 'b2'], seeded(7))
    expect(out).toHaveLength(6)
    expect(out.filter((x) => x.startsWith('a'))).toEqual(['a1', 'a2', 'a3', 'a4'])
    expect(out.filter((x) => x.startsWith('b'))).toEqual(['b1', 'b2'])
  })

  it('interleave verteilt die zweite Liste statt sie ans Ende zu hängen', () => {
    const a = Array.from({ length: 30 }, (_, i) => `a${i}`)
    const b = Array.from({ length: 10 }, (_, i) => `b${i}`)
    let firstHalf = 0
    for (let seed = 1; seed <= 50; seed++) {
      const out = interleave(a, b, seeded(seed))
      firstHalf += out.slice(0, 20).filter((x) => x.startsWith('b')).length
    }
    // Erwartung ≈ 5 von 10 pro Lauf in der ersten Hälfte.
    expect(firstHalf / 50).toBeGreaterThan(3.5)
    expect(firstHalf / 50).toBeLessThan(6.5)
  })
})

describe('geplantes Üben', () => {
  it('fällige Fälle nach Überfälligkeit, neue bis zur Tagesgrenze, nicht fällige fehlen', () => {
    const [old, recent] = cases(2, 'due')
    const fresh = cases(5, 'new')
    const notDue = createCase({ title: 'später' })
    const learning: Record<string, LearningState> = {
      [old.id]: dueSince(10),
      [recent.id]: dueSince(1),
      [notDue.id]: { ...dueSince(0), due: addDays(DAY0, 3) },
    }
    const queue = buildQueue([recent, ...fresh, notDue, old], learning, {
      mode: 'due',
      now: DAY0,
      newPerDay: 3,
      random: seeded(3),
    })
    expect(queue).toHaveLength(5)
    expect(queue).not.toContain(notDue.id)
    const dueOrder = queue.filter((id) => id.startsWith('due'))
    expect(dueOrder).toEqual([old.id, recent.id])
    expect(queue.filter((id) => id.startsWith('new'))).toHaveLength(3)
  })

  it('wählt die neuen Fälle zufällig (nicht immer die ersten der Auswahl)', () => {
    const fresh = cases(20, 'n')
    const picks = new Set<string>()
    for (let seed = 1; seed <= 20; seed++) {
      buildQueue(fresh, {}, { mode: 'due', now: DAY0, newPerDay: 3, random: seeded(seed) }).forEach(
        (id) => picks.add(id),
      )
    }
    expect(picks.size).toBeGreaterThan(10)
  })

  it('heute schon eingeführte Fälle zählen gegen die Tagesgrenze — auch außerhalb der Auswahl', () => {
    const other = cases(4, 'o')
    const fresh = cases(10, 'n')
    const learning: Record<string, LearningState> = {}
    for (const c of other) learning[c.id] = applyGrade(undefined, 3, DAY0 - 3600_000)
    expect(introducedToday(learning, DAY0)).toBe(4)
    const queue = buildQueue(fresh, learning, { mode: 'due', now: DAY0, newPerDay: 10, random: seeded(1) })
    expect(queue).toHaveLength(6)
    // Gestern eingeführte zählen nicht.
    expect(introducedToday(learning, addDays(DAY0, 1))).toBe(0)
  })

  it('Fälle mit „Wieder" von heute sind sofort wieder fällig', () => {
    const [c] = cases(1, 'x')
    const learning = { [c.id]: applyGrade(undefined, 1, DAY0 - 60_000) }
    expect(buildQueue([c], learning, { mode: 'due', now: DAY0, newPerDay: 0 })).toEqual([c.id])
  })
})

describe('freies Üben', () => {
  it('alle Fälle der Auswahl, gemischt oder in Reihenfolge', () => {
    const list = cases(6, 'c')
    const learning = { [list[0].id]: { ...dueSince(0), due: addDays(DAY0, 30) } }
    const inOrder = buildQueue(list, learning, { mode: 'all', now: DAY0, newPerDay: 0, shuffle: false })
    expect(inOrder).toEqual(list.map((c) => c.id))
    const mixed = buildQueue(list, learning, { mode: 'all', now: DAY0, newPerDay: 0, random: seeded(9) })
    expect([...mixed].sort()).toEqual(list.map((c) => c.id).sort())
  })
})

describe('Zähler', () => {
  it('fällig, neu heute (begrenzt) und neu insgesamt', () => {
    const due = cases(2, 'd')
    const fresh = cases(7, 'n')
    const learning: Record<string, LearningState> = {
      [due[0].id]: dueSince(2),
      [due[1].id]: dueSince(0),
      other: applyGrade(undefined, 3, dayStart(DAY0) + 1000), // heute eingeführt, nicht in der Auswahl
    }
    expect(dueCounts([...due, ...fresh], learning, DAY0, 5)).toEqual({ due: 2, newToday: 4, newTotal: 7 })
  })
})
