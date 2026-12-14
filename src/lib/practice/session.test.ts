import { describe, expect, it } from 'vitest'
import type { Case, LearningState, ReviewResult } from '@/lib/types'
import { createCase } from '@/lib/case'
import { DEFAULT_SETTINGS, createEmptySnapshot } from '@/lib/persistence/format'
import { dayStart } from './clock'
import { isDue } from './scheduler'
import {
  answer,
  canAnswer,
  currentCaseId,
  finish,
  reveal,
  startSession,
  summarize,
  undo,
  withLearning,
  type SessionConfig,
  type SessionState,
} from './session'
import { hasQuestionContent, selfRatingTask, type PracticeTask } from './tasks'

const T0 = new Date(2026, 11, 14, 10, 0).getTime()
const DUE: SessionConfig = { mode: 'due', task: 'selfRating', reveal: 'immediate' }
const FREE: SessionConfig = { mode: 'all', task: 'selfRating', reveal: 'immediate' }

const image = (id: string): Case => ({
  ...createCase({
    title: id,
    items: [{ id: 'i', kind: 'image', media: 'a'.repeat(64), mime: 'image/png', annotations: [] }],
  }),
  id,
})

/** Kleiner Treiber: hält Sitzung + Lernstand wie später die Oberfläche. */
function driver(ids: string[], config = DUE, task: PracticeTask = selfRatingTask as PracticeTask) {
  const cases = new Map(ids.map((id) => [id, image(id)]))
  let learning: Record<string, LearningState> = {}
  let now = T0
  let s: SessionState = startSession(ids, config, task, now)
  const apply = (step: { state: SessionState; change?: { caseId: string; next?: LearningState } }) => {
    s = step.state
    if (step.change) {
      const { caseId, next } = step.change
      learning = { ...learning }
      if (next) learning[caseId] = next
      else delete learning[caseId]
    }
  }
  return {
    get s() {
      return s
    },
    get learning() {
      return learning
    },
    tick(ms: number) {
      now += ms
    },
    reveal() {
      s = reveal(s)
    },
    rate(grade: ReviewResult) {
      apply(answer(s, task, { grade }, learning, (id) => cases.get(id), now))
    },
    raw(input: unknown) {
      apply(answer(s, task, input, learning, (id) => cases.get(id), now))
    },
    undo() {
      apply(undo(s))
    },
    finish() {
      s = finish(s, now)
    },
    summary() {
      return summarize(s, task, now)
    },
  }
}

describe('Ablauf', () => {
  it('Frage → aufdecken → bewerten → nächster Fall → Ende', () => {
    const d = driver(['a', 'b'])
    expect(currentCaseId(d.s)).toBe('a')
    expect(d.s.phase).toBe('question')
    expect(canAnswer(d.s)).toBe(false)
    d.rate(3) // vor dem Aufdecken: wirkungslos
    expect(d.s.answers).toHaveLength(0)
    d.reveal()
    expect(d.s.phase).toBe('answer')
    d.rate(3)
    expect(currentCaseId(d.s)).toBe('b')
    expect(d.s.phase).toBe('question')
    d.reveal()
    d.rate(4)
    expect(d.s.phase).toBe('done')
    expect(currentCaseId(d.s)).toBeNull()
    expect(d.s.endedAt).toBeDefined()
  })

  it('leere Liste → sofort Übersicht', () => {
    expect(startSession([], DUE, selfRatingTask as PracticeTask, T0).phase).toBe('done')
  })

  it('Dauer läuft vom Zeigen der Frage bis zur Antwort (Aufdecken stoppt sie nicht)', () => {
    const d = driver(['a', 'b'])
    d.tick(3000)
    d.reveal()
    d.tick(2000)
    d.rate(3)
    d.tick(1500)
    d.reveal()
    d.rate(3)
    expect(d.s.answers.map((a) => a.durationMs)).toEqual([5000, 1500])
    expect(d.learning.a.reviews[0]).toMatchObject({ task: 'selfRating', durationMs: 5000 })
  })
})

