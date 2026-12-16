// =============================================================================
// Rechtstexte und Rückmeldung — Adressen
// =============================================================================
// Die Rechtstexte werden auf der Hauptdomain gepflegt (gemeinsam für alle
// Produkte). Basis über VITE_LEGAL_BASE_URL, sonst dieselbe Hauptdomain wie
// im Hub; die Pfade gehören zur gepflegten Seite und stehen deshalb hier.
// Bewusst eine Kopie, kein Import: PAKS teilt keinen Code mit dem Monorepo.

const DEFAULT_LEGAL_BASE_URL = 'https://neuroradiology-resources.com'

export type LegalDocument =
  | 'impressum'
  | 'datenschutz'
  | 'agb'
  | 'widerruf'
  | 'rueckerstattung'
  | 'haftungsausschluss'

const LEGAL_PATHS: Record<LegalDocument, string> = {
  impressum: '/impressum/',
  datenschutz: '/datenschutzerklaerung/',
  agb: '/allgemeine-geschaeftsbedingungen/',
  widerruf: '/widerrufsbelehrung/',
  rueckerstattung: '/rueckerstattungsrichtlinie/',
  haftungsausschluss: '/haftungsausschluss/',
}

/** Reihenfolge in der Anzeige. */
export const LEGAL_DOCUMENTS = Object.keys(LEGAL_PATHS) as LegalDocument[]

export function legalBaseUrl(configured: string | undefined = import.meta.env.VITE_LEGAL_BASE_URL): string {
  return (configured?.trim() || DEFAULT_LEGAL_BASE_URL).replace(/\/+$/, '')
}

export function legalUrl(doc: LegalDocument, base = legalBaseUrl()): string {
  return `${base}${LEGAL_PATHS[doc]}`
}

export function contactUrl(base = legalBaseUrl()): string {
  return `${base}/kontakt/`
}

/** Externes Feedbackformular, oder null (kein Link). Nur http(s). */
export function feedbackUrl(configured: string | undefined = import.meta.env.VITE_FEEDBACK_URL): string | null {
  const url = configured?.trim()
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null
  } catch {
    return null
  }
}

/** Externe Seite in neuem Tab öffnen (ohne Zugriff zurück auf PAKS). */
export function openExternal(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer')
}
