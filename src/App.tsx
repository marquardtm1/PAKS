import { PlanProvider } from '@/store/PlanProvider'
import { StoreProvider } from '@/store/StoreProvider'
import { AppShell } from '@/components/AppShell'

// PlanProvider außen: der Store braucht den Tarif für die Fall-Grenze.
export function App() {
  return (
    <PlanProvider>
      <StoreProvider>
        <AppShell />
      </StoreProvider>
    </PlanProvider>
  )
}
