import { useMemo } from 'react'
import { countOwnCases, limitState, ownCaseLimit, type LimitState } from '@/lib/plan/features'
import { usePlan } from '@/store/planContext'
import { useStore } from '@/store/StoreProvider'

export interface CaseLimitInfo {
  /** Eigene Fälle (zählen auf die Grenze). */
  own: number
  /** Grenze des Tarifs; null = unbegrenzt. */
  limit: number | null
  state: LimitState
  /** Wie viele eigene Fälle noch angelegt werden können; null = unbegrenzt. */
  remaining: number | null
}

/**
 * Stand der Fall-Grenze für die Oberfläche. Durchgesetzt wird die Grenze
 * zentral im Store (applyMutation); hier geht es nur darum, Dialoge gar nicht
 * erst zu öffnen und den Nur-lesen-Zustand anzuzeigen.
 */
export function useCaseLimit(): CaseLimitInfo {
  const { plan } = usePlan()
  const cases = useStore().snapshot?.cases
  return useMemo(() => {
    const own = cases ? countOwnCases(cases) : 0
    const limit = ownCaseLimit(plan.rank)
    return {
      own,
      limit,
      state: limitState(own, limit),
      remaining: limit === null ? null : Math.max(0, limit - own),
    }
  }, [cases, plan.rank])
}
