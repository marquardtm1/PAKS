// =============================================================================
// Dialoge schließen ohne Datenverlust
// =============================================================================
// Zwei Regeln für alle Dialoge (Modal.tsx):
//  1. Hintergrund schließt nur, wenn Drücken UND Loslassen auf dem Hintergrund
//     stattfinden. Sonst schloss z. B. das Markieren von Text mit gedrückter
//     Maustaste, die außerhalb des Fensters losgelassen wurde, den Dialog — der
//     Browser meldet den Klick dann am gemeinsamen Vorfahren, dem Hintergrund.
//  2. Mit ungespeicherten Änderungen schließen Hintergrund, Esc und × nicht
//     stillschweigend, sondern fragen „Änderungen verwerfen?“.

/** Auf welchem Weg der Dialog geschlossen werden soll. */
export type DismissVia = 'backdrop' | 'escape' | 'closeButton'

/**
 * Schließt ein Klick den Dialog über den Hintergrund? Nur wenn schon das
 * Drücken auf dem Hintergrund begann und der Klick dort endet.
 */
export function backdropClickDismisses(pressedOnBackdrop: boolean, clickedOnBackdrop: boolean): boolean {
  return pressedOnBackdrop && clickedOnBackdrop
}

/** Was passiert bei einem Schließ-Wunsch: sofort schließen oder erst fragen. */
export function dismissAction(dirty: boolean): 'close' | 'confirm' {
  return dirty ? 'confirm' : 'close'
}

/**
 * Fingerabdruck eines Entwurfs: JSON mit sortierten Schlüsseln (die Reihenfolge
 * von Objekt-Schlüsseln zählt nicht), `undefined` wie fehlend. Zum Vergleich
 * mit dem Stand beim Öffnen.
 */
export function draftFingerprint(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v instanceof Set) return [...v].map(String).sort()
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const o = v as Record<string, unknown>
      return Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]))
    }
    return v
  })
}
