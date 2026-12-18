/**
 * Fortschrittsbalken über die ganze Diashow (#36), wie bei einem Video: ein
 * Abschnitt je Fall; der aktuelle füllt sich und trägt bis zum Aufdecken den
 * Teilstrich. Rein, getestet.
 */
import type { CasePlan, ShowState } from './timeline'

export interface ProgressView {
  /** Füllstand des aktuellen Abschnitts 0..1 (null = nur Position, z. B. „Nur per Taste“). */
  fill: number | null
  /** Teilstrich (Aufdecken) im aktuellen Abschnitt 0..1, nur vor dem Aufdecken. */
  revealMark: number | null
  /** Restzeit bis zum nächsten Fall (ms); null = unbestimmt. */
  remainingMs: number | null
}

export function progressView(s: ShowState, plan: CasePlan, auto: boolean): ProgressView {
  if (!auto || s.finished) return { fill: null, revealMark: null, remainingMs: null }
  const before = plan.beforeMs
  if (!s.revealed) {
    // Aufdecken nur per Taste: Dauer bis dahin offen.
    if (before === null) return { fill: 0, revealMark: null, remainingMs: null }
    const total = before + plan.afterMs
    return {
      fill: clamp01(s.elapsedMs / total),
      revealMark: before > 0 ? before / total : null,
      remainingMs: Math.max(0, total - s.elapsedMs),
    }
  }
  const done = (before ?? 0) + s.elapsedMs
  const total = (before ?? 0) + plan.afterMs
  return { fill: clamp01(done / total), revealMark: null, remainingMs: Math.max(0, total - done) }
}

/** Abschnitt (Fall) unter einer Stelle 0..1 des Balkens. */
export function segmentAt(x: number, n: number): number {
  if (n <= 0) return 0
  return Math.min(n - 1, Math.max(0, Math.floor(x * n)))
}

/** Restzeit als „0:08“ bzw. „1:05“ (aufgerundet auf ganze Sekunden). */
export function formatRemaining(ms: number): string {
  const sec = Math.ceil(Math.max(0, ms) / 1000)
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
