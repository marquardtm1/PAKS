import type { Case } from '@/lib/types'
import { DEMO_CASE_IDS } from '@/lib/seed'

// =============================================================================
// Tarife und Sperren — die EINZIGE Stelle, die festlegt, was welcher Tarif darf
// =============================================================================
// Grundlage ist der Rang aus dem Hub (product_tiers.rank des Produkts „paks“).
// Weitere Tarife sind reine Konfiguration: Eintrag in PLAN_TIERS, Mindestrang
// je Funktion in FEATURE_MIN_RANK, Fall-Grenze in CASE_LIMITS. Der Code fragt
// nur canUse() / ownCaseLimit() und kennt keine Tarifnamen.
//
// Stand Beta (2026-12): Kostenlos (0) und Plus (2) unterscheiden sich NUR in
// der Zahl eigener Fälle (Entscheidung 2026-12-19): alle Funktionen ab Gratis.
// Rang 1 ist frei für einen späteren kleineren Tarif.
//
// Darunter „ohne Konto“ (Rang −1, Entscheidung 2026-12-16): PAKS ist dann nur
// eine Ansicht — keine eigenen Fälle (Grenze 0, der Nur-lesen-Mechanismus der
// Fall-Grenze greift), keine Pakete installieren. Diesen Rang vergibt nicht
// der Hub (der kennt nur ≥ 0), sondern PAKS selbst, solange sich in diesem
// Browser noch niemand angemeldet hat (lib/plan/entitlement.ts).
//
// Bewusst NIE gesperrt (Datensicherheit): Sicherung speichern/laden,
// Sync-Ordner, Löschen, Rückgängig. Frei auch ohne Konto: freies Üben,
// Diashow. Alles Übrige ab Gratis, also mit Konto (FEATURE_MIN_RANK); ohne
// Konto zeigt ein Klick „Anmelden / Konto erstellen“.

/** Rang ohne Konto: nur ansehen. */
export const GUEST_RANK = -1
/** Rang des Gratis-Tarifs (Konto ohne Kauf). */
export const FREE_RANK = 0

/** Bekannte Tarife, aufsteigend. Anzeigename über i18n `plan.tier.<key>`. */
export const PLAN_TIERS = [
  { key: 'guest', rank: GUEST_RANK },
  { key: 'free', rank: FREE_RANK },
  { key: 'plus', rank: 2 },
] as const

export type PlanTierKey = (typeof PLAN_TIERS)[number]['key']

/** Sperrbare Funktionen. */
export type Feature =
  /** Eingangsordner im Sync-Ordner. */
  | 'inbox'
  /** Üben mit Karteikasten („Fällige Karten“); freies Üben ist frei. */
  | 'scheduledPractice'
  /** Pakete erstellen. */
  | 'packageCreate'
  /** Pakete installieren, aktualisieren, Gelöschte wiederherstellen; Deinstallieren ist frei. */
  | 'packageInstall'
  /** Fälle als PowerPoint-Präsentation exportieren (#45). */
  | 'pptxExport'

export const FEATURE_MIN_RANK: Record<Feature, number> = {
  inbox: FREE_RANK,
  scheduledPractice: FREE_RANK,
  packageCreate: FREE_RANK,
  packageInstall: FREE_RANK,
  pptxExport: FREE_RANK,
}

/**
 * Grenze für eigene Fälle je Mindestrang; der höchste passende Eintrag gilt.
 * `null` = unbegrenzt. Paket-Fälle und der mitgelieferte Willkommens-Fall
 * zählen nicht.
 */
export const CASE_LIMITS: readonly { minRank: number; limit: number | null }[] = [
  { minRank: GUEST_RANK, limit: 0 },
  { minRank: FREE_RANK, limit: 50 },
  { minRank: 1, limit: null },
]

export function canUse(rank: number, feature: Feature): boolean {
  return rank >= FEATURE_MIN_RANK[feature]
}

/** Bekannter Tarif zu einem Rang (höchster mit rank ≤ Rang). */
export function tierForRank(rank: number): PlanTierKey {
  let result: PlanTierKey = PLAN_TIERS[0].key
  for (const t of PLAN_TIERS) if (t.rank <= rank) result = t.key
  return result
}

export function ownCaseLimit(rank: number): number | null {
  let limit: number | null = 0
  for (const entry of CASE_LIMITS) if (rank >= entry.minRank) limit = entry.limit
  return limit
}

const DEMO_IDS = new Set<string>(DEMO_CASE_IDS)

/** Fälle, die auf die Grenze zählen: eigene, ohne den Willkommens-Fall. */
export function isCountedCase(c: Pick<Case, 'id' | 'origin'>): boolean {
  return c.origin.kind !== 'package' && !DEMO_IDS.has(c.id)
}

export function countOwnCases(cases: readonly Pick<Case, 'id' | 'origin'>[]): number {
  let n = 0
  for (const c of cases) if (isCountedCase(c)) n++
  return n
}

/**
 * - `ok`: unter der Grenze (oder unbegrenzt)
 * - `atLimit`: genau an der Grenze — keine neuen Fälle, Bearbeiten erlaubt
 * - `over`: darüber — nur lesen (Löschen, Tags, eigene Notiz, Üben erlaubt)
 */
export type LimitState = 'ok' | 'atLimit' | 'over'

export function limitState(ownCount: number, limit: number | null): LimitState {
  if (limit === null || ownCount < limit) return 'ok'
  return ownCount === limit ? 'atLimit' : 'over'
}
