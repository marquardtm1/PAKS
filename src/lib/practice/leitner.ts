/**
 * Karteikasten (Leitner): Wiederholungsplanung mit Fächern. Reine Funktionen,
 * keine Zufallsstreuung (eindeutig testbar).
 *
 *  - Jede Karte liegt in einem Fach 1 … N; neue Karten in keinem.
 *  - Fällig ist eine Karte ab Tagesbeginn(letzte Wiederholung) + Abstand ihres
 *    Fachs (in Tagen). Berechnet, nicht gespeichert: geänderte Abstände wirken
 *    sofort; weniger Fächer → Karten höherer Fächer zählen als letztes Fach.
 *  - Gewusst → ein Fach höher (im letzten Fach bleibt sie dort); eine neue
 *    Karte kommt gewusst direkt in Fach 2.
 *  - Nicht gewusst → zurück in Fach 1 (Vorgabe) oder ein Fach zurück
 *    (mindestens Fach 1); eine neue Karte kommt in Fach 1.
 *  - Freies Üben protokolliert nur, das Fach bleibt.
 *
 * Der frühere SM-2-Stand wird beim Laden übertragen (migrateLearning): nach
 * dem bisherigen Abstand ins passende Fach, der bisherige Termin bleibt.
 */
import type { LearningState, ReviewEntry, Settings } from '@/lib/types'
import { addDays, dayStart } from './clock'

export type FailRule = 'first' | 'back'

export interface BoxConfig {
  /** Abstand je Fach in Tagen; die Länge ist die Zahl der Fächer. */
  boxDays: readonly number[]
  onFail: FailRule
}

export const DEFAULT_BOX_DAYS: readonly number[] = [1, 2, 4, 8, 16]
export const MIN_BOXES = 3
export const MAX_BOXES = 10
export const MAX_BOX_DAYS = 3650

export function boxConfigOf(settings: Pick<Settings, 'practiceBoxDays' | 'practiceOnFail'>): BoxConfig {
  return { boxDays: settings.practiceBoxDays, onFail: settings.practiceOnFail }
}

/**
 * Gültige Fächer-Abstände? 3–10 Fächer, ganze Tage 1–3650, streng aufsteigend.
 * Liefert die bereinigte Liste oder null.
 */
export function validBoxDays(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length < MIN_BOXES || raw.length > MAX_BOXES) return null
  const days: number[] = []
  for (const d of raw) {
    if (typeof d !== 'number' || !Number.isInteger(d) || d < 1 || d > MAX_BOX_DAYS) return null
    if (days.length > 0 && d <= days[days.length - 1]) return null
    days.push(d)
  }
  return days
}

/** Noch nie geplant geübt? */
export function isNew(state: LearningState | undefined): boolean {
  return state?.box === undefined
}

/** Wirksames Fach (auf die Zahl der Fächer begrenzt) oder null für neue Karten. */
export function boxOf(state: LearningState | undefined, cfg: BoxConfig): number | null {
  if (state?.box === undefined) return null
  return Math.min(Math.max(1, state.box), cfg.boxDays.length)
}

/** Abstand eines Fachs in Tagen. */
export function boxInterval(box: number, cfg: BoxConfig): number {
  return cfg.boxDays[Math.min(Math.max(1, box), cfg.boxDays.length) - 1]
}

/** Fällig ab (Tagesbeginn, Epoch-ms) oder null für neue Karten. */
export function dueAt(state: LearningState | undefined, cfg: BoxConfig): number | null {
  const box = boxOf(state, cfg)
  if (box === null) return null
  return addDays(state!.lastAt ?? 0, boxInterval(box, cfg))
}

/** Heute (oder früher) fällig? Neue Karten sind nicht „fällig“, sondern neu. */
export function isDue(state: LearningState | undefined, now: number, cfg: BoxConfig): boolean {
  const due = dueAt(state, cfg)
  return due !== null && due <= dayStart(now)
}

