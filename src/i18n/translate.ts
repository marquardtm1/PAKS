/**
 * Übersetzungs-Kern ohne React — nutzbar in lib-Code, Tests und im Hook.
 */
import { de, type MessageKey } from './de'
import { en } from './en'

export type Locale = 'de' | 'en'

export const LOCALES: readonly Locale[] = ['de', 'en']
export const DEFAULT_LOCALE: Locale = 'de'

/** Werte für {platzhalter} im Text. */
export type MessageParams = Record<string, string | number>

const catalogs: Record<Locale, Record<MessageKey, string | null>> = { de, en }

/**
 * Text zum Schlüssel in der gewünschten Sprache. Fehlt die Übersetzung
 * (Platzhalter `null`), wird Deutsch verwendet. Unbekannte Platzhalter im
 * Text bleiben sichtbar stehen, damit Fehler auffallen.
 */
export function translate(
  locale: Locale,
  key: MessageKey,
  params?: MessageParams,
): string {
  const text = catalogs[locale]?.[key] ?? de[key]
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  )
}

/** Unbekannte/alte Werte (z. B. aus Settings) auf eine gültige Sprache abbilden. */
export function normalizeLocale(value: unknown): Locale {
  return LOCALES.includes(value as Locale) ? (value as Locale) : DEFAULT_LOCALE
}
