import { FREE_RANK, GUEST_RANK } from './features'

// =============================================================================
// Berechtigungsstand: Antwort des Hubs, gespeicherter Stand, Karenzfrist
// =============================================================================
// Rein und getestet. Der Hub (GET /api/paks/berechtigung, Monorepo
// apps/hub/src/lib/paks-berechtigung.ts) sagt, ob der Browser angemeldet ist
// und welchen Rang das Konto hat. PAKS merkt sich die letzte erfolgreiche
// Antwort und rechnet daraus den geltenden Rang:
//
//   * Noch nie angemeldet (in diesem Browser) → nicht angemeldet (Rang −1):
//     PAKS zeigt nur den Anmeldebildschirm (lib/plan/gate.ts, Entscheidung
//     2026-12-19). Das gilt auch, solange der Hub noch nie geantwortet hat.
//   * Einmal angemeldet → mindestens Gratis (Rang 0), dauerhaft: auch offline
//     und auch, wenn der Hub später „nicht angemeldet“ meldet (abgelaufene
//     Sitzung, Abmelden in einer anderen App). Zurück zum Anmeldebildschirm nur
//     durch Abmelden in PAKS selbst (PlanProvider löscht dann den Stand).
//   * Bezahlter Tarif: Hub nicht erreichbar (kein Netz, 5xx, Start vom
//     USB-Stick) → der gespeicherte Rang gilt weiter, bis 14 Tage nach der
//     letzten erfolgreichen Prüfung, höchstens bis `gueltigBis` des Hubs.
//     Danach Gratis, nie „nicht angemeldet“.
//   * Ohne Hub (kein VITE_HUB_URL) gibt es kein Konto: dann gilt Gratis
//     (`accountRequired` = false).
//   * Gelöscht wird nie etwas; über der Fall-Grenze wird PAKS nur
//     schreibgeschützt.
//
// Die Prüfung ist bewusst nicht fälschungssicher (lokale App) — siehe Plan.

export const GRACE_DAYS = 14
const DAY_MS = 86_400_000

/**
 * Zustimmung zu den AGB laut Hub, gemessen an der Fassung, die PAKS verlangt
 * (Teil C, 16.12.2026). 'veraltet': einer älteren Fassung zugestimmt (dann
 * gelten die bisherigen AGB fort); 'fehlt': noch nie zugestimmt.
 */
export type HubConsent = 'aktuell' | 'veraltet' | 'fehlt'

/** Antwort des Hubs, Version 1 (Felder nur ergänzt, nie umbenannt). */
export interface HubEntitlement {
  version: number
  angemeldet: boolean
  email: string | null
  tarif: { key: string; name: string; rang: number }
  gueltigBis: string | null
  geprueftAm: string
  /** Ergänzt 2026-12-17; fehlt bei älteren Hubs → null (kein Hinweis). */
  agb: HubConsent | null
}

