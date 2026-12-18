// =============================================================================
// Dialoge schließen ohne Datenverlust
// =============================================================================
// Regeln für alle Dialoge (Modal.tsx):
//  1. Ein Klick neben den Dialog bewirkt nichts (Nutzertest 2026-12-18; früher
//     schloss er, auch nach dem Markieren von Text bis außerhalb).
//  2. Mit ungespeicherten Änderungen schließen Esc und × nicht stillschweigend,
//     sondern fragen „Änderungen verwerfen?“.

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
