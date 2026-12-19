/**
 * Film (Cine) eines Stapels in der Diashow (#36): welche Schicht zu welcher
 * Zeit. Ein Durchlauf ist bei „Schleife“ 0 … n−1, bei „hin und zurück“
 * 0 … n−1 … 0. Rein, getestet.
 */
import type { CineMode } from './settings'

/** Bilder eines Durchlaufs. */
export function cinePassFrames(count: number, mode: CineMode): number {
  if (count <= 1) return 1
  return mode === 'bounce' ? 2 * count - 1 : count
}

/** Dauer eines Durchlaufs in ms. */
export function cinePassMs(count: number, fps: number, mode: CineMode): number {
  return Math.round((cinePassFrames(count, mode) * 1000) / Math.max(1, fps))
}

/**
 * Schicht zur Zeit `elapsedMs` seit Filmbeginn. `repeat` = endlos (Schleife
 * bzw. hin und zurück); sonst bleibt der Film am Ende des Durchlaufs stehen.
 */
export function cineFrame(elapsedMs: number, count: number, fps: number, mode: CineMode, repeat: boolean): number {
  if (count <= 1) return 0
  let step = Math.max(0, Math.floor((elapsedMs * fps) / 1000))
  if (!repeat) step = Math.min(step, cinePassFrames(count, mode) - 1)
  if (mode === 'loop') return step % count
  const period = 2 * count - 2
  const k = step % period
  return k < count ? k : period - k
}

/**
 * Filmzeit beim Fortsetzen: zeigt der Stapel noch die Schicht des Films,
 * läuft er unverändert weiter (Richtung bei „hin und zurück“ bleibt); wurde
 * inzwischen von Hand geblättert, geht es ab der gezeigten Schicht vorwärts.
 */
export function cineResumeMs(elapsedMs: number, current: number, count: number, fps: number, mode: CineMode): number {
  if (cineFrame(elapsedMs, count, fps, mode, true) === current) return elapsedMs
  // Mitte des Bildes, damit Rundung nicht eine Schicht zurückspringt.
  return ((current + 0.5) * 1000) / Math.max(1, fps)
}
