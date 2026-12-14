/** Kalenderdatum in der Sprache der Oberfläche, z. B. 14.12.2026. */
export function formatDate(ms: number, locale: string): string {
  return new Date(ms).toLocaleDateString(locale === 'en' ? 'en-GB' : 'de')
}
