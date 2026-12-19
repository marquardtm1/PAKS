import { describe, expect, it } from 'vitest'
import type { Case, LearningState } from '@/lib/types'
import { createCase } from '@/lib/case'
import { DEFAULT_SETTINGS, createEmptySnapshot } from '@/lib/persistence/format'
import { dayStart } from './clock'
import { dueAt, isDue, type BoxConfig } from './leitner'
import {
  answer,
  canAnswer,
  canUndo,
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
const BOXES: BoxConfig = { boxDays: [1, 2, 4, 8, 16], onFail: 'first' }
const DUE: SessionConfig = { mode: 'due', task: 'selfRating', reveal: 'immediate', boxes: BOXES }
const FREE: SessionConfig = { mode: 'all', task: 'selfRating', reveal: 'immediate', boxes: BOXES }
const DAY = 86_400_000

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
    /** 1 = nicht gewusst, 2 = gewusst (wie die Tasten). */
    rate(key: 1 | 2) {
      apply(answer(s, task, { passed: key === 2 }, learning, (id) => cases.get(id), now))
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
    d.rate(2) // vor dem Aufdecken: wirkungslos
    expect(d.s.answers).toHaveLength(0)
    d.reveal()
    expect(d.s.phase).toBe('answer')
    d.rate(2)
    expect(currentCaseId(d.s)).toBe('b')
    expect(d.s.phase).toBe('question')
    d.reveal()
    d.rate(2)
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
    d.rate(2)
    d.tick(1500)
    d.reveal()
    d.rate(2)
    expect(d.s.answers.map((a) => a.durationMs)).toEqual([5000, 1500])
    expect(d.learning.a.reviews[0]).toMatchObject({ task: 'selfRating', durationMs: 5000 })
  })
})

describe('„Nicht gewusst“ kommt erneut', () => {
  it('hängt den Fall ans Ende, bis er gewusst ist; nur der erste Versuch bestimmt das Fach', () => {
    const d = driver(['a', 'b'])
    d.reveal()
    d.rate(1) // a: nicht gewusst → Fach 1
    expect(d.s.queue).toEqual(['a', 'b', 'a'])
    expect(d.learning.a.box).toBe(1)
    d.reveal()
    d.rate(2) // b: gewusst → Fach 2
    expect(currentCaseId(d.s)).toBe('a')
    d.reveal()
    d.rate(1) // a: nochmals nicht gewusst
    expect(d.s.queue).toEqual(['a', 'b', 'a', 'a'])
    d.reveal()
    d.rate(2) // a: gewusst → fertig, Fach bleibt 1
    expect(d.s.phase).toBe('done')
    expect(d.s.answers.map((x) => [x.caseId, x.attempt, x.scheduled])).toEqual([
      ['a', 1, true],
      ['b', 1, true],
      ['a', 2, false],
      ['a', 3, false],
    ])
    expect(d.learning.a.box).toBe(1)
    expect(d.learning.b.box).toBe(2)
    expect(isDue(d.learning.a, T0, BOXES)).toBe(false)
    expect(dueAt(d.learning.a, BOXES)).toBe(dayStart(T0) + DAY)
    expect(d.learning.a.reviews.map((r) => [r.result, r.scheduled, r.box])).toEqual([
      [1, undefined, 1],
      [1, false, undefined],
      [3, false, undefined],
    ])
  })

  it('gilt auch im freien Üben (ohne die Fächer zu verändern)', () => {
    const d = driver(['a'], FREE)
    d.reveal()
    d.rate(1)
    expect(d.s.queue).toEqual(['a', 'a'])
    d.reveal()
    d.rate(2)
    expect(d.learning.a.box).toBeUndefined()
    expect(d.learning.a.reviews.every((r) => r.scheduled === false)).toBe(true)
  })
})

