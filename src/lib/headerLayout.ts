// =============================================================================
// Kopfzeile mit zentriertem Titel zwischen zwei Knopfgruppen
// =============================================================================
// Großansicht: links und rechts Knöpfe, in der Mitte der Fall-Titel. Der Titel
// darf nie überlagert werden. Er bleibt genau zentriert, also bekommt er die
// Breite, die zwischen den beiden Seiten frei bleibt, wenn beide Seiten so
// breit sind wie die breitere Gruppe. Ist das zu wenig, steht der Titel in
// einer eigenen Zeile unter den Knöpfen, ebenfalls zentriert.

/** Unter dieser Breite (px) für den Titel steht er in einer eigenen Zeile. */
export const MIN_INLINE_TITLE = 240

export interface HeaderLayout {
  /** Titel in einer eigenen Zeile unter den Knöpfen. */
  stacked: boolean
  /** Breite jeder Seitenspalte (px) im einzeiligen Aufbau. */
  side: number
}

/**
 * @param contentWidth Innenbreite der Kopfzeile (ohne Innenabstand)
 * @param left Breite der linken Knopfgruppe
 * @param right Breite der rechten Knopfgruppe
 * @param gap Abstand zwischen Titel und jeder Seite
 */
export function headerLayout(contentWidth: number, left: number, right: number, gap: number): HeaderLayout {
  const side = Math.ceil(Math.max(left, right))
  const middle = contentWidth - 2 * side - 2 * gap
  return { stacked: middle < MIN_INLINE_TITLE, side }
}
