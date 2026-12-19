import { parseHubEntitlement, type HubEntitlement } from './entitlement'

// =============================================================================
// Anbindung an den Hub (my.…): Tarif abfragen, Anmelden, Abmelden
// =============================================================================
// Die Hub-Adresse kommt aus VITE_HUB_URL (Build-Zeit), keine Domain im Code.
// Fehlt sie, läuft PAKS ohne Konto (Gratis) — etwa lokal ohne Hub.
//
// Nach außen geht NUR diese Abfrage, mit dem Session-Cookie der gemeinsamen
// Domain. Fälle, Bilder und Lernstand verlassen den Browser nie.

export const ENTITLEMENT_PATH = '/api/paks/berechtigung'
const TIMEOUT_MS = 8_000

export function normalizeHubUrl(raw: string | undefined | null): string | null {
  const value = raw?.trim()
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.origin + url.pathname.replace(/\/+$/, '')
  } catch {
    return null
  }
}

/** Konfigurierte Hub-Basis oder null. */
export function hubBaseUrl(): string | null {
  return normalizeHubUrl(import.meta.env.VITE_HUB_URL)
}

export type CheckResult =
  | { kind: 'ok'; hub: HubEntitlement }
  /** Keine verwertbare Antwort: der gespeicherte Stand gilt weiter. */
  | { kind: 'unavailable'; reason: string }

/**
 * Fragt den Hub. Nur eine gültige 200-Antwort zählt; alles andere (kein Netz,
 * 5xx, CORS-Sperre, kaputtes JSON, Zeitüberschreitung) heißt „unbekannt“ —
 * nie „abgemeldet“.
 */
export async function checkEntitlement(
  base: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CheckResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetchImpl(base + ENTITLEMENT_PATH, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (res.status !== 200) return { kind: 'unavailable', reason: `HTTP ${res.status}` }
    let json: unknown
    try {
      json = await res.json()
    } catch {
      return { kind: 'unavailable', reason: 'keine JSON-Antwort' }
    }
    const hub = parseHubEntitlement(json)
    return hub ? { kind: 'ok', hub } : { kind: 'unavailable', reason: 'unerwartete Antwort' }
  } catch (err) {
    return { kind: 'unavailable', reason: err instanceof Error ? err.message : String(err) }
  } finally {
    clearTimeout(timer)
  }
}

/** Rücksprung-Adresse: die aktuelle Seite ohne Anker. */
export function currentReturnUrl(location: Pick<Location, 'origin' | 'pathname' | 'search'>): string {
  return location.origin + location.pathname + location.search
}

/** Login im Hub mit Rücksprung nach PAKS (Hub prüft das Ziel mit safeReturnUrl). */
export function loginUrl(base: string, returnTo: string): string {
  return `${base}/login?redirect=${encodeURIComponent(returnTo)}`
}

/** Registrierung im Hub mit Rücksprung nach PAKS (auch über den Bestätigungslink der E-Mail). */
export function registerUrl(base: string, returnTo: string): string {
  return `${base}/registrierung?redirect=${encodeURIComponent(returnTo)}`
}

/** Konto-Übersicht im Hub. */
export function accountUrl(base: string): string {
  return `${base}/`
}

/**
 * Kaufseite für PAKS im Hub, mit Rücksprung: nach dem Kauf führt die
 * Danke-Seite mit „Zu PAKS“ hierher zurück (PAKS lädt neu und fragt den Tarif
 * dabei sofort ab).
 */
export function purchaseUrl(base: string, returnTo: string): string {
  return `${base}/kaufen/paks?redirect=${encodeURIComponent(returnTo)}`
}

/**
 * Zustimmung zu den AGB im Hub, mit Rücksprung: nach «Zustimmen» oder
 * «Später» zurück nach PAKS (lädt neu und fragt dabei den Stand ab).
 */
export function consentUrl(base: string, returnTo: string): string {
  return `${base}/zustimmung?redirect=${encodeURIComponent(returnTo)}`
}

/**
 * Abmelden: POST-Formular an den Hub (der Hub nimmt es nur von bekannten
 * Origins an) mit Rücksprung nach PAKS. Seitenwechsel, kein fetch — so setzt
 * der Hub die Cookies im normalen Navigationskontext.
 */
export function submitLogout(base: string, returnTo: string, doc: Document = document): void {
  const form = doc.createElement('form')
  form.method = 'post'
  form.action = `${base}/abmelden`
  form.style.display = 'none'
  const input = doc.createElement('input')
  input.type = 'hidden'
  input.name = 'redirect'
  input.value = returnTo
  form.appendChild(input)
  doc.body.appendChild(form)
  form.submit()
}
