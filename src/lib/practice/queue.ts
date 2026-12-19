/**
 * Sitzungsliste des Karteikastens: welche Karten in welcher Reihenfolge.
 *
 * Auswahl (geplant, „Fällige Karten“):
 *  1. Fällige Karten zuerst — niedrige Fächer zuerst, im selben Fach die am
 *     längsten überfälligen zuerst (bei Gleichstand zufällig). Die wackligen
 *     Karten haben so Vorrang, wenn die Sitzung nicht alle fasst.
 *  2. Neue Karten nur auf freie Plätze, höchstens „neue pro Sitzung“. So wächst
 *     kein Rückstand an. „Alle fälligen“: alle fälligen plus bis zur Grenze neue.
 * Frei („Frei üben“): alle Karten des Umfangs, Fächer bleiben unverändert.
 *
 * Reihenfolge der gewählten Karten:
 *  - gemischt (Vorgabe): zufällig, Fälle aus demselben Import kommen nicht geballt
 *  - wie die Sammlung: in der Reihenfolge der übergebenen Fälle (= Sortierung)
 *  - nach Fach: Fach 1 zuerst (neue Karten mit Fach 1), innerhalb gemischt
 *
 * Zufall ist injizierbar (`random`), damit Tests eindeutig sind.
 */
import type { Case, LearningState, PracticeOrder } from '@/lib/types'
import { boxOf, dueAt, isDue, isNew, type BoxConfig } from './leitner'

export type Random = () => number
export type PracticeMode = 'due' | 'all'

type Learning = Record<string, LearningState>

/** Fisher-Yates, ohne die Eingabe zu verändern. */
export function shuffled<T>(items: readonly T[], random: Random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Verteilung auf die Fächer (für Start-Dialog und Abschlussübersicht). */
export interface BoxStats {
  /** Je Fach (1 … N): Karten insgesamt und davon heute fällig. */
  boxes: { box: number; total: number; due: number }[]
  /** Neue Karten (noch nie geplant geübt). */
  fresh: number
  /** Fällige Karten insgesamt. */
  due: number
}

export function boxStats(cases: readonly Case[], learning: Learning, now: number, cfg: BoxConfig): BoxStats {
  const boxes = cfg.boxDays.map((_, i) => ({ box: i + 1, total: 0, due: 0 }))
  let fresh = 0
  let due = 0
  for (const c of cases) {
    const state = learning[c.id]
    const box = boxOf(state, cfg)
    if (box === null) {
      fresh++
      continue
    }
    boxes[box - 1].total++
    if (isDue(state, now, cfg)) {
      boxes[box - 1].due++
      due++
    }
  }
  return { boxes, fresh, due }
}

/** Sitzungsgröße: Zahl der Karten oder alle fälligen. */
export type SessionSize = number | 'allDue'

/** Zähler „fällig · neu“: neu = neue Karten, die in die nächste Sitzung kämen. */
export interface DueCounts {
  due: number
  /** Neue Karten in der nächsten Sitzung (freie Plätze, Grenze pro Sitzung). */
  newNext: number
  /** Alle neuen Karten im Umfang. */
  newTotal: number
}

/** Freie Plätze für neue Karten. */
function newSlots(dueCount: number, size: SessionSize, newPerSession: number): number {
  const free = size === 'allDue' ? Infinity : Math.max(0, size - dueCount)
  return Math.max(0, Math.min(newPerSession, free))
}

export function dueCounts(
  cases: readonly Case[],
  learning: Learning,
  now: number,
  cfg: BoxConfig,
  size: SessionSize,
  newPerSession: number,
): DueCounts {
  const { due, fresh } = boxStats(cases, learning, now, cfg)
  return { due, newNext: Math.min(fresh, newSlots(due, size, newPerSession)), newTotal: fresh }
}

export interface QueueOptions {
  mode: PracticeMode
  now: number
  cfg: BoxConfig
  /** Karten pro Sitzung oder (nur geplant) alle fälligen. */
  size: SessionSize
  newPerSession: number
  order: PracticeOrder
  random?: Random
}

/** Fach zum Sortieren „nach Fach“: neue Karten zählen wie Fach 1. */
const sortBox = (learning: Learning, id: string, cfg: BoxConfig) => boxOf(learning[id], cfg) ?? 1

/** Gewählte Karten in die eingestellte Reihenfolge bringen. */
function arrange(
  ids: readonly string[],
  cases: readonly Case[],
  learning: Learning,
  cfg: BoxConfig,
  order: PracticeOrder,
  random: Random,
): string[] {
  if (order === 'sorted') {
    const pos = new Map(cases.map((c, i) => [c.id, i]))
    return [...ids].sort((a, b) => pos.get(a)! - pos.get(b)!)
  }
  const mixed = shuffled(ids, random)
  if (order === 'mixed') return mixed
  // Nach Fach: stabil sortieren nach gemischter Eingabe → innerhalb gemischt.
  return mixed.sort((a, b) => sortBox(learning, a, cfg) - sortBox(learning, b, cfg))
}

/** Fall-IDs der Sitzung in Übungsreihenfolge. `cases` in Sammlungs-Reihenfolge. */
export function buildQueue(
  cases: readonly Case[],
  learning: Learning,
  { mode, now, cfg, size, newPerSession, order, random = Math.random }: QueueOptions,
): string[] {
  if (mode === 'all') {
    // Frei üben: Auswahl nach der Reihenfolge, dann die Sitzungsgröße.
    const ordered = arrange(
      cases.map((c) => c.id),
      cases,
      learning,
      cfg,
      order,
      random,
    )
    return size === 'allDue' ? ordered : ordered.slice(0, Math.max(0, size))
  }

  const due: string[] = []
  const fresh: string[] = []
  for (const c of cases) {
    const state = learning[c.id]
    if (isDue(state, now, cfg)) due.push(c.id)
    else if (isNew(state)) fresh.push(c.id)
  }
  // Vorrang: niedriges Fach, dann am längsten überfällig; Gleichstand zufällig.
  const prioritized = shuffled(due, random).sort(
    (a, b) =>
      sortBox(learning, a, cfg) - sortBox(learning, b, cfg) ||
      dueAt(learning[a], cfg)! - dueAt(learning[b], cfg)!,
  )
  const takenDue = size === 'allDue' ? prioritized : prioritized.slice(0, Math.max(0, size))
  const slots = newSlots(takenDue.length, size, newPerSession)
  // Neue Karten: bei „wie die Sammlung“ die ersten, sonst zufällig gewählt.
  const freshPool = order === 'sorted' ? fresh : shuffled(fresh, random)
  const takenNew = freshPool.slice(0, slots)
  return arrange([...takenDue, ...takenNew], cases, learning, cfg, order, random)
}
