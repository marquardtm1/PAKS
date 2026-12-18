/**
 * Welche Fälle die Diashow zeigt (#36) und in welcher Reihenfolge. Rein, getestet.
 * Gezeigt werden Bilder, Stapel und eingebettete Videos; Textfälle und
 * Fälle nur mit Pfad-Videos werden übersprungen.
 */
import type { Case, MediaItem } from '@/lib/types'
import type { SlideshowOrderMode } from './settings'

const SHOWABLE = new Set<MediaItem['kind']>(['image', 'stack', 'video'])

/** Erste zeigbare Serie eines Falls (−1 = keine). */
export function firstShowableSeries(c: Case): number {
  return c.items.findIndex((it) => SHOWABLE.has(it.kind))
}

/** Fälle für die Diashow und Zahl der übersprungenen. */
export function slideshowCases(cases: Case[]): { shown: Case[]; skipped: number } {
  const shown = cases.filter((c) => firstShowableSeries(c) >= 0)
  return { shown, skipped: cases.length - shown.length }
}

/** Reihenfolge als Liste von Indizes: wie die Sammlung oder gemischt (Fisher-Yates). */
export function buildOrder(mode: SlideshowOrderMode, n: number, random: () => number = Math.random): number[] {
  const ids = Array.from({ length: n }, (_, i) => i)
  if (mode !== 'shuffle') return ids
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  return ids
}
