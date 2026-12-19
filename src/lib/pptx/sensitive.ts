/**
 * Hinweis „möglicher Patientenbezug“ (#44) für Text und Notizen einer Folie.
 * Nur ein Hinweis, sperrt nichts. Rein, getestet.
 *
 * Entscheidung Nutzer 2026-12-18: Ein Datum allein löst nichts aus
 * (Untersuchungsdaten sind in Fallsammlungen normal). Auslöser sind die
 * Kennwörter „geb.“, „Geb.-Datum“, „DOB“, „Pat.“, „Name:“ sowie
 * Ziffernfolgen ab 6 Stellen (Patienten- und Fallnummern).
 */
const KEYWORDS = /(^|[^\p{L}])(geb\.|geb\.?-?\s?datum|geburtsdatum|dob\b|pat\.|name\s*:)/iu
const LONG_NUMBER = /\d{6,}/

export function looksSensitive(text: string): boolean {
  return KEYWORDS.test(text) || LONG_NUMBER.test(text)
}
