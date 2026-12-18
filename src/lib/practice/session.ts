/**
 * Sitzungsablauf des Übungsmodus — aufgabenneutral, reine Funktionen.
 *
 * Phasen pro Fall:
 *   Auflösung „sofort": Frage → (aufdecken) → Auflösung → Antwort → nächster Fall
 *   Auflösung „am Ende": Frage → Antwort → nächster Fall; aufgelöst wird in der
 *                         Abschlussübersicht
 * Die Dauer läuft vom Zeigen der Frage bis zur Antwort.
 *
 * Jede Antwort liefert den neuen Lernstand des Falls zurück; der Aufrufer
 * speichert ihn. Die Sitzung merkt sich den vorherigen Lernstand, damit
 * Rückgängig ihn exakt wiederherstellen kann (eigener Verlauf, nicht das
 * globale Strg+Z). Kategorien mit `repeat` (Selbstbewertung: „Nicht gewusst“)
 * hängen den Fall ans Ende der Sitzung — wie oft, bestimmt `config.repeat`
 * (gar nicht · einmal · n-mal · bis gewusst).
 *
 * Karteikasten: nur der ERSTE Versuch eines Falls im geplanten Üben bestimmt
 * sein Fach; Wiederholungen in derselben Sitzung werden nur protokolliert.
 */
import type { LearningState, PracticeRepeat, TaskKind } from '@/lib/types'
import type { Snapshot } from '@/lib/persistence/format'
import type { PracticeMode } from './queue'
import { applyAnswer, boxOf, recordFree, type BoxConfig } from './leitner'
import { outcomeDef, type PracticeTask, type RevealTiming } from './tasks'

export interface SessionConfig {
  mode: PracticeMode
  task: TaskKind
  reveal: RevealTiming
  /** Fächer und Regel bei „Nicht gewusst“ (aus den Einstellungen beim Start). */
  boxes: BoxConfig
  /** Nicht gewusste Karten wiederholen; fehlt = bis gewusst. */
  repeat?: RepeatPolicy
}

/** Wiederholung nicht gewusster Karten in der Sitzung. */
export interface RepeatPolicy {
  mode: PracticeRepeat
  /** Anzahl bei `mode: 'times'`. */
  times: number
}

/** Wie oft ein Fall nach „Nicht gewusst“ höchstens wieder ans Ende kommt. */
export function repeatLimit(policy: RepeatPolicy | undefined): number {
  switch (policy?.mode ?? 'until') {
    case 'none':
      return 0
    case 'once':
      return 1
    case 'times':
      return Math.max(1, policy?.times ?? 1)
    case 'until':
      return Infinity
  }
}

/**
 * Käme der aktuelle Fall nach einer Antwort mit Wiederholung (`repeat`) noch
 * einmal dran? (Für die Beschriftung der Knöpfe.)
 */
export function willRequeue(s: SessionState, caseId: string): boolean {
  const done = s.answers.filter((a) => a.caseId === caseId && a.requeued).length
  return done < repeatLimit(s.config.repeat)
}

export type SessionPhase = 'question' | 'answer' | 'done'

/** Eine gegebene Antwort. */
export interface SessionAnswer {
  caseId: string
  /** Position in der Sitzungsliste. */
  pos: number
  /** 1 = erster Versuch in dieser Sitzung, 2 = nach „Nicht gewusst“ erneut usw. */
  attempt: number
  outcome: string
  passed: boolean
  durationMs: number
  at: number
  /** Hat diese Antwort das Fach bestimmt? */
  scheduled: boolean
  /** Fach vor und nach der Antwort (null = neue Karte); nur wenn `scheduled`. */
  boxBefore: number | null
  boxAfter: number | null
  /** Wurde der Fall dadurch erneut ans Ende gehängt? */
  requeued: boolean
  /** Zeitpunkt, zu dem die Frage gezeigt wurde (für Rückgängig). */
  shownAt: number
  /** Lernstand vor dieser Antwort (für Rückgängig). */
  previous: LearningState | undefined
}

export interface SessionState {
  config: SessionConfig
  queue: string[]
  pos: number
  phase: SessionPhase
  /** Zeitpunkt, zu dem die aktuelle Frage gezeigt wurde. */
  shownAt: number
  answers: SessionAnswer[]
  startedAt: number
  endedAt?: number
}