describe('Wiederholung nicht gewusster Karten wählbar', () => {
  const withRepeat = (repeat: SessionConfig['repeat']): SessionConfig => ({ ...DUE, repeat })
  /** Fall „a“ wird immer wieder nicht gewusst; wie oft kommt er dran? */
  function attemptsOfA(config: SessionConfig, maxSteps = 20): number {
    const d = driver(['a'], config)
    let n = 0
    while (d.s.phase !== 'done' && n < maxSteps) {
      d.reveal()
      d.rate(1)
      n++
    }
    return n
  }

  it('alle nur einmal: nicht gewusst kommt nicht wieder', () => {
    expect(attemptsOfA(withRepeat({ mode: 'none', times: 3 }))).toBe(1)
  })
  it('einmal wiederholen (Vorgabe): zwei Versuche', () => {
    expect(attemptsOfA(withRepeat({ mode: 'once', times: 3 }))).toBe(2)
  })
  it('n-mal wiederholen: 1 + n Versuche', () => {
    expect(attemptsOfA(withRepeat({ mode: 'times', times: 3 }))).toBe(4)
  })
  it('bis gewusst: kein Ende, solange nicht gewusst (auch ohne Angabe)', () => {
    expect(attemptsOfA(withRepeat({ mode: 'until', times: 3 }))).toBe(20)
    expect(attemptsOfA(DUE)).toBe(20)
  })
  it('gewusst in der Wiederholung beendet sie; das Fach bestimmt der erste Versuch', () => {
    const d = driver(['a', 'b'], withRepeat({ mode: 'times', times: 3 }))
    d.reveal()
    d.rate(1) // a nicht gewusst → Fach 1
    d.reveal()
    d.rate(2) // b
    d.reveal()
    d.rate(2) // a gewusst in der Wiederholung
    expect(d.s.phase).toBe('done')
    expect(d.learning.a.box).toBe(1)
  })
  it('Rückgängig zählt die Wiederholung wieder frei', () => {
    const d = driver(['a'], withRepeat({ mode: 'once', times: 3 }))
    d.reveal()
    d.rate(1)
    d.reveal()
    d.rate(1)
    expect(d.s.phase).toBe('done')
    d.undo() // zweite Antwort
    d.undo() // deren Aufdecken
    d.undo() // erste Antwort
    expect(d.s.queue).toEqual(['a'])
    d.reveal()
    d.rate(1)
    expect(d.s.queue).toEqual(['a', 'a'])
  })
})

describe('Fächer je Modus', () => {
  it('geplantes Üben: neue Karte gewusst → Fach 2, in zwei Tagen fällig', () => {
    const d = driver(['a'])
    d.reveal()
    d.rate(2)
    expect(d.learning.a.box).toBe(2)
    expect(dueAt(d.learning.a, BOXES)).toBe(dayStart(T0) + 2 * DAY)
    expect(d.s.answers[0]).toMatchObject({ scheduled: true, boxBefore: null, boxAfter: 2 })
  })

  it('freies Üben protokolliert nur', () => {
    const d = driver(['a'], FREE)
    d.reveal()
    d.rate(2)
    expect(d.learning.a.box).toBeUndefined()
    expect(d.s.answers[0]).toMatchObject({ scheduled: false, boxBefore: null, boxAfter: null })
  })
})

describe('Rückgängig', () => {
  it('stellt den Lernstand exakt wieder her und führt zurück in die Auflösung', () => {
    const d = driver(['a', 'b'])
    d.reveal()
    d.rate(2)
    const afterA = d.learning.a
    d.reveal()
    d.rate(2)
    d.undo()
    expect(currentCaseId(d.s)).toBe('b')
    expect(d.s.phase).toBe('answer')
    expect(d.learning.b).toBeUndefined() // war vorher neu → Eintrag entfernt
    expect(d.learning.a).toBe(afterA)
    d.undo() // Aufdecken von b
    expect(d.s.phase).toBe('question')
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
    d.rate(2)
    expect(d.s.queue).toEqual(['a', 'b'])
    expect(d.learning.a.box).toBe(2)
  })

  it('funktioniert auch aus der Übersicht heraus', () => {
    const d = driver(['a'])
    d.reveal()
    d.rate(1)
    d.reveal()
    d.rate(2)
    expect(d.s.phase).toBe('done')
    d.undo()
    expect(d.s.phase).toBe('answer')
    expect(d.s.endedAt).toBeUndefined()
    d.undo() // Aufdecken der Wiederholung
    d.undo() // erste Antwort
    d.rate(2)
    expect(d.learning.a.box).toBe(2)
  })

  it('stellt einen schon vorhandenen Lernstand wieder her (nicht nur „neu")', () => {
    const d = driver(['a'])
    d.reveal()
    d.rate(2)
    const first = d.learning.a
    // neue Sitzung am selben Lernstand
    const s2 = startSession(['a'], DUE, selfRatingTask as PracticeTask, T0 + 1000)
    const step = answer(reveal(s2), selfRatingTask, { passed: false }, d.learning, () => image('a'), T0 + 2000)
    expect(step.change!.next!.box).toBe(1) // Fach 2 → zurück in Fach 1
    expect(step.state.answers[0]).toMatchObject({ boxBefore: 2, boxAfter: 1 })
    expect(undo(step.state).change!.next).toBe(first)
  })
})

