// =============================================================================
// Symbolleiste: was bei welcher Stufe sichtbar bleibt
// =============================================================================
// Die Leiste bleibt immer einzeilig. Passt sie nicht, fällt stufenweise weg:
//   1. die Auflösung der Wortmarke („Personal Archive & Knowledge System“),
//   2. die Wörter an den Gruppenknöpfen (dann nur Symbole mit Tooltip),
//   3. der Knopf „Feedback“ (wandert ins Menü ⚙),
//   4. der Kurztext des Speicherstands („Nur im Browser“, „Synchronisiert“) —
//      bewusst spät, weil er sagt, wo die Daten liegen,
//   5. Pakete sowie Rückgängig/Wiederherstellen (wandern ins Menü „⋯“).
// Welche Stufe gilt, misst die Leiste selbst (AppToolbar): sie beginnt bei
// Stufe 0 und geht so lange eine Stufe weiter, bis der Inhalt hineinpasst.
// Feste Breiten taugten nicht: Zähler, Kontoknopf und Sprache ändern die
// Breite, und die Leiste lief über, bevor die nächste Stufe griff.

export interface ToolbarLayout {
  /** Auflösung der Wortmarke neben „PAKS“. */
  showSubtitle: boolean
  /** Wörter an den Gruppenknöpfen. */
  groupLabels: boolean
  /** „Feedback“ als eigener Knopf (sonst im Menü ⚙). */
  feedbackInline: boolean
  /** Kurztext des Speicherstands am Knopf „Sicherung“. */
  storageLabel: boolean
  /** Pakete und Rückgängig/Wiederherstellen im Menü „⋯“. */
  overflow: boolean
}

/** Höchste Stufe (alles Wegfallende ist weg). */
export const TOOLBAR_MAX_LEVEL = 5

export function toolbarLayout(level: number): ToolbarLayout {
  return {
    showSubtitle: level < 1,
    groupLabels: level < 2,
    feedbackInline: level < 3,
    storageLabel: level < 4,
    overflow: level >= 5,
  }
}

/**
 * Nächste Stufe nach einer Messung: passt der Inhalt nicht, eine Stufe weiter
 * (höchstens bis zur letzten), sonst bleibt es.
 */
export function nextToolbarLevel(level: number, contentWidth: number, available: number): number {
  if (contentWidth <= available) return level
  return Math.min(level + 1, TOOLBAR_MAX_LEVEL)
}
