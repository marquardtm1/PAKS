import { useCallback } from 'react'
import { readableText } from '@/lib/contrast'
import { useStore } from '@/store/StoreProvider'

/**
 * Lesbare Schriftfarbe zu einer Kategorien- oder Markierungsfarbe im aktuellen
 * Design (lib/contrast.ts). Nur für Schrift; Flächen und Rahmen behalten die
 * Originalfarbe.
 */
export function useReadableText(): (hex: string) => string {
  const { snapshot } = useStore()
  const theme = snapshot?.settings.theme ?? 'light'
  return useCallback((hex: string) => readableText(hex, theme), [theme])
}
