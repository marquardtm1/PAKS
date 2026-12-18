/**
 * Einstellungen der Diashow (#36): Prüfung der gespeicherten Werte und
 * Übernahme der Werte der früheren Diashow. Rein, getestet.
 *
 * Früher: `slideshowMetaHidden` (Infos verborgen) und `slideshowAutoDrill`
 * (Timer deckt auf) — sie gehen in `slideshowReveal` / `slideshowRevealAt` auf.
 * `slideshowIntervalSec` bleibt und heißt in der Oberfläche „Dauer je Fall“.
 */

export type SlideshowOrderMode = 'grid' | 'shuffle'
/** „Erst Bild, dann aufdecken“ oder „Alles sofort“. */
export type SlideshowReveal = 'twoPhase' | 'immediate'
/** Aufdecken nach diesem Anteil der Dauer — oder nur per Taste. */
export type SlideshowRevealAt = number | 'manual'
/** Film eines Stapels: Schleife oder hin und zurück. */
export type CineMode = 'loop' | 'bounce'
/** Stapel und Zeit: einmal durchlaufen (Film bestimmt die Mindestdauer) oder Dauer gilt. */
export type StackTiming = 'onePass' | 'duration'

export interface SlideshowSettings {
  /** Dauer je Fall in Sekunden. */
  slideshowIntervalSec: number
  slideshowOrder: SlideshowOrderMode
  /** Automatisch weiter (true) oder nur per Taste. */
  slideshowAuto: boolean
  slideshowReveal: SlideshowReveal
  slideshowRevealAt: SlideshowRevealAt
  /** Restzeit zeigen. */
  slideshowTimer: boolean
  /** Stapel als Film abspielen (sonst Vorschau-Schicht stehen lassen). */
  slideshowCine: boolean
  slideshowCineFps: number
  slideshowCineMode: CineMode
  slideshowStackTiming: StackTiming
  /** Im Vollbild starten (sonst im Fenster; F schaltet trotzdem um). */
  slideshowFullscreen: boolean
}

export const DURATION_RANGE = { min: 3, max: 120 } as const
export const CINE_FPS_RANGE = { min: 5, max: 20 } as const
/** Wählbare Aufdeck-Zeitpunkte (Anteil der Dauer). */
export const REVEAL_AT_CHOICES = [0.25, 0.5, 0.75] as const

export const DEFAULT_SLIDESHOW_SETTINGS: SlideshowSettings = {
  slideshowIntervalSec: 20,
  slideshowOrder: 'grid',
  slideshowAuto: true,
  slideshowReveal: 'twoPhase',
  slideshowRevealAt: 0.5,
  slideshowTimer: true,
  slideshowCine: true,
  slideshowCineFps: 10,
  slideshowCineMode: 'loop',
  slideshowStackTiming: 'onePass',
  slideshowFullscreen: true,
}

const intIn = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback

/** Gespeicherte Werte prüfen; fehlende neue Werte aus den alten ableiten. */
export function normalizeSlideshowSettings(raw: Record<string, unknown>): SlideshowSettings {
  const d = DEFAULT_SLIDESHOW_SETTINGS
  const reveal: SlideshowReveal =
    raw.slideshowReveal === 'twoPhase' || raw.slideshowReveal === 'immediate'
      ? raw.slideshowReveal
      : typeof raw.slideshowMetaHidden === 'boolean'
        ? raw.slideshowMetaHidden
          ? 'twoPhase'
          : 'immediate'
        : d.slideshowReveal
  const revealAt: SlideshowRevealAt =
    raw.slideshowRevealAt === 'manual' ||
    (REVEAL_AT_CHOICES as readonly unknown[]).includes(raw.slideshowRevealAt)
      ? (raw.slideshowRevealAt as SlideshowRevealAt)
      : raw.slideshowAutoDrill === false
        ? 'manual'
        : d.slideshowRevealAt
  return {
    slideshowIntervalSec: intIn(raw.slideshowIntervalSec, DURATION_RANGE.min, DURATION_RANGE.max, d.slideshowIntervalSec),
    slideshowOrder: raw.slideshowOrder === 'shuffle' ? 'shuffle' : 'grid',
    slideshowAuto: typeof raw.slideshowAuto === 'boolean' ? raw.slideshowAuto : d.slideshowAuto,
    slideshowReveal: reveal,
    slideshowRevealAt: revealAt,
    slideshowTimer: typeof raw.slideshowTimer === 'boolean' ? raw.slideshowTimer : d.slideshowTimer,
    slideshowCine: typeof raw.slideshowCine === 'boolean' ? raw.slideshowCine : d.slideshowCine,
    slideshowCineFps: intIn(raw.slideshowCineFps, CINE_FPS_RANGE.min, CINE_FPS_RANGE.max, d.slideshowCineFps),
    slideshowCineMode: raw.slideshowCineMode === 'bounce' ? 'bounce' : 'loop',
    slideshowStackTiming: raw.slideshowStackTiming === 'duration' ? 'duration' : 'onePass',
    slideshowFullscreen: typeof raw.slideshowFullscreen === 'boolean' ? raw.slideshowFullscreen : d.slideshowFullscreen,
  }
}