/** Ergebnis einer Aktion, die den Lernstand eines Falls ändert. */
export interface LearningChange {
  caseId: string
  /** Neuer Lernstand; undefined = Eintrag entfernen. */
  next: LearningState | undefined
}

export interface Step {
  state: SessionState
  change?: LearningChange
}

export function startSession(
  queue: string[],
  config: SessionConfig,
  task: PracticeTask,
  now: number,
): SessionState {
  if (!task.revealTimings.includes(config.reveal)) {
    throw new Error(`Aufgabentyp ${task.kind} unterstützt Auflösung „${config.reveal}" nicht.`)
  }
  return {
    config,
    queue: [...queue],
    pos: 0,
    phase: queue.length === 0 ? 'done' : 'question',
    shownAt: now,
    answers: [],
    startedAt: now,
    endedAt: queue.length === 0 ? now : undefined,
  }
}

/** Aktueller Fall (oder null am Ende). */
export function currentCaseId(s: SessionState): string | null {
  return s.phase === 'done' ? null : (s.queue[s.pos] ?? null)
}

/** Aufdecken (nur bei Auflösung „sofort", nur in der Frage-Phase). */
export function reveal(s: SessionState): SessionState {
  if (s.phase !== 'question' || s.config.reveal !== 'immediate') return s
  return { ...s, phase: 'answer' }
}

/** Darf jetzt geantwortet werden? */
export function canAnswer(s: SessionState): boolean {
  return s.config.reveal === 'immediate' ? s.phase === 'answer' : s.phase === 'question'
}

/**
 * Antwort geben. Liefert den neuen Sitzungszustand und den neuen Lernstand des
 * Falls. Ungültig (falsche Phase) → unverändert, ohne Änderung.
 */
export function answer<A>(
  s: SessionState,
  task: PracticeTask<A>,
  input: A,
  learning: Record<string, LearningState>,
  caseOf: (id: string) => Parameters<PracticeTask<A>['evaluate']>[1] | undefined,
  now: number,
): Step {
  const caseId = currentCaseId(s)
  if (!caseId || !canAnswer(s)) return { state: s }
  const c = caseOf(caseId)
  if (!c) return { state: s }

  const evaluation = task.evaluate(input, c)
  const def = outcomeDef(task, evaluation.outcome)
  const previous = learning[caseId]
  const attempt = s.answers.filter((a) => a.caseId === caseId).length + 1
  const scheduled = s.config.mode === 'due' && task.schedules && attempt === 1
  const durationMs = Math.max(0, now - s.shownAt)
  const extra = {
    task: task.kind,
    durationMs,
    ...(evaluation.data !== undefined ? { answer: evaluation.data } : {}),
  }
  const cfg = s.config.boxes
  const next = scheduled
    ? applyAnswer(previous, evaluation.passed, now, cfg, extra)
    : recordFree(previous, evaluation.passed, now, extra)

  const requeued = !!def?.repeat && willRequeue(s, caseId)
  const queue = requeued ? [...s.queue, caseId] : s.queue
  const record: SessionAnswer = {
    caseId,
    pos: s.pos,
    attempt,
    outcome: evaluation.outcome,
    passed: evaluation.passed,
    durationMs,
    at: now,
    scheduled,
    boxBefore: scheduled ? boxOf(previous, cfg) : null,
    boxAfter: scheduled ? boxOf(next, cfg) : null,
    requeued,
    shownAt: s.shownAt,
    previous,
  }
  const atEnd = s.pos + 1 >= queue.length
  return {
    state: {
      ...s,
      queue,
      answers: [...s.answers, record],
      pos: atEnd ? s.pos : s.pos + 1,
      phase: atEnd ? 'done' : 'question',
      shownAt: now,
      endedAt: atEnd ? now : undefined,
    },
    change: { caseId, next },
  }
}

/** Gibt es etwas zurückzunehmen (Aufdecken oder eine Antwort)? */
export function canUndo(s: SessionState): boolean {
  return isRevealed(s) || s.answers.length > 0
}

