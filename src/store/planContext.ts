import { createContext, useContext } from 'react'
import type { EffectivePlan } from '@/lib/plan/entitlement'
import { canUse, type Feature } from '@/lib/plan/features'

// Kontext des Tarifs (PlanProvider). Eigene Datei, damit PlanProvider.tsx nur
// eine Komponente exportiert (react-refresh).

export interface PlanContextValue {
  /** Geltender Tarif (inkl. Karenzfrist). */
  plan: EffectivePlan
  /** Ist ein Hub konfiguriert (VITE_HUB_URL)? Ohne Hub kein Konto, nur Gratis. */
  hubConfigured: boolean
  /** Läuft gerade eine Abfrage? */
  checking: boolean
  /** Ist die letzte Abfrage gescheitert (Stand ggf. aus dem Speicher)? */
  lastCheckFailed: boolean
  /** Jetzt beim Hub nachfragen. */
  refresh: () => Promise<void>
  /** Zur Anmeldung im Hub (Seitenwechsel, Rücksprung hierher). */
  login: () => void
  /** Abmelden im Hub (Seitenwechsel, Rücksprung hierher). */
  logout: () => void
  /** Kaufseite im Hub, oder null ohne Hub. */
  purchaseUrl: string | null
  /** Kontoseite im Hub, oder null ohne Hub. */
  accountUrl: string | null
}

export const PlanContext = createContext<PlanContextValue | null>(null)

export function usePlan(): PlanContextValue {
  const ctx = useContext(PlanContext)
  if (!ctx) throw new Error('usePlan außerhalb von PlanProvider')
  return ctx
}

/** Darf der aktuelle Tarif diese Funktion nutzen? */
export function useCan(feature: Feature): boolean {
  return canUse(usePlan().plan.rank, feature)
}