describe('„Wieder" kommt erneut', () => {
  it('hängt den Fall ans Ende, bis er mindestens „Schwer" erhält', () => {
    const d = driver(['a', 'b'])
    d.reveal()
    d.rate(1) // a: Wieder
    expect(d.s.queue).toEqual(['a', 'b', 'a'])
    d.reveal()
    d.rate(3) // b
    expect(currentCaseId(d.s)).toBe('a')
    d.reveal()
    d.rate(1) // a: nochmals Wieder
    expect(d.s.queue).toEqual(['a', 'b', 'a', 'a'])
    d.reveal()
    d.rate(2) // a: Schwer → fertig
    expect(d.s.phase).toBe('done')
    expect(d.s.answers.map((x) => [x.caseId, x.attempt])).toEqual([
      ['a', 1],
      ['b', 1],
      ['a', 2],
      ['a', 3],
    ])
    // Geplant: nach dem Wiederlernen morgen fällig, nicht mehr heute.
    expect(isDue(d.learning.a, T0)).toBe(false)
    expect(d.learning.a.due).toBe(dayStart(T0) + 86_400_000)
  })

  it('gilt auch im freien Üben (ohne den Plan zu verändern)', () => {
    const d = driver(['a'], FREE)
    d.reveal()
    d.rate(1)
    expect(d.s.queue).toEqual(['a', 'a'])
    d.reveal()
    d.rate(3)
    expect(d.learning.a.due).toBeUndefined()
    expect(d.learning.a.reviews.every((r) => r.scheduled === false)).toBe(true)
  })
})

describe('Planung je Modus', () => {
  it('geplantes Üben setzt den Plan', () => {
    const d = driver(['a'])
    d.reveal()
    d.rate(3)
    expect(d.learning.a.due).toBe(dayStart(T0) + 86_400_000)
    expect(d.s.answers[0].scheduled).toBe(true)
  })

  it('freies Üben protokolliert nur', () => {
    const d = driver(['a'], FREE)
    d.reveal()
    d.rate(4)
    expect(d.learning.a.due).toBeUndefined()
    expect(d.s.answers[0].scheduled).toBe(false)
  })
})

describe('Rückgängig', () => {
  it('stellt den Lernstand exakt wieder her und führt zurück in die Auflösung', () => {
    const d = driver(['a', 'b'])
    d.reveal()
    d.rate(3)
    const afterA = d.learning.a
    d.reveal()
    d.rate(4)
    d.undo()
    expect(currentCaseId(d.s)).toBe('b')
    expect(d.s.phase).toBe('answer')
    expect(d.learning.b).toBeUndefined() // war vorher neu → Eintrag entfernt
    expect(d.learning.a).toBe(afterA)
    d.undo()
    expect(currentCaseId(d.s)).toBe('a')
    expect(d.learning.a).toBeUndefined()
    d.undo() // nichts mehr zurückzunehmen
    expect(d.s.answers).toHaveLength(0)
  })

  it('entfernt die erneute Einreihung nach „Wieder"', () => {
    const d = driver(['a', 'b'])
    d.reveal()
    d.rate(1)
    expect(d.s.queue).toEqual(['a', 'b', 'a'])
    d.undo()
    expect(d.s.queue).toEqual(['a', 'b'])
    d.rate(3)
    expect(d.s.queue).toEqual(['a', 'b'])
  })

  it('funktioniert auch aus der Übersicht heraus', () => {
    const d = driver(['a'])
    d.reveal()
    d.rate(2)
    expect(d.s.phase).toBe('done')
    d.undo()
    expect(d.s.phase).toBe('answer')
    expect(d.s.endedAt).toBeUndefined()
    d.rate(4)
    expect(d.learning.a.intervalDays).toBe(4)
  })

  it('stellt einen schon vorhandenen Lernstand wieder her (nicht nur „neu")', () => {
    const d = driver(['a'])
    d.reveal()
    d.rate(3)
    const first = d.learning.a
    // neue Sitzung am selben Lernstand
    const s2 = startSession(['a'], DUE, selfRatingTask as PracticeTask, T0 + 1000)
    const step = answer(reveal(s2), selfRatingTask, { grade: 1 }, d.learning, () => image('a'), T0 + 2000)
    expect(step.change!.next!.lapses).toBe(1) // bereits gelernt → zählt als vergessen
    expect(undo(step.state).change!.next).toBe(first)
  })
})

