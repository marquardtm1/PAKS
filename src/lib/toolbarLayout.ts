// =============================================================================
// Symbolleiste: was bei welcher Fensterbreite sichtbar bleibt
// =============================================================================
// Die Leiste bleibt immer einzeilig. Wird sie schmaler, fällt stufenweise weg:
//   1. die Auflösung der Wortmarke („Personal Archive & Knowledge System“),
//   2. die Wörter an den Gruppenknöpfen und der Kurztext der Sicherung
//      (dann nur Symbole mit Tooltip),
//   3. der Knopf „Feedback“ (wandert ins Menü ⚙),
//   4. Pakete sowie Rückgängig/Wiederherstellen (wandern ins Menü „⋯“).
// Rein und getestet; die Breite misst die Leiste selbst (ResizeObserver).

export interface ToolbarLayout {
  /** Auflösung der Wortmarke neben „PAKS“. */
  showSubtitle: boolean
  /** Wörter an den Gruppenknöpfen und Kurztext der Sicherung. */
  groupLabels: boolean
  /** „Feedback“ als eigener Knopf (sonst im Menü ⚙). */
  feedbackInline: boolean
  /** Pakete und Rückgängig/Wiederherstellen im Menü „⋯“. */
  overflow: boolean
}

/** Mindestbreite der Leiste (px), ab der die jeweilige Stufe noch Platz hat. */
export const TOOLBAR_BREAKPOINTS = {
  subtitle: 1240,
  groupLabels: 980,
  feedbackInline: 820,
  inline: 660,
} as const

export function toolbarLayout(width: number): ToolbarLayout {
  return {
    showSubtitle: width >= TOOLBAR_BREAKPOINTS.subtitle,
    groupLabels: width >= TOOLBAR_BREAKPOINTS.groupLabels,
    feedbackInline: width >= TOOLBAR_BREAKPOINTS.feedbackInline,
    overflow: width < TOOLBAR_BREAKPOINTS.inline,
  }
}
