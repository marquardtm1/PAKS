// =============================================================================
// Symbolleiste: was bei welcher Stufe sichtbar bleibt
// =============================================================================
// Die Leiste ist immer einzeilig und fest 56 px hoch (Gruppenüberschrift über
// den Knöpfen; fällt sie weg, bleibt ihr Platz, damit nichts springt). Passt
// der Inhalt nicht, fällt stufenweise weg (freigegebene Skizze 2026-12-18):
//   1. die Auflösung der Wortmarke („Personal Archive & Knowledge System“),
//   2. die Wörter der selteneren Knöpfe je Gruppe (Importieren, Diashow),
//   3. alle Gruppenwörter samt Gruppenüberschriften (nur Symbole mit Tooltip),
//   4. der Knopf „Feedback“ (wandert ins Menü ⚙),
//   5. der Kurztext des Speicherstands („Nur im Browser“, „Synchronisiert“) —
//      bewusst spät, weil er sagt, wo die Daten liegen,
//   6. Pakete sowie Rückgängig/Wiederherstellen (wandern ins Menü „⋯“),
//   7. die Gruppe Lernen (Üben, Diashow) ebenfalls ins „⋯“,
//   8. die Gruppe Fälle (Fall, Importieren, Eingang, Duplikate) ebenfalls ins „⋯“,
//   9. das Beta-Abzeichen (der Hinweis bleibt über ⚙ → Über PAKS erreichbar).
// Sicherung, Konto und ⚙ bleiben immer sichtbar am rechten Rand.
// Welche Stufe gilt, misst die Leiste selbst (AppToolbar): sie beginnt bei
// Stufe 0 und geht so lange eine Stufe weiter, bis der Inhalt hineinpasst.

export interface ToolbarLayout {
  /** Auflösung der Wortmarke neben „PAKS“. */
  showSubtitle: boolean
  /** Wörter der selteneren Knöpfe je Gruppe (Importieren, Diashow). */
  secondaryLabels: boolean
  /** Wörter der Gruppenknöpfe und die Gruppenüberschriften. */
  groupLabels: boolean
  /** „Feedback“ als eigener Knopf (sonst im Menü ⚙). */
  feedbackInline: boolean
  /** Kurztext des Speicherstands am Knopf „Sicherung“. */
  storageLabel: boolean
  /** Pakete und Rückgängig/Wiederherstellen im Menü „⋯“. */
  overflow: boolean
  /** Gruppe Lernen im Menü „⋯“. */
  learnInOverflow: boolean
  /** Gruppe Fälle im Menü „⋯“. */
  casesInOverflow: boolean
  /** Beta-Abzeichen neben der Wortmarke. */
  showBeta: boolean
}

/** Höchste Stufe (alles Wegfallende ist weg). */
export const TOOLBAR_MAX_LEVEL = 9

export function toolbarLayout(level: number): ToolbarLayout {
  return {
    showSubtitle: level < 1,
    secondaryLabels: level < 2,
    groupLabels: level < 3,
    feedbackInline: level < 4,
    storageLabel: level < 5,
    overflow: level >= 6,
    learnInOverflow: level >= 7,
    casesInOverflow: level >= 8,
    showBeta: level < 9,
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
