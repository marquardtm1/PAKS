import { describe, expect, it } from 'vitest'
import type { Case, LearningState } from '@/lib/types'
import { createCase } from '@/lib/case'
import { addDays } from './clock'
import type { BoxConfig } from './leitner'
import { boxStats, buildQueue, dueCounts, shuffled, type QueueOptions, type Random } from './queue'

const DAY0 = new Date(2026, 11, 14, 10, 30).getTime()
const CFG: BoxConfig = { boxDays: [1, 2, 4, 8, 16], onFail: 'first' }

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

/** Karte in Fach `box`, fällig seit `overdue` Tagen (negativ = noch nicht fällig). */
const inBox = (box: number, overdue = 0): LearningState => ({
  reviews: [],
  box,
  lastAt: addDays(DAY0, -CFG.boxDays[box - 1] - overdue),
})

const opts = (o: Partial<QueueOptions> = {}): QueueOptions => ({
  mode: 'due',
  now: DAY0,
  cfg: CFG,
  size: 20,
  newPerSession: 10,
  order: 'mixed',
  random: seeded(1),
  ...o,
})

describe('Hilfsfunktionen', () => {
  it('shuffled ist eine Permutation und verändert die Eingabe nicht', () => {
    const input = [1, 2, 3, 4, 5, 6]
    const out = shuffled(input, seeded(1))
    expect([...out].sort()).toEqual(input)
    expect(input).toEqual([1, 2, 3, 4, 5, 6])
  })
})

describe('Verteilung auf die Fächer', () => {
  it('zählt je Fach Karten und fällige, dazu neue', () => {
    const all = cases(6, 'c')
    const learning = {
      c0: inBox(1, 0),
      c1: inBox(1, -1),
      c2: inBox(3, 2),
      c3: { reviews: [], box: 9, lastAt: addDays(DAY0, -16) }, // über der Fächerzahl → letztes Fach
    }
    const s = boxStats(all, learning, DAY0, CFG)
    expect(s.boxes.map((b) => [b.total, b.due])).toEqual([
      [2, 1],
      [0, 0],
      [1, 1],
      [0, 0],
      [1, 1],
    ])
    expect(s.fresh).toBe(2)
    expect(s.due).toBe(3)
  })

  it('Zähler „fällig · neu“: neue nur auf freie Plätze, höchstens pro Sitzung', () => {
    const all = cases(30, 'c')
    const learning = Object.fromEntries(all.slice(0, 15).map((c) => [c.id, inBox(2, 1)]))
    expect(dueCounts(all, learning, DAY0, CFG, 20, 10)).toEqual({ due: 15, newNext: 5, newTotal: 15 })
    expect(dueCounts(all, learning, DAY0, CFG, 10, 10).newNext).toBe(0)
    expect(dueCounts(all, learning, DAY0, CFG, 'allDue', 10).newNext).toBe(10)
    expect(dueCounts(all, learning, DAY0, CFG, 40, 3).newNext).toBe(3)
  })
})

describe('Sitzungsliste (fällige Karten)', () => {
  it('fällige haben Vorrang: niedrige Fächer, dann am längsten überfällig', () => {
    const all = cases(5, 'c')
    const learning = {
      c0: inBox(3, 5),
      c1: inBox(1, 0),
      c2: inBox(2, 1),
      c3: inBox(1, 4),
      c4: inBox(5, -2), // nicht fällig
    }
    const take = (size: number) => new Set(buildQueue(all, learning, opts({ size, newPerSession: 0 })))
    expect(take(1)).toEqual(new Set(['c3']))
    expect(take(2)).toEqual(new Set(['c3', 'c1']))
    expect(take(3)).toEqual(new Set(['c3', 'c1', 'c2']))
    expect(take(4)).toEqual(new Set(['c3', 'c1', 'c2', 'c0']))
    expect(take(9).has('c4')).toBe(false)
  })

  it('neue Karten nur auf freie Plätze', () => {
    const all = [...cases(4, 'd'), ...cases(10, 'n')]
    const learning = Object.fromEntries(cases(4, 'd').map((c) => [c.id, inBox(2, 1)]))
    const q = buildQueue(all, learning, opts({ size: 6, newPerSession: 10 }))
    expect(q).toHaveLength(6)
    expect(q.filter((id) => id.startsWith('d'))).toHaveLength(4)
    expect(buildQueue(all, learning, opts({ size: 3 })).every((id) => id.startsWith('d'))).toBe(true)
  })

  it('„Alle fälligen“: alle fälligen plus bis zur Grenze neue', () => {
    const all = [...cases(30, 'd'), ...cases(10, 'n')]
    const learning = Object.fromEntries(cases(30, 'd').map((c) => [c.id, inBox(1, 0)]))
    const q = buildQueue(all, learning, opts({ size: 'allDue', newPerSession: 4 }))
    expect(q.filter((id) => id.startsWith('d'))).toHaveLength(30)
    expect(q.filter((id) => id.startsWith('n'))).toHaveLength(4)
  })

  it('nicht fällige und schon gelernte nicht-fällige Karten bleiben weg', () => {
    const all = cases(3, 'c')
    const q = buildQueue(all, { c0: inBox(4, -3), c1: inBox(1, 0) }, opts({ newPerSession: 0 }))
    expect(q).toEqual(['c1'])
  })

  it('Reihenfolge „wie die Sammlung“: Reihenfolge der Eingabe, neue von vorn', () => {
    const all = cases(8, 'c')
    const learning = { c5: inBox(2, 0), c1: inBox(4, 3) }
    const q = buildQueue(all, learning, opts({ order: 'sorted', size: 4, newPerSession: 2 }))
    expect(q).toEqual(['c0', 'c1', 'c2', 'c5'])
  })

  it('Reihenfolge „nach Fach“: Fach 1 (mit neuen) zuerst', () => {
    const all = cases(6, 'c')
    const learning = { c0: inBox(3, 0), c1: inBox(1, 0), c2: inBox(2, 0), c3: inBox(1, 1) }
    const q = buildQueue(all, learning, opts({ order: 'box', newPerSession: 2 }))
    expect(q.slice(-2)).toEqual(['c2', 'c0'])
    expect(new Set(q.slice(0, 4))).toEqual(new Set(['c1', 'c3', 'c4', 'c5']))
  })

  it('gemischt: eine Permutation der gewählten Karten', () => {
    const all = cases(12, 'c')
    const learning = Object.fromEntries(all.slice(0, 6).map((c) => [c.id, inBox(1, 0)]))
    const q = buildQueue(all, learning, opts({ newPerSession: 6 }))
    expect([...q].sort()).toEqual(all.map((c) => c.id).sort())
  })
})

describe('Sitzungsliste (frei üben)', () => {
  it('alle Karten des Umfangs, Sitzungsgröße greift, Fächer egal', () => {
    const all = cases(10, 'c')
    const learning = { c0: inBox(5, -10) }
    expect(buildQueue(all, learning, opts({ mode: 'all', size: 'allDue' }))).toHaveLength(10)
    expect(buildQueue(all, learning, opts({ mode: 'all', size: 4, order: 'sorted' }))).toEqual([
      'c0',
      'c1',
      'c2',
      'c3',
    ])
  })
})
