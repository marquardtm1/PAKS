/**
 * Wiederholungsplanung: SM-2-Variante mit 4 Stufen (1 Wieder · 2 Schwer ·
 * 3 Gut · 4 Leicht) und Leichtigkeitsfaktor. Reine Funktionen, keine
 * Zufallsstreuung (eindeutig testbar).
 *
 * Neuer Fall (noch nie geplant bewertet):
 *   Wieder → heute erneut (in derselben Sitzung), kein Abstand
 *   Schwer → morgen, Faktor −0,15 · Gut → morgen · Leicht → in 4 Tagen, Faktor +0,15
 * Gelernter Fall (Abstand I, Faktor E):
 *   Wieder → vergessen: heute erneut, danach Abstand 1, Faktor −0,20
 *   Schwer → I×1,2, Faktor −0,15 · Gut → I×E · Leicht → I×E×1,3, Faktor +0,15
 *   (jede höhere Stufe mindestens einen Tag mehr als die niedrigere)
 * Nach „Wieder" am selben Tag: die nächste Bewertung ab „Schwer" plant den Fall
 * für morgen (wieder gelernt); erneut „Wieder" lässt ihn heute fällig.
 *
 * Faktor: Start 2,5, Minimum 1,3. Abstand: ganze Tage, höchstens 3650.
 */
import type { LearningState, ReviewEntry, ReviewResult } from '@/lib/types'
import { addDays, dayStart, sameDay } from './clock'

export const EASE_START = 2.5
export const EASE_MIN = 1.3
export const MAX_INTERVAL_DAYS = 3650
export const NEW_EASY_DAYS = 4

const round = (n: number) => Math.round(n * 100) / 100
const clampEase = (e: number) => Math.max(EASE_MIN, round(e))
const clampDays = (d: number) => Math.min(MAX_INTERVAL_DAYS, Math.max(1, Math.round(d)))

/** Noch nie geplant bewertet (freies Üben zählt nicht)? */
export function isNew(state: LearningState | undefined): boolean {
  return state?.due === undefined
}

/** Heute (oder früher) fällig? Neue Fälle sind nicht „fällig", sondern neu. */
export function isDue(state: LearningState | undefined, now: number): boolean {
  return state?.due !== undefined && state.due <= dayStart(now)
}

/** Geplante Antworten (ohne freies Üben). */
function scheduledReviews(state: LearningState | undefined): ReviewEntry[] {
  return (state?.reviews ?? []).filter((r) => r.scheduled !== false)
}

/** Wurde der Fall heute geplant mit „Wieder" bewertet und seitdem nicht wieder gelernt? */
function relearningToday(state: LearningState | undefined, now: number): boolean {
  const last = scheduledReviews(state).at(-1)
  return !!last && last.result === 1 && sameDay(last.at, now)
}

/** Tag der ersten geplanten Antwort (= Einführung als neuer Fall), sonst null. */
export function introducedDay(state: LearningState | undefined): number | null {
  const first = scheduledReviews(state)[0]
  return first ? dayStart(first.at) : null
}

/** Neuer Plan nach einer Bewertung (ohne das Protokoll). */
function nextSchedule(
  state: LearningState | undefined,
  grade: ReviewResult,
  now: number,
): Pick<LearningState, 'due' | 'intervalDays' | 'ease' | 'reps' | 'lapses'> {
  const ease = state?.ease ?? EASE_START
  const reps = state?.reps ?? 0
  const lapses = state?.lapses ?? 0
  const today = dayStart(now)

  // Wieder gelernt am selben Tag (nach „Wieder"): ab „Schwer" → morgen.
  if (relearningToday(state, now)) {
    if (grade === 1) return { due: today, intervalDays: state?.intervalDays ?? 0, ease, reps, lapses }
    return { due: addDays(now, 1), intervalDays: 1, ease, reps: reps + 1, lapses }
  }

  if (isNew(state)) {
    switch (grade) {
      case 1:
        return { due: today, intervalDays: 0, ease, reps, lapses }
      case 2:
        return { due: addDays(now, 1), intervalDays: 1, ease: clampEase(ease - 0.15), reps: 1, lapses }
      case 3:
        return { due: addDays(now, 1), intervalDays: 1, ease, reps: 1, lapses }
      case 4:
        return {
          due: addDays(now, NEW_EASY_DAYS),
          intervalDays: NEW_EASY_DAYS,
          ease: clampEase(ease + 0.15),
          reps: 1,
          lapses,
        }
    }
  }

  // Gelernter Fall.
  const interval = Math.max(1, state?.intervalDays ?? 1)
  if (grade === 1) {
    // Vergessen: heute erneut; nach dem Wiederlernen beginnt der Abstand bei 1.
    return { due: today, intervalDays: 1, ease: clampEase(ease - 0.2), reps, lapses: lapses + 1 }
  }
  const hard = clampDays(interval * 1.2)
  const good = clampDays(Math.max(hard + 1, interval * ease))
  const easy = clampDays(Math.max(good + 1, interval * ease * 1.3))
  const [days, nextEase] =
    grade === 2 ? [hard, ease - 0.15] : grade === 3 ? [good, ease] : [easy, ease + 0.15]
  return { due: addDays(now, days), intervalDays: days, ease: clampEase(nextEase), reps: reps + 1, lapses }
}

/**
 * Wendet eine geplante Bewertung an: neuer Plan + Eintrag im Protokoll.
 * `extra` trägt Aufgabentyp, Dauer und Antwortdaten mit.
 */
export function applyGrade(
  state: LearningState | undefined,
  grade: ReviewResult,
  now: number,
  extra: Omit<ReviewEntry, 'at' | 'result' | 'scheduled'> = {},
): LearningState {
  const entry: ReviewEntry = { at: now, result: grade, ...extra }
  return {
    ...state,
    ...nextSchedule(state, grade, now),
    reviews: [...(state?.reviews ?? []), entry],
  }
}

/**
 * Protokolliert eine Antwort ohne den Plan zu verändern (freies Üben,
 * Aufgabentypen ohne Planung wie die Detektion).
 */
export function recordUnscheduled(
  state: LearningState | undefined,
  grade: ReviewResult,
  now: number,
  extra: Omit<ReviewEntry, 'at' | 'result' | 'scheduled'> = {},
): LearningState {
  const entry: ReviewEntry = { at: now, result: grade, ...extra, scheduled: false }
  return { ...state, reviews: [...(state?.reviews ?? []), entry] }
}
