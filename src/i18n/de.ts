/**
 * Deutsche Oberflächentexte — die Quelle aller Schlüssel.
 *
 * Regeln:
 * - Schlüssel sind fachneutral und nach Bereich gruppiert (`bereich.element`).
 *   Radiologische Begriffe stehen nur in den WERTEN, nie im Code oder Schlüssel.
 * - Platzhalter in geschweiften Klammern: „{count} Fälle" → t(key, { count: 3 }).
 * - Anrede durchgängig „Sie".
 * - Neue Texte zuerst hier eintragen; en.ts erzwingt per Typ, dass der Schlüssel
 *   dort ebenfalls (ggf. als Platzhalter `null`) angelegt wird.
 *
 * Bestehende, noch fest im Code stehende Texte werden in einem eigenen Schritt
 * vor dem Beta-Start hierher umgezogen.
 */
export const de = {
  'common.cancel': 'Abbrechen',
  'common.close': 'Schließen',
  'common.save': 'Speichern',
  'common.delete': 'Löschen',
} as const satisfies Record<string, string>

export type MessageKey = keyof typeof de
