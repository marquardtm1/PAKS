import { createContext, use, useCallback } from 'react'
import { readableText } from '@/lib/contrast'
import type { Theme } from '@/lib/types'
import { useStore } from '@/store/StoreProvider'

/**
 * Design einer Fläche, das vom Einstellungs-Design abweicht: Vollbild-Ansichten
 * sind immer dunkel (CSS-Klasse `theme-dark`), auch im hellen Design.
 */
export const SurfaceThemeContext = createContext<Theme | null>(null)

/**
 * Lesbare Schriftfarbe zu einer Kategorien- oder Markierungsfarbe im Design der
 * Fläche (lib/contrast.ts). Nur für Schrift; Flächen und Rahmen behalten die
 * Originalfarbe. `force`: Design der eigenen Fläche (z. B. die Vollbild-Ansicht
 * selbst, die außerhalb ihres eigenen SurfaceThemeContext liegt).
 */
export function useReadableText(force?: Theme): (hex: string) => string {
  const { snapshot } = useStore()
  const surface = use(SurfaceThemeContext)
  const theme = force ?? surface ?? snapshot?.settings.theme ?? 'light'
  return useCallback((hex: string) => readableText(hex, theme), [theme])
}
