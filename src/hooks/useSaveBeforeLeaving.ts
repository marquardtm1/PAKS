import { useStore } from '@/store/StoreProvider'

/**
 * Vor einem Seitenwechsel (Anmelden/Abmelden im Hub): ausstehende Änderungen
 * sofort speichern — der Stand wird sonst erst nach einer kurzen Verzögerung
 * geschrieben und ginge beim Verlassen der Seite verloren.
 */
export function useSaveBeforeLeaving(): (go: () => void) => Promise<void> {
  const { flushToFolder } = useStore()
  return async (go) => {
    try {
      await flushToFolder()
    } catch (e) {
      console.warn('[PAKS] Speichern vor dem Seitenwechsel fehlgeschlagen:', e)
    }
    go()
  }
}