describe('Rückgängig nimmt auch das Aufdecken zurück', () => {
  it('erst die letzte Bewertung, dann das Aufdecken, dann die Antwort davor', () => {
    const d = driver(['a', 'b'])
    expect(canUndo(d.s)).toBe(false)
    d.reveal()
    d.rate(2) // a gewusst
    d.reveal() // b aufgedeckt
    expect(canUndo(d.s)).toBe(true)
    d.undo()
    expect(currentCaseId(d.s)).toBe('b')
    expect(d.s.phase).toBe('question')
    expect(d.learning.a).toBeDefined()
    d.undo() // Bewertung von a
    expect(currentCaseId(d.s)).toBe('a')
    expect(d.s.phase).toBe('answer')
    expect(d.learning.a).toBeUndefined()
    d.undo() // Aufdecken von a
    expect(d.s.phase).toBe('question')
    expect(canUndo(d.s)).toBe(false)
  })

  it('Aufdecken zurücknehmen lässt die Dauer weiterlaufen', () => {
    const d = driver(['a'])
    d.tick(1000)
    d.reveal()
    d.undo()
    d.tick(1000)
    d.reveal()
    d.rate(2)
    expect(d.s.answers[0].durationMs).toBe(2000)
  })
})

describe('Auflösung am Ende (für künftige Aufgabentypen)', () => {
  const endTask: PracticeTask<{ hit: boolean }> = {
    kind: 'detection',
    revealTimings: ['immediate', 'end'],
    schedules: false,
    outcomes: [
      { key: 'hit', labelKey: 'practice.grade.passed', failed: false, repeat: false },
      { key: 'miss', labelKey: 'practice.grade.failed', failed: true, repeat: false },
    ],
    eligible: () => true,
    evaluate: ({ hit }) => ({ passed: hit, outcome: hit ? 'hit' : 'miss', data: { clicks: [[0.4, 0.5]] } }),
  }

  it('Antwort direkt in der Frage-Phase, kein Aufdecken, Antwortdaten im Verlauf, Plan unverändert', () => {
    const d = driver(['a', 'b'], { mode: 'due', task: 'detection', reveal: 'end', boxes: BOXES }, endTask as PracticeTask)
    expect(canAnswer(d.s)).toBe(true)
    d.reveal() // wirkungslos
    expect(d.s.phase).toBe('question')
    d.raw({ hit: false })
    d.raw({ hit: true })
    expect(d.s.phase).toBe('done')
    expect(d.learning.a.reviews[0]).toMatchObject({ task: 'detection', answer: { clicks: [[0.4, 0.5]] }, scheduled: false })
    expect(d.learning.a.box).toBeUndefined()
    expect(d.summary().byOutcome).toEqual({ hit: 1, miss: 1 })
    expect(d.summary().failedCaseIds).toEqual(['a'])
    d.undo()
    expect(d.s.phase).toBe('question')
  })

  it('Selbstbewertung lehnt „am Ende" ab', () => {
    expect(() =>
      startSession(['a'], { mode: 'due', task: 'selfRating', reveal: 'end', boxes: BOXES }, selfRatingTask as PracticeTask, T0),
    ).toThrow()
  })
})

describe('Abschlussübersicht', () => {
  it('zählt den ersten Versuch je Fall, listet nicht Gewusste, übersprungene und Dauer', () => {
    const d = driver(['a', 'b', 'c', 'd'])
    d.tick(1000)
    d.reveal()
    d.rate(1) // a nicht gewusst
    d.tick(2000)
    d.reveal()
    d.rate(2) // b gewusst
    d.tick(500)
    d.reveal()
    d.rate(2) // c gewusst
    d.finish() // d und die Wiederholung von a nicht mehr
    const sum = d.summary()
    expect(sum).toMatchObject({
      casesAnswered: 3,
      answers: 3,
      casesSkipped: 1,
      byOutcome: { failed: 1, passed: 2 },
      failedCaseIds: ['a'],
      moves: [
        { caseId: 'a', from: null, to: 1 },
        { caseId: 'b', from: null, to: 2 },
        { caseId: 'c', from: null, to: 2 },
      ],
      totalDurationMs: 3500,
    })
  })

  it('ein im zweiten Versuch gewusster Fall bleibt in der Liste „nicht gewusst"', () => {
    const d = driver(['a'])
    d.reveal()
    d.rate(1)
    d.reveal()
    d.rate(2)
    expect(d.summary().failedCaseIds).toEqual(['a'])
    expect(d.summary().byOutcome.passed).toBe(0)
    expect(d.summary().moves).toEqual([{ caseId: 'a', from: null, to: 1 }])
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
