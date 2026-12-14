/**
 * Sitzungsliste: welche Fälle in welcher Reihenfolge geübt werden.
 *
 *  - Geplant („fällige Fälle"): alle fälligen Fälle (am längsten überfällige
 *    zuerst, innerhalb desselben Tags gemischt) plus neue Fälle bis zur
 *    Tagesgrenze. Neue Fälle werden ZUFÄLLIG gewählt und zufällig über die
 *    fälligen verteilt (kein Block am Ende) — Fälle aus demselben Import kommen
 *    so nicht geballt, durchmischtes Üben trainiert die Unterscheidung.
 *  - Frei („alle aus der Auswahl"): alle Fälle der Auswahl, wahlweise gemischt.
 *
 * Zufall ist injizierbar (`random`), damit Tests eindeutig sind.
 */
import type { Case, LearningState } from '@/lib/types'
import { dayStart } from './clock'
import { introducedDay, isDue, isNew } from './scheduler'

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

/**
 * Zufälliges Verzahnen zweier Listen: die Reihenfolge innerhalb jeder Liste
 * bleibt, die Positionen von `b` verteilen sich gleichmäßig zufällig über das
 * Ergebnis.
 */
export function interleave<T>(a: readonly T[], b: readonly T[], random: Random): T[] {
  const out: T[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    const leftA = a.length - i
    const leftB = b.length - j
    if (leftB === 0 || (leftA > 0 && random() < leftA / (leftA + leftB))) out.push(a[i++])
    else out.push(b[j++])
  }
  return out
}

/** Wie viele neue Fälle wurden heute schon eingeführt (über den ganzen Bestand)? */
export function introducedToday(learning: Learning, now: number): number {
  const today = dayStart(now)
  let count = 0
  for (const state of Object.values(learning)) if (introducedDay(state) === today) count++
  return count
}

/** Zähler für die Anzeige („12 fällig · 5 neu"). */
export interface DueCounts {
  /** Heute fällige, bereits gelernte Fälle in der Auswahl. */
  due: number
  /** Neue Fälle, die heute noch dazukommen (Tagesgrenze berücksichtigt). */
  newToday: number
  /** Alle noch nie geplant geübten Fälle in der Auswahl. */
  newTotal: number
}

export function dueCounts(
  cases: readonly Case[],
  learning: Learning,
  now: number,
  newPerDay: number,
): DueCounts {
  let due = 0
  let newTotal = 0
  for (const c of cases) {
    const state = learning[c.id]
    if (isDue(state, now)) due++
    else if (isNew(state)) newTotal++
  }
  const remaining = Math.max(0, newPerDay - introducedToday(learning, now))
  return { due, newToday: Math.min(newTotal, remaining), newTotal }
}

export interface QueueOptions {
  mode: PracticeMode
  now: number
  newPerDay: number
  /** Nur „all": mischen (true) oder Reihenfolge der Auswahl (false). */
  shuffle?: boolean
  random?: Random
}

/** Fall-IDs der Sitzung in Übungsreihenfolge. */
export function buildQueue(
  cases: readonly Case[],
  learning: Learning,
  { mode, now, newPerDay, shuffle = true, random = Math.random }: QueueOptions,
): string[] {
  if (mode === 'all') {
    const ids = cases.map((c) => c.id)
    return shuffle ? shuffled(ids, random) : ids
  }

  // Fällige: nach Fälligkeitstag aufsteigend, innerhalb eines Tags gemischt.
  const byDay = new Map<number, string[]>()
  const fresh: string[] = []
  for (const c of cases) {
    const state = learning[c.id]
    if (isDue(state, now)) {
      const day = state!.due!
      byDay.set(day, [...(byDay.get(day) ?? []), c.id])
    } else if (isNew(state)) {
      fresh.push(c.id)
    }
  }
  const due = [...byDay.keys()].sort((x, y) => x - y).flatMap((day) => shuffled(byDay.get(day)!, random))

  const remaining = Math.max(0, newPerDay - introducedToday(learning, now))
  const chosen = shuffled(fresh, random).slice(0, remaining)
  return interleave(due, chosen, random)
}
