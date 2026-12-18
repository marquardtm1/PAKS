/**
 * Farbe je Ergebnis-Kategorie (unbekannte Kategorien neutral). Design-Tokens,
 * damit die Schrift in Hell und Dunkel mindestens 4,5:1 Kontrast hat.
 */
export const OUTCOME_COLORS: Record<string, string> = {
  failed: 'var(--color-danger)',
  passed: 'var(--color-success)',
}
