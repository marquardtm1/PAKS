/**
 * Was im Übungsmodus Frage und was Auflösung ist.
 *
 *  - Felder: `FieldDef.practiceRole`, unabhängig von „ausgeblendet" (das betrifft
 *    nur das Archiv). Fehlt = Auflösung.
 *  - Titel: eigene Einstellung je Falltyp — Bild-/Videofälle meist Auflösung
 *    (Diagnose), Textfälle meist Frage (z. B. „Fazekas-Klassifikation").
 */
import type { Case, FieldDef, PracticeRole, Settings } from '@/lib/types'
import { orderedFields } from '@/lib/fields'
import { isTextCase } from '@/lib/caseMedia'

export const DEFAULT_FIELD_PRACTICE_ROLE: PracticeRole = 'answer'

export function practiceRoleOf(def: FieldDef): PracticeRole {
  return def.practiceRole ?? DEFAULT_FIELD_PRACTICE_ROLE
}

/** Rolle des Titels für diesen Fall. */
export function titleRoleOf(
  c: Pick<Case, 'items'>,
  settings: Pick<Settings, 'practiceTitleRoleMedia' | 'practiceTitleRoleText'>,
): PracticeRole {
  return isTextCase(c) ? settings.practiceTitleRoleText : settings.practiceTitleRoleMedia
}

/** Ein Feld mit Text für Frage oder Auflösung. */
export interface PracticeField {
  def: FieldDef
  text: string
}

/** Gefüllte Felder eines Falls mit der gewünschten Rolle, in Feld-Reihenfolge. */
export function fieldsWithRole(
  c: Pick<Case, 'fields'>,
  defs: FieldDef[],
  role: PracticeRole,
): PracticeField[] {
  return orderedFields(defs)
    .filter((d) => practiceRoleOf(d) === role)
    .map((def) => ({ def, text: (c.fields[def.id] ?? '').trim() }))
    .filter((f) => f.text !== '')
}