/** Fach nach einer geplanten Antwort. */
export function nextBox(box: number | null, passed: boolean, cfg: BoxConfig): number {
  const last = cfg.boxDays.length
  if (box === null) return passed ? Math.min(2, last) : 1
  if (passed) return Math.min(box + 1, last)
  return cfg.onFail === 'first' ? 1 : Math.max(1, box - 1)
}

type Extra = Omit<ReviewEntry, 'at' | 'result' | 'scheduled' | 'box'>

/** Geplante Antwort: neues Fach, letzte Wiederholung = jetzt, Eintrag im Verlauf. */
export function applyAnswer(
  state: LearningState | undefined,
  passed: boolean,
  now: number,
  cfg: BoxConfig,
  extra: Extra = {},
): LearningState {
  const box = nextBox(boxOf(state, cfg), passed, cfg)
  const entry: ReviewEntry = { at: now, result: passed ? 3 : 1, ...extra, box }
  return { ...state, box, lastAt: now, reviews: [...(state?.reviews ?? []), entry] }
}

/** Antwort nur protokollieren (freies Üben, Wiederholung in derselben Sitzung). */
export function recordFree(
  state: LearningState | undefined,
  passed: boolean,
  now: number,
  extra: Extra = {},
): LearningState {
  const entry: ReviewEntry = { at: now, result: passed ? 3 : 1, ...extra, scheduled: false }
  return { ...state, reviews: [...(state?.reviews ?? []), entry] }
}

// ── Übertragung des früheren SM-2-Stands ────────────────────────────────────

/**
 * SM-2-Stand → Fach. Nie geplant geübt (kein Termin) bleibt neu. Sonst das
 * höchste Fach, dessen Abstand den bisherigen Abstand nicht übersteigt
 * (Abstand 0 oder 1 → Fach 1). Die letzte Wiederholung wird so gesetzt, dass
 * der bisherige Termin erhalten bleibt — keine Karte wird später fällig als
 * geplant. Bereits übertragene Stände bleiben unverändert.
 */
export function migrateState(state: LearningState, cfg: BoxConfig): LearningState {
  if (state.box !== undefined || state.due === undefined) return state
  const interval = Math.max(0, state.intervalDays ?? 0)
  let box = 1
  cfg.boxDays.forEach((d, i) => {
    if (d <= interval) box = i + 1
  })
  const lastAt = addDays(state.due, -boxInterval(box, cfg))
  return { ...state, box, lastAt }
}

/** Ganzer Lernstand; liefert dasselbe Objekt, wenn nichts zu übertragen war. */
export function migrateLearning(
  learning: Record<string, LearningState>,
  cfg: BoxConfig,
): Record<string, LearningState> {
  let changed = false
  const out: Record<string, LearningState> = {}
  for (const [id, state] of Object.entries(learning)) {
    const next = migrateState(state, cfg)
    if (next !== state) changed = true
    out[id] = next
  }
  return changed ? out : learning
}

/**
 * Zahl der Fächer ändern: weniger → hintere Fächer fallen weg; mehr → jedes neue
 * Fach bekommt den doppelten Abstand des vorigen (immer mindestens einen Tag
 * mehr, höchstens 3650 Tage — ist das erreicht, kommt kein Fach mehr dazu).
 */
export function resizeBoxDays(days: readonly number[], count: number): number[] {
  const n = Math.min(MAX_BOXES, Math.max(MIN_BOXES, Math.round(count)))
  const out = days.slice(0, n)
  while (out.length < n) {
    const prev = out[out.length - 1] ?? 0
    if (prev >= MAX_BOX_DAYS) break
    out.push(Math.min(MAX_BOX_DAYS, Math.max(prev + 1, prev * 2)))
  }
  return out
}

/**
 * Darf der Abstand von Fach `index` (0-basiert) auf `value` gesetzt werden?
 * Ganze Tage 1–3650, größer als das vorige und kleiner als das nächste Fach.
 */
export function canSetBoxDays(days: readonly number[], index: number, value: number): boolean {
  if (!Number.isInteger(value) || value < 1 || value > MAX_BOX_DAYS) return false
  if (index > 0 && value <= days[index - 1]) return false
  if (index < days.length - 1 && value >= days[index + 1]) return false
  return true
}
