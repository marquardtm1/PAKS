import { PlanProvider } from '@/store/PlanProvider'
import { StoreProvider } from '@/store/StoreProvider'
import { usePlan } from '@/store/planContext'
import { accessState } from '@/lib/plan/gate'
import { AppShell } from '@/components/AppShell'
import { SignInScreen } from '@/components/SignInScreen'

// PlanProvider außen: der Store braucht den Tarif für die Fall-Grenze.
export function App() {
  return (
    <PlanProvider>
      <StoreProvider>
        <AccessGate />
      </StoreProvider>
    </PlanProvider>
  )
}

/**
 * PAKS liegt komplett hinter der Anmeldung (Entscheidung 2026-12-19): ohne
 * Anmeldung nur der Anmeldebildschirm, sonst die App (lib/plan/gate.ts).
 */
function AccessGate() {
  const { hubConfigured, plan, ready } = usePlan()
  const access = accessState({ hubConfigured, hasAccount: plan.hasAccount, ready })
  if (access === 'app') return <AppShell />
  return <SignInScreen checking={access === 'checking'} />
}
