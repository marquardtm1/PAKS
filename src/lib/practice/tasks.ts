/**
 * Aufgabentypen des Übungsmodus. Der Sitzungsablauf (session.ts) kennt nur
 * diese Schnittstelle — ein neuer Typ (später „Detektion") kommt hinzu, ohne
 * den Ablauf umzubauen.
 *
 * Ein Aufgabentyp legt fest:
 *  - welche Fälle er üben kann,
 *  - wann aufgelöst wird (sofort nach jeder Antwort und/oder erst am Ende),
 *  - ob seine Antworten den Karteikasten bestimmen (Fach auf/ab),
 *  - wie aus einer Antwort „gewusst ja/nein“ + Ergebnis-Kategorie werden,
 *  - welche Kategorien es gibt (für die Abschlussübersicht) und welche als
 *    „nicht gewusst" zählen bzw. den Fall in der Sitzung erneut bringen.
 */
import type { Case, FieldDef, Settings, TaskKind } from '@/lib/types'
import type { MessageKey } from '@/i18n/de'
import { isTextCase } from '@/lib/caseMedia'
import { fieldsWithRole, titleRoleOf } from './roles'

/** Wann die Auflösung gezeigt wird. */
export type RevealTiming = 'immediate' | 'end'

/** Eine Ergebnis-Kategorie (z. B. „Gewusst“, später „Treffer“/„Fehlalarm“). */
export interface OutcomeDef {
  key: string
  /** Bezeichnung in der Oberfläche (Sprachdatei). */
  labelKey: MessageKey
  /** Zählt als „nicht gewusst" (Liste in der Abschlussübersicht). */
  failed: boolean
  /** Bringt den Fall in derselben Sitzung erneut. */
  repeat: boolean
}

/** Bewertung einer Antwort durch den Aufgabentyp. */
export interface Evaluation {
  /** Gewusst? Bestimmt das Fach (ein Fach höher bzw. zurück). */
  passed: boolean
  /** Schlüssel einer OutcomeDef. */
  outcome: string
  /** Zu protokollierende Antwortdaten (z. B. Klickpositionen). */
  data?: unknown
}

/** Was ein Aufgabentyp zur Prüfung eines Falls braucht. */
export interface TaskContext {
  fieldDefs: FieldDef[]
  settings: Pick<Settings, 'practiceTitleRoleMedia' | 'practiceTitleRoleText'>
}

export interface PracticeTask<Answer = unknown> {
  kind: TaskKind
  revealTimings: readonly RevealTiming[]
  /** true = Antworten im geplanten Üben bestimmen das Fach im Karteikasten. */
  schedules: boolean
  outcomes: readonly OutcomeDef[]
  eligible(c: Case, ctx: TaskContext): boolean
  evaluate(answer: Answer, c: Case): Evaluation
}

// ── Selbstbewertung ─────────────────────────────────────────────────────────

/** Antwort der Selbstbewertung: gewusst oder nicht. */
export interface SelfRatingAnswer {
  passed: boolean
}

const SELF_RATING_OUTCOMES: readonly OutcomeDef[] = [
  // „Nicht gewusst“ kommt am Ende der Sitzung erneut, bis die Karte gewusst ist.
  { key: 'failed', labelKey: 'practice.grade.failed', failed: true, repeat: true },
  { key: 'passed', labelKey: 'practice.grade.passed', failed: false, repeat: false },
]

/** Hat der Fall etwas, das als Frage gezeigt werden kann? */
export function hasQuestionContent(c: Case, ctx: TaskContext): boolean {
  if (!isTextCase(c)) return true // Bild/Video ist die Frage
  if (titleRoleOf(c, ctx.settings) === 'question' && c.title.trim() !== '') return true
  return fieldsWithRole(c, ctx.fieldDefs, 'question').length > 0
}

export const selfRatingTask: PracticeTask<SelfRatingAnswer> = {
  kind: 'selfRating',
  // Bewertet wird nach dem Aufdecken — eine Auflösung erst am Ende ergibt hier keinen Sinn.
  revealTimings: ['immediate'],
  schedules: true,
  outcomes: SELF_RATING_OUTCOMES,
  eligible: hasQuestionContent,
  evaluate: ({ passed }) => ({ passed, outcome: passed ? 'passed' : 'failed' }),
}

/** Alle verfügbaren Aufgabentypen (später um „detection" ergänzt). */
export const PRACTICE_TASKS: Partial<Record<TaskKind, PracticeTask>> = {
  selfRating: selfRatingTask as PracticeTask,
}

export function outcomeDef(task: PracticeTask, key: string): OutcomeDef | undefined {
  return task.outcomes.find((o) => o.key === key)
}
