import { useCallback } from 'react'
import { useStore } from '@/store/StoreProvider'
import type { MessageKey } from './de'
import { normalizeLocale, translate, type Locale, type MessageParams } from './translate'

/**
 * React-Hook: liefert t(key, params) in der Sprache aus den Einstellungen.
 *
 *   const t = useT()
 *   <button>{t('common.save')}</button>
 */
export function useT(): (key: MessageKey, params?: MessageParams) => string {
  const { snapshot } = useStore()
  const locale = normalizeLocale(snapshot?.settings.locale)
  return useCallback(
    (key: MessageKey, params?: MessageParams) => translate(locale, key, params),
    [locale],
  )
}

/** Aktuelle Sprache aus den Einstellungen (für lib-Funktionen mit translate). */
export function useLocale(): Locale {
  const { snapshot } = useStore()
  return normalizeLocale(snapshot?.settings.locale)
}
