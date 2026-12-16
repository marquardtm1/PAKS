// =============================================================================
// Berechtigungsstand: Antwort des Hubs, gespeicherter Stand, Karenzfrist
// =============================================================================
// Rein und getestet. Der Hub (GET /api/paks/berechtigung, Monorepo
// apps/hub/src/lib/paks-berechtigung.ts) sagt, ob der Browser angemeldet ist
// und welchen Rang das Konto hat. PAKS merkt sich die letzte erfolgreiche
// Antwort und rechnet daraus den geltenden Rang:
//
//   * Antwort „nicht angemeldet“ → Rang 0, sofort.
//   * Hub nicht erreichbar (kein Netz, 5xx, Start vom USB-Stick) → der
//     gespeicherte Rang gilt weiter, bis 14 Tage nach der letzten
//     erfolgreichen Prüfung, höchstens bis `gueltigBis` des Hubs.
//   * Danach Rang 0. Gelöscht wird nie etwas; über der Fall-Grenze wird PAKS
//     nur schreibgeschützt.
//
// Die Prüfung ist bewusst nicht fälschungssicher (lokale App) — siehe Plan.

export const GRACE_DAYS = 14
const DAY_MS = 86_400_000

/** Antwort des Hubs, Version 1 (Felder nur ergänzt, nie umbenannt). */
export interface HubEntitlement {
  version: number
  angemeldet: boolean
  email: string | null
  tarif: { key: string; name: string; rang: number }
  gueltigBis: string | null
  geprueftAm: string
}

/** Was PAKS sich merkt (localStorage, NICHT im Stand: geht nicht mit Sicherung oder Sync-Ordner mit). */
export interface StoredEntitlement {
  loggedIn: boolean
  email: string | null
  tierKey: string
  tierName: string
  rank: number
  /** Ende laut Hub (Epoch-ms) oder null. */
  validUntil: number | null
  /** Letzte erfolgreiche Prüfung (Epoch-ms, Uhr dieses Geräts). */
  checkedAt: number
}

export type EffectiveReason =
  /** Noch nie geprüft (oder kein Hub konfiguriert). */
  | 'none'
  /** Geprüft, Stand gilt. */
  | 'current'
  /** Stand ist abgelaufen (Karenzfrist oder Ende laut Hub). */
  | 'expired'

export interface EffectivePlan {
  rank: number
  loggedIn: boolean
  email: string | null
  tierKey: string
  tierName: string
  reason: EffectiveReason
  /** Bis wann der gespeicherte Stand ohne neue Prüfung gilt; null bei Rang 0. */
  expiresAt: number | null
  checkedAt: number | null
  /** Ende laut Hub (Freischaltung, Zahlungsverzug), oder null = unbefristet. */
  validUntil: number | null
  /**
   * Nur bei reason 'expired': warum — 'validUntil' = Ende laut Hub erreicht,
   * 'grace' = letzte Bestätigung zu alt. Sonst null.
   */
  expiredBy: 'validUntil' | 'grace' | null
  /** Nur bei reason 'expired': der abgelaufene Tarif (Schlüssel und Name). */
  lapsedTierKey: string | null
  lapsedTierName: string | null
}

