/** Sprache der Oberfläche → Gebietsschema für Datums-/Zeitformate. */
export function intlLocale(locale: string): string {
  return locale === 'en' ? 'en-GB' : 'de-DE'
}

/** Kalenderdatum in der Sprache der Oberfläche, z. B. 14.12.2026. */
export function formatDate(ms: number, locale: string): string {
  return new Date(ms).toLocaleDateString(intlLocale(locale))
}

/** Datum und Uhrzeit (Stunde:Minute) in der Sprache der Oberfläche. */
export function formatDateTime(ms: number, locale: string): string {
  return new Date(ms).toLocaleString(intlLocale(locale), {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}