describe('Auflösung am Ende (für künftige Aufgabentypen)', () => {
  const endTask: PracticeTask<{ hit: boolean }> = {
    kind: 'detection',
    revealTimings: ['immediate', 'end'],
    schedules: false,
    outcomes: [
      { key: 'hit', labelKey: 'practice.grade.good', failed: false, repeat: false },
      { key: 'miss', labelKey: 'practice.grade.again', failed: true, repeat: false },
    ],
    eligible: () => true,
    evaluate: ({ hit }) => ({ grade: hit ? 3 : 1, outcome: hit ? 'hit' : 'miss', data: { clicks: [[0.4, 0.5]] } }),
  }

  it('Antwort direkt in der Frage-Phase, kein Aufdecken, Antwortdaten im Verlauf, Plan unverändert', () => {
    const d = driver(['a', 'b'], { mode: 'due', task: 'detection', reveal: 'end' }, endTask as PracticeTask)
    expect(canAnswer(d.s)).toBe(true)
    d.reveal() // wirkungslos
    expect(d.s.phase).toBe('question')
    d.raw({ hit: false })
    d.raw({ hit: true })
    expect(d.s.phase).toBe('done')
    expect(d.learning.a.reviews[0]).toMatchObject({ task: 'detection', answer: { clicks: [[0.4, 0.5]] }, scheduled: false })
    expect(d.learning.a.due).toBeUndefined()
    expect(d.summary().byOutcome).toEqual({ hit: 1, miss: 1 })
    expect(d.summary().failedCaseIds).toEqual(['a'])
    d.undo()
    expect(d.s.phase).toBe('question')
  })

  it('Selbstbewertung lehnt „am Ende" ab', () => {
    expect(() =>
      startSession(['a'], { mode: 'due', task: 'selfRating', reveal: 'end' }, selfRatingTask as PracticeTask, T0),
    ).toThrow()
  })
})

describe('Abschlussübersicht', () => {
  it('zählt den ersten Versuch je Fall, listet nicht Gewusste, übersprungene und Dauer', () => {
    const d = driver(['a', 'b', 'c', 'd'])
    d.tick(1000)
    d.reveal()
    d.rate(1) // a Wieder
    d.tick(2000)
    d.reveal()
    d.rate(3) // b Gut
    d.tick(500)
    d.reveal()
    d.rate(4) // c Leicht
    d.finish() // d und die Wiederholung von a nicht mehr
    const sum = d.summary()
    expect(sum).toMatchObject({
      casesAnswered: 3,
      answers: 3,
      casesSkipped: 1,
      byOutcome: { again: 1, hard: 0, good: 1, easy: 1 },
      failedCaseIds: ['a'],
      totalDurationMs: 3500,
    })
  })

  it('ein im zweiten Versuch gewusster Fall bleibt in der Liste „nicht gewusst"', () => {
    const d = driver(['a'])
    d.reveal()
    d.rate(1)
    d.reveal()
    d.rate(3)
    expect(d.summary().failedCaseIds).toEqual(['a'])
    expect(d.summary().byOutcome.good).toBe(0)
  })
})

describe('Hilfen', () => {
  it('withLearning setzt bzw. entfernt den Eintrag', () => {
    const snap = createEmptySnapshot()
    const set = withLearning(snap, { caseId: 'x', next: { reviews: [] } })
    expect(set.learning.x).toEqual({ reviews: [] })
    expect(withLearning(set, { caseId: 'x', next: undefined }).learning).toEqual({})
    expect(snap.learning).toEqual({})
  })

  it('Textfälle brauchen Frage-Inhalt: Titel in der Frage oder ein Frage-Feld', () => {
    const ctx = { fieldDefs: [], settings: DEFAULT_SETTINGS }
    const text = createCase({ title: 'Fazekas' })
    expect(hasQuestionContent(text, ctx)).toBe(true)
    const titleAnswer = { ...ctx, settings: { ...DEFAULT_SETTINGS, practiceTitleRoleText: 'answer' as const } }
    expect(hasQuestionContent(text, titleAnswer)).toBe(false)
    const withField = {
      ...titleAnswer,
      fieldDefs: [{ id: 'q', name: 'Frage', order: 0, multiline: true, hidden: true, private: false, practiceRole: 'question' as const }],
    }
    expect(hasQuestionContent({ ...text, fields: { q: 'Welche Stufen?' } }, withField)).toBe(true)
    expect(hasQuestionContent(image('i'), titleAnswer)).toBe(true)
  })
})