const FREE: Omit<EffectivePlan, 'reason' | 'checkedAt'> = {
  rank: 0,
  loggedIn: false,
  email: null,
  tierKey: 'free',
  tierName: '',
  expiresAt: null,
  validUntil: null,
  expiredBy: null,
  lapsedTierKey: null,
  lapsedTierName: null,
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

/** Prüft die Antwort des Hubs. null = unbrauchbar (zählt wie „nicht erreichbar“). */
export function parseHubEntitlement(json: unknown): HubEntitlement | null {
  if (!isObject(json)) return null
  const { version, angemeldet, email, tarif, gueltigBis, geprueftAm } = json
  if (typeof version !== 'number' || version < 1) return null
  if (typeof angemeldet !== 'boolean') return null
  if (!isObject(tarif)) return null
  const { key, name, rang } = tarif
  if (typeof key !== 'string' || typeof name !== 'string') return null
  if (typeof rang !== 'number' || !Number.isInteger(rang) || rang < 0) return null
  if (gueltigBis !== null && (typeof gueltigBis !== 'string' || Number.isNaN(Date.parse(gueltigBis)))) {
    return null
  }
  return {
    version,
    angemeldet,
    email: typeof email === 'string' ? email : null,
    tarif: { key, name, rang },
    gueltigBis: gueltigBis as string | null,
    geprueftAm: typeof geprueftAm === 'string' ? geprueftAm : '',
  }
}

/** Neuer gespeicherter Stand aus einer erfolgreichen Antwort. */
export function toStored(hub: HubEntitlement, now: number): StoredEntitlement {
  const rank = hub.angemeldet ? hub.tarif.rang : 0
  return {
    loggedIn: hub.angemeldet,
    email: hub.angemeldet ? hub.email : null,
    tierKey: rank > 0 ? hub.tarif.key : 'free',
    tierName: rank > 0 ? hub.tarif.name : '',
    rank,
    validUntil: rank > 0 && hub.gueltigBis ? Date.parse(hub.gueltigBis) : null,
    checkedAt: now,
  }
}

/** Bis wann ein gespeicherter Stand ohne neue Prüfung gilt. */
export function storedExpiry(stored: StoredEntitlement): number {
  const grace = stored.checkedAt + GRACE_DAYS * DAY_MS
  return stored.validUntil === null ? grace : Math.min(grace, stored.validUntil)
}

export function effectivePlan(stored: StoredEntitlement | null, now: number): EffectivePlan {
  if (!stored) return { ...FREE, reason: 'none', checkedAt: null }

  const base = {
    loggedIn: stored.loggedIn,
    email: stored.email,
    checkedAt: stored.checkedAt,
  }
  if (stored.rank === 0) {
    return { ...FREE, ...base, reason: 'current' }
  }
  // Uhr zurückgestellt (checkedAt in der Zukunft): nicht als gültig werten.
  const expiresAt = storedExpiry(stored)
  if (now >= expiresAt || stored.checkedAt > now + DAY_MS) {
    const byHub = stored.validUntil !== null && now >= stored.validUntil
    return {
      ...FREE,
      ...base,
      reason: 'expired',
      validUntil: stored.validUntil,
      expiredBy: byHub ? 'validUntil' : 'grace',
      lapsedTierKey: stored.tierKey,
      lapsedTierName: stored.tierName,
    }
  }
  return {
    ...base,
    rank: stored.rank,
    tierKey: stored.tierKey,
    tierName: stored.tierName,
    reason: 'current',
    expiresAt,
    validUntil: stored.validUntil,
    expiredBy: null,
    lapsedTierKey: null,
    lapsedTierName: null,
  }
}

// -----------------------------------------------------------------------------
// Ablage (localStorage) — Serialisierung rein, damit testbar
// -----------------------------------------------------------------------------
export const STORAGE_KEY = 'paks.entitlement.v1'

export function serializeStored(stored: StoredEntitlement): string {
  return JSON.stringify(stored)
}

export function parseStored(raw: string | null): StoredEntitlement | null {
  if (!raw) return null
  let v: unknown
  try {
    v = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isObject(v)) return null
  const { loggedIn, email, tierKey, tierName, rank, validUntil, checkedAt } = v
  if (
    typeof loggedIn !== 'boolean' ||
    (email !== null && typeof email !== 'string') ||
    typeof tierKey !== 'string' ||
    typeof tierName !== 'string' ||
    typeof rank !== 'number' ||
    (validUntil !== null && typeof validUntil !== 'number') ||
    typeof checkedAt !== 'number'
  ) {
    return null
  }
  return { loggedIn, email, tierKey, tierName, rank, validUntil, checkedAt }
}

// -----------------------------------------------------------------------------
// Bevor der Hub je geantwortet hat
// -----------------------------------------------------------------------------
// Ein neuer Browser kennt seinen Tarif noch nicht. Damit zahlende Nutzer beim
// ersten Start nicht gebremst werden, gilt die Fall-Grenze erst, wenn der Hub
// einmal gültig geantwortet hat — aber höchstens bis GRACE_DAYS nach dem ersten
// Start. Danach gilt Gratis, bis eine gültige Antwort kommt; sonst bliebe ein
// Browser, dessen Netz die Abfrage blockiert, dauerhaft unbegrenzt.

export const FIRST_SEEN_KEY = 'paks.firstSeen.v1'

/** Zeitpunkt des ersten Starts aus der Ablage; null = fehlt/beschädigt. */
export function parseFirstSeen(raw: string | null): number | null {
  if (raw === null) return null
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * Bis wann gilt (ohne je eine Antwort) noch keine Fall-Grenze? null = gar
 * nicht (mehr): Antwort vorhanden, Zeitpunkt unbekannt oder abgelaufen.
 * Ein erster Start weit in der Zukunft (Uhr zurückgestellt) zählt nicht.
 */
export function unsettledUntil(
  stored: StoredEntitlement | null,
  firstSeen: number | null,
  now: number,
): number | null {
  if (stored !== null || firstSeen === null) return null
  if (firstSeen > now + DAY_MS) return null
  const until = firstSeen + GRACE_DAYS * DAY_MS
  return now < until ? until : null
}
