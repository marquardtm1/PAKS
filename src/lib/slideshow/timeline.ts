/**
 * Ablauf der Diashow (#36): Zeitplan je Fall und Zustand (Position, Phase,
 * verstrichene Zeit, Pause, Ende). Rein, getestet; die Oberfläche schickt
 * `tick` aus einem Zeitgeber.
 *
 * Zwei Phasen je Fall („Erst Bild, dann aufdecken“): vor dem Aufdecken nur
 * Bild und Frage-Felder, danach Markierungen und Fall-Infos. „Alles sofort“
 * beginnt aufgedeckt.
 */
import type { SlideshowSettings } from './settings'

/** Was die Dauer eines Falls mitbestimmt (Film eines Stapels, Video). */
export interface CaseMedia {
  /** Dauer eines Filmdurchlaufs (Stapel mit „Einmal durchlaufen“), sonst 0. */
  stackPassMs?: number
  /** Länge eines eingebetteten Videos (einmal stumm); unbekannt = 0. */
  videoMs?: number
}

/**
 * Zeitplan eines Falls in ms. `beforeMs` = bis zum Aufdecken (0 = sofort
 * aufgedeckt, null = nur per Taste), `afterMs` = danach bis zum nächsten Fall.
 */
export interface CasePlan {
  beforeMs: number | null
  afterMs: number
}

export function planCase(s: SlideshowSettings, media: CaseMedia = {}): CasePlan {
  const base = s.slideshowIntervalSec * 1000
  const pass = media.stackPassMs ?? 0
  const video = media.videoMs ?? 0
  if (s.slideshowReveal === 'immediate') {
    return { beforeMs: 0, afterMs: Math.max(base, pass, video) }
  }
  // Stapel laufen in beiden Phasen einmal durch (vorher ohne, nachher mit
  // Markierungen); ein Video läuft nur einmal, in der ersten Phase.
  if (s.slideshowRevealAt === 'manual') {
    // Aufdecken per Taste; danach gilt die volle Dauer.
    return { beforeMs: null, afterMs: Math.max(base, pass) }
  }
  const f = s.slideshowRevealAt
  return {
    beforeMs: Math.max(Math.round(base * f), pass, video),
    afterMs: Math.max(Math.round(base * (1 - f)), pass),
  }
}

export interface ShowState {
  /** Position in der Reihenfolge. */
  pos: number
  n: number
  revealed: boolean
  /** Verstrichene Zeit in der aktuellen Phase (ms). */
  elapsedMs: number
  /** Angehalten (Leertaste oder Eingreifen). */
  paused: boolean
  /** Am Ende angekommen (Ende-Bildschirm). */
  finished: boolean
  /** „Alles sofort“: jeder Fall beginnt aufgedeckt. */
  startRevealed: boolean
}

export type ShowAction =
  /** Zeit vergeht (nur automatisch, nicht pausiert). */
  | { type: 'tick'; dt: number; plan: CasePlan }
  | { type: 'reveal' }
  | { type: 'togglePause' }
  /** Selbst eingegriffen (Blättern, Rad, Zoom, Verschieben, Serienwechsel). */
  | { type: 'interact' }
  | { type: 'go'; pos: number }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'restart' }

export function initialShow(n: number, startRevealed: boolean): ShowState {
  return { pos: 0, n, revealed: startRevealed, elapsedMs: 0, paused: false, finished: n === 0, startRevealed }
}

/** Zu einem Fall springen: beginnt in Phase 1, eine Pause ist aufgehoben. */
function goTo(s: ShowState, pos: number): ShowState {
  return {
    ...s,
    pos: Math.min(Math.max(0, pos), Math.max(0, s.n - 1)),
    revealed: s.startRevealed,
    elapsedMs: 0,
    paused: false,
    finished: false,
  }
}

function next(s: ShowState): ShowState {
  if (s.pos + 1 < s.n) return goTo(s, s.pos + 1)
  // Am Ende anhalten (keine Endlosschleife).
  return { ...s, finished: true, paused: false }
}

export function showReducer(s: ShowState, a: ShowAction): ShowState {
  switch (a.type) {
    case 'tick': {
      if (s.paused || s.finished || a.dt <= 0) return s
      let elapsed = s.elapsedMs + a.dt
      let revealed = s.revealed
      if (!revealed) {
        const before = a.plan.beforeMs
        if (before === null || elapsed < before) return { ...s, elapsedMs: elapsed }
        revealed = true
        elapsed -= before
      }
      if (elapsed >= a.plan.afterMs) return next(s)
      return { ...s, revealed, elapsedMs: elapsed }
    }
    case 'reveal':
      if (s.revealed || s.finished) return s
      return { ...s, revealed: true, elapsedMs: 0 }
    case 'togglePause':
      return s.finished ? s : { ...s, paused: !s.paused }
    case 'interact':
      return s.finished || s.paused ? s : { ...s, paused: true }
    case 'go':
      return goTo(s, a.pos)
    case 'next':
      return next(s)
    case 'prev':
      return goTo(s, s.pos - 1)
    case 'restart':
      return goTo(s, 0)
  }
}