/** Was PAKS sich merkt (localStorage, NICHT im Stand: geht nicht mit Sicherung oder Sync-Ordner mit). */
export interface StoredEntitlement {
  loggedIn: boolean
  /**
   * Hat sich in diesem Browser schon einmal jemand angemeldet? Bleibt stehen,
   * auch wenn der Hub später „nicht angemeldet“ meldet; weg nur durch
   * Abmelden in PAKS (der ganze Stand wird gelöscht).
   */
  hasAccount: boolean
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
  /** Jetzt beim Hub angemeldet (laut letzter Antwort)? */
  loggedIn: boolean
  /**
   * Gilt ein Konto für diesen Browser (einmal angemeldet, nicht in PAKS
   * abgemeldet)? Ohne Hub immer true (kein Konto nötig).
   */
  hasAccount: boolean
  email: string | null
  tierKey: string
  tierName: string
  reason: EffectiveReason
  /** Bis wann der gespeicherte Stand ohne neue Prüfung gilt; null ohne bezahlten Tarif. */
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

/** Grundstand ohne bezahlten Tarif: Gratis mit Konto, sonst „nicht angemeldet“ (Rang −1). */
function basePlan(hasAccount: boolean): Omit<EffectivePlan, 'reason' | 'checkedAt'> {
  return {
    rank: hasAccount ? FREE_RANK : GUEST_RANK,
    loggedIn: false,
    hasAccount,
    email: null,
    tierKey: hasAccount ? 'free' : 'guest',
    tierName: '',
    expiresAt: null,
    validUntil: null,
    expiredBy: null,
    lapsedTierKey: null,
    lapsedTierName: null,
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

/** Prüft die Antwort des Hubs. null = unbrauchbar (zählt wie „nicht erreichbar“). */
export function parseHubEntitlement(json: unknown): HubEntitlement | null {
  if (!isObject(json)) return null
  const { version, angemeldet, email, tarif, gueltigBis, geprueftAm, agb } = json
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
    agb: agb === 'aktuell' || agb === 'veraltet' || agb === 'fehlt' ? agb : null,
  }
}

/**
 * Soll PAKS auf die AGB-Zustimmung hinweisen? Nur bei angemeldetem Konto mit
 * älterer oder fehlender Zustimmung. Gesperrt wird dadurch nichts.
 */
export function consentNeeded(hub: Pick<HubEntitlement, 'angemeldet' | 'agb'> | null): boolean {
  return hub !== null && hub.angemeldet && (hub.agb === 'veraltet' || hub.agb === 'fehlt')
}

/**
 * Neuer gespeicherter Stand aus einer erfolgreichen Antwort. `prev` ist der
 * bisherige Stand: „hat ein Konto“ bleibt stehen, auch wenn der Hub jetzt
 * „nicht angemeldet“ meldet.
 */
export function toStored(
  hub: HubEntitlement,
  now: number,
  prev: StoredEntitlement | null = null,
): StoredEntitlement {
  const rank = hub.angemeldet ? hub.tarif.rang : FREE_RANK
  return {
    loggedIn: hub.angemeldet,
    hasAccount: hub.angemeldet || (prev?.hasAccount ?? false),
    email: hub.angemeldet ? hub.email : null,
    tierKey: rank > FREE_RANK ? hub.tarif.key : 'free',
    tierName: rank > FREE_RANK ? hub.tarif.name : '',
    rank,
    validUntil: rank > FREE_RANK && hub.gueltigBis ? Date.parse(hub.gueltigBis) : null,
    checkedAt: now,
  }
}

/** Bis wann ein gespeicherter Stand ohne neue Prüfung gilt. */
export function storedExpiry(stored: StoredEntitlement): number {
  const grace = stored.checkedAt + GRACE_DAYS * DAY_MS
  return stored.validUntil === null ? grace : Math.min(grace, stored.validUntil)
}

/**
 * Geltender Tarif. `accountRequired` = ein Hub ist konfiguriert; ohne Hub gibt
 * es kein Konto und es gilt Gratis.
 */
export function effectivePlan(
  stored: StoredEntitlement | null,
  now: number,
  accountRequired = true,
): EffectivePlan {
  const hasAccount = !accountRequired || (stored?.hasAccount ?? false)
  if (!stored) return { ...basePlan(hasAccount), reason: 'none', checkedAt: null }

  const base = {
    loggedIn: stored.loggedIn,
    email: stored.email,
    checkedAt: stored.checkedAt,
  }
  if (stored.rank <= FREE_RANK) {
    return { ...basePlan(hasAccount), ...base, reason: 'current' }
  }
  // Uhr zurückgestellt (checkedAt in der Zukunft): nicht als gültig werten.
  const expiresAt = storedExpiry(stored)
  if (now >= expiresAt || stored.checkedAt > now + DAY_MS) {
    const byHub = stored.validUntil !== null && now >= stored.validUntil
    return {
      // Ein bezahlter Tarif setzt eine Anmeldung voraus: nach der Karenz
      // Gratis, nie „nicht angemeldet“.
      ...basePlan(true),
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
    hasAccount: true,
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

/** Frühere Frist vor der ersten Hub-Antwort (entfallen); wird beim Start entfernt. */
export const LEGACY_FIRST_SEEN_KEY = 'paks.firstSeen.v1'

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
  const { loggedIn, hasAccount, email, tierKey, tierName, rank, validUntil, checkedAt } = v
  if (
    typeof loggedIn !== 'boolean' ||
    (hasAccount !== undefined && typeof hasAccount !== 'boolean') ||
    (email !== null && typeof email !== 'string') ||
    typeof tierKey !== 'string' ||
    typeof tierName !== 'string' ||
    typeof rank !== 'number' ||
    (validUntil !== null && typeof validUntil !== 'number') ||
    typeof checkedAt !== 'number'
  ) {
    return null
  }
  // Stände vor dem Merkmal: wer angemeldet war, hat ein Konto.
  const account = typeof hasAccount === 'boolean' ? hasAccount : loggedIn
  return { loggedIn, hasAccount: account, email, tierKey, tierName, rank, validUntil, checkedAt }
}
