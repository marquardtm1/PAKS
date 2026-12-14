/**
 * Englische Oberflächentexte.
 *
 * Jeder Schlüssel aus de.ts MUSS hier stehen (vom Typ erzwungen) — so geht beim
 * Hinzufügen kein Text verloren. `null` = Platzhalter, noch nicht übersetzt;
 * angezeigt wird dann der deutsche Text.
 */
import type { MessageKey } from './de'

export const en: Record<MessageKey, string | null> = {
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.save': 'Save',
  'common.delete': 'Delete',
}
