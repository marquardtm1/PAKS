/**
 * Dünne UI-Aktionen über den Tag-Gruppen-Mutationen: Lösch-Bestätigung mit
 * Kaskaden-Hinweis. Zentralisiert, damit Sidebar und Settings-Modal denselben
 * Bestätigungstext und dieselbe Mutation verwenden — keine Duplikation.
 */
import { translate, type Locale } from '@/i18n/translate'
import { deleteGroup, deleteValue } from './tagGroupOps'
import type { Snapshot } from './persistence/format'

type Mutate = (fn: (s: Snapshot) => Snapshot) => void

export function confirmDeleteGroup(
  mutate: Mutate,
  id: string,
  name: string,
  locale: Locale,
): void {
  if (window.confirm(translate(locale, 'tagGroup.deleteGroupConfirm', { name }))) {
    mutate((s) => deleteGroup(s, id))
  }
}

export function confirmDeleteValue(
  mutate: Mutate,
  groupId: string,
  value: string,
  locale: Locale,
): void {
  if (window.confirm(translate(locale, 'tagGroup.deleteValueConfirm', { value }))) {
    mutate((s) => deleteValue(s, groupId, value))
  }
}