/** Ist die aktuelle Karte aufgedeckt, aber noch nicht bewertet? */
function isRevealed(s: SessionState): boolean {
  return s.phase === 'answer' && s.config.reveal === 'immediate'
}

/**
 * Rückgängig in der Sitzung, Schritt für Schritt: ist die aktuelle Karte
 * aufgedeckt, aber noch nicht bewertet, zuerst das Aufdecken (zurück in die
 * Frage; die Dauer läuft weiter). Sonst die letzte Antwort: Lernstand
 * wiederherstellen, ggf. die erneute Einreihung entfernen und zurück zu
 * diesem Fall (in die Auflösung bzw. bei Auflösung „am Ende" in die Frage) —
 * das nächste Rückgängig nimmt dann dessen Aufdecken zurück. Funktioniert
 * auch aus der Übersicht heraus.
 */
export function undo(s: SessionState): Step {
  if (isRevealed(s)) return { state: { ...s, phase: 'question' } }
  const last = s.answers.at(-1)
  if (!last) return { state: s }
  const queue = last.requeued ? s.queue.slice(0, -1) : s.queue
  return {
    state: {
      ...s,
      queue,
      answers: s.answers.slice(0, -1),
      pos: last.pos,
      phase: s.config.reveal === 'immediate' ? 'answer' : 'question',
      shownAt: last.shownAt,
      endedAt: undefined,
    },
    change: { caseId: last.caseId, next: last.previous },
  }
}

/** Sitzung vorzeitig beenden (Esc) → Abschlussübersicht. */
export function finish(s: SessionState, now: number): SessionState {
  if (s.phase === 'done') return s
  return { ...s, phase: 'done', endedAt: now }
}

/** Lernstand eines Falls im Snapshot setzen bzw. entfernen. */
export function withLearning(snapshot: Snapshot, change: LearningChange): Snapshot {
  const learning = { ...snapshot.learning }
  if (change.next) learning[change.caseId] = change.next
  else delete learning[change.caseId]
  return { ...snapshot, learning }
}

// ── Abschlussübersicht ──────────────────────────────────────────────────────

export interface SessionSummary {
  /** Verschiedene Fälle, die beantwortet wurden. */
  casesAnswered: number
  /** Alle Antworten (inkl. Wiederholungen nach „Wieder"). */
  answers: number
  /** Fälle, die nicht mehr drankamen (vorzeitig beendet). */
  casesSkipped: number
  /** Anzahl je Kategorie — gezählt wird der ERSTE Versuch jedes Falls. */
  byOutcome: Record<string, number>
  /** Im ersten Versuch nicht gewusste Fälle, in Reihenfolge. */
  failedCaseIds: string[]
  /** Fachwechsel des ersten Versuchs (nur geplantes Üben), in Reihenfolge. */
  moves: BoxMove[]
  /** Summe der Antwortdauern. */
  totalDurationMs: number
  startedAt: number
  endedAt: number
}

/** Fachwechsel einer Karte in dieser Sitzung. */
export interface BoxMove {
  caseId: string
  /** null = war neu. */
  from: number | null
  to: number
}

export function summarize(s: SessionState, task: PracticeTask, now: number): SessionSummary {
  const byOutcome: Record<string, number> = Object.fromEntries(task.outcomes.map((o) => [o.key, 0]))
  const failedCaseIds: string[] = []
  const moves: BoxMove[] = []
  const answered = new Set<string>()
  for (const a of s.answers) {
    if (a.attempt !== 1) continue
    answered.add(a.caseId)
    if (a.scheduled && a.boxAfter !== null) moves.push({ caseId: a.caseId, from: a.boxBefore, to: a.boxAfter })
    byOutcome[a.outcome] = (byOutcome[a.outcome] ?? 0) + 1
    if (outcomeDef(task, a.outcome)?.failed) failedCaseIds.push(a.caseId)
  }
  const queued = new Set(s.queue)
  return {
    casesAnswered: answered.size,
    answers: s.answers.length,
    casesSkipped: [...queued].filter((id) => !answered.has(id)).length,
    byOutcome,
    failedCaseIds,
    moves,
    totalDurationMs: s.answers.reduce((sum, a) => sum + a.durationMs, 0),
    startedAt: s.startedAt,
    endedAt: s.endedAt ?? now,
  }
}
