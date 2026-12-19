import { createContext, useContext } from 'react'
import type { EffectivePlan } from '@/lib/plan/entitlement'
import { canUse, type Feature } from '@/lib/plan/features'

// Kontext des Tarifs (PlanProvider). Eigene Datei, damit PlanProvider.tsx nur
// eine Komponente exportiert (react-refresh).

/** Warum der Hinweis „Verfügbar mit …“ erscheint. */
export type LockReason =
  | { kind: 'feature'; feature: Feature }
  /** Neuer eigener Fall über der Grenze. */
  | { kind: 'limitAdd' }
  /** Inhalt eines eigenen Falls über der Grenze geändert. */
  | { kind: 'limitEdit' }

export interface PlanContextValue {
  /** Geltender Tarif (inkl. Karenzfrist). */
  plan: EffectivePlan
  /** Ist ein Hub konfiguriert (VITE_HUB_URL)? Ohne Hub kein Konto, nur Gratis. */
  hubConfigured: boolean
  /**
   * Ist die erste Abfrage beim Start abgeschlossen (mit oder ohne Antwort)?
   * Ohne Hub immer true. Bis dahin zeigt PAKS ohne gespeicherte Anmeldung
   * einen Ladezustand statt des Anmeldebildschirms (lib/plan/gate.ts).
   */
  ready: boolean
  /** Läuft gerade eine Abfrage? */
  checking: boolean
  /** Ist die letzte Abfrage gescheitert (Stand ggf. aus dem Speicher)? */
  lastCheckFailed: boolean
  /** Jetzt beim Hub nachfragen. */
  refresh: () => Promise<void>
  /** Zur Anmeldung im Hub (Seitenwechsel, Rücksprung hierher). */
  login: () => void
  /**
   * Abmelden im Hub (Seitenwechsel, Rücksprung hierher). Löscht vorher den
   * gespeicherten Stand: danach zeigt PAKS den Anmeldebildschirm.
   */
  logout: () => void
  /**
   * „Abmelden“ aus der Oberfläche: öffnet die Rückfrage „Daten auf diesem
   * Gerät behalten / löschen“ (LogoutDialog in AppShell), die dann logout ruft.
   */
  requestLogout: () => void
  /** Ist die Rückfrage zum Abmelden offen? */
  logoutRequested: boolean
  cancelLogout: () => void
  /** Kostenloses Konto im Hub erstellen (Seitenwechsel, Rücksprung hierher). */
  register: () => void
  /**
   * Zur Kaufseite im Hub (Seitenwechsel im selben Tab, Rücksprung hierher;
   * vorher sofort speichern, siehe useSaveBeforeLeaving). Ohne Hub: nichts.
   */
  purchase: () => void
  /**
   * Zustimmung des angemeldeten Kontos zu der für PAKS geltenden AGB-Fassung:
   * 'veraltet' (einer älteren zugestimmt), 'fehlt' (nie zugestimmt), oder
   * null = kein Hinweis. Nur Hinweis, gesperrt wird nichts.
   */
  consentNotice: 'veraltet' | 'fehlt' | null
  /**
   * Zur Zustimmung im Hub (Seitenwechsel im selben Tab, Rücksprung hierher;
   * vorher sofort speichern, siehe useSaveBeforeLeaving).
   */
  reviewConsent: () => void
  /** Kontoseite im Hub, oder null ohne Hub. */
  accountUrl: string | null
  /** Offener Hinweis auf eine Sperre (Dialog in AppShell), oder null. */
  lock: LockReason | null
  requestLock: (reason: LockReason) => void
  closeLock: () => void
}

export const PlanContext = createContext<PlanContextValue | null>(null)

export function usePlan(): PlanContextValue {
  const ctx = useContext(PlanContext)
  if (!ctx) throw new Error('usePlan außerhalb von PlanProvider')
  return ctx
}

/**
 * Funktion nutzen oder Sperr-Hinweis zeigen: liefert true, wenn erlaubt; sonst
 * öffnet sie den Hinweis und liefert false. Für Klick-Handler.
 */
export function useFeatureGate(): (feature: Feature) => boolean {
  const { plan, requestLock } = usePlan()
  return (feature) => {
    if (canUse(plan.rank, feature)) return true
    requestLock({ kind: 'feature', feature })
    return false
  }
}

/** Darf der aktuelle Tarif diese Funktion nutzen? */
export function useCan(feature: Feature): boolean {
  return canUse(usePlan().plan.rank, feature)
}
