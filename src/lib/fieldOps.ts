/**
 * Reine Snapshot-Transformationen für die strukturierten Felder (FieldDef).
 *
 * Wie bei den Tag-Gruppen: (Snapshot, …) → Snapshot, angewandt über
 * applyMutation (damit undo-fähig und automatisch gespeichert).
 *
 * Bewusst KEIN Löschen: Felder werden nur ausgeblendet, damit Inhalte nie
 * verloren gehen. Die Werte in `Case.fields` bleiben dabei unberührt.
 */
import { uid } from '@/lib/id'
import type { FieldDef, PracticeRole } from '@/lib/types'
import type { Snapshot } from '@/lib/persistence/format'

/** Grenzen für die Höhe mehrzeiliger Felder (sichtbare Zeilen). */
export const FIELD_ROWS_MIN = 1
export const FIELD_ROWS_MAX = 20
export const FIELD_ROWS_DEFAULT = 3

/** Sortiert nach order und vergibt order = 0..n-1 neu (lückenlos). */
function normalize(defs: FieldDef[]): FieldDef[] {
  return [...defs]
    .sort((a, b) => a.order - b.order)
    .map((d, i) => (d.order === i ? d : { ...d, order: i }))
}

function patchField(s: Snapshot, id: string, patch: Partial<FieldDef>): Snapshot {
  if (!s.fieldDefs.some((d) => d.id === id)) return s
  return {
    ...s,
    fieldDefs: s.fieldDefs.map((d) => (d.id === id ? { ...d, ...patch } : d)),
  }
}

/** Neues Feld am Ende anlegen (sichtbar, mehrzeilig, nicht privat). */
export function addField(s: Snapshot, name: string): Snapshot {
  const def: FieldDef = {
    id: `field-${uid()}`,
    name: name.trim(),
    order: s.fieldDefs.length,
    multiline: true,
    rows: FIELD_ROWS_DEFAULT,
    hidden: false,
    private: false,
  }
  return { ...s, fieldDefs: normalize([...s.fieldDefs, def]) }
}

export function renameField(s: Snapshot, id: string, name: string): Snapshot {
  const trimmed = name.trim()
  if (!trimmed) return s
  return patchField(s, id, { name: trimmed })
}

export function setFieldMultiline(s: Snapshot, id: string, multiline: boolean): Snapshot {
  return patchField(s, id, { multiline })
}

/** Höhe in Zeilen, auf den erlaubten Bereich begrenzt. */
export function setFieldRows(s: Snapshot, id: string, rows: number): Snapshot {
  if (!Number.isFinite(rows)) return s
  const clamped = Math.min(FIELD_ROWS_MAX, Math.max(FIELD_ROWS_MIN, Math.round(rows)))
  return patchField(s, id, { rows: clamped })
}

/** Platzhalter setzen; '' entfernt ihn ausdrücklich (auch bei Standardfeldern). */
export function setFieldPlaceholder(s: Snapshot, id: string, placeholder: string): Snapshot {
  return patchField(s, id, { placeholder: placeholder.trim() })
}

export function setFieldHidden(s: Snapshot, id: string, hidden: boolean): Snapshot {
  return patchField(s, id, { hidden })
}

export function setFieldPrivate(s: Snapshot, id: string, isPrivate: boolean): Snapshot {
  return patchField(s, id, { private: isPrivate })
}

/** Feld in der Reihenfolge um eine Position verschieben. */
export function moveField(s: Snapshot, id: string, dir: -1 | 1): Snapshot {
  const ordered = normalize(s.fieldDefs)
  const idx = ordered.findIndex((d) => d.id === id)
  const target = idx + dir
  if (idx < 0 || target < 0 || target >= ordered.length) return s
  const swapped = [...ordered]
  ;[swapped[idx], swapped[target]] = [swapped[target], swapped[idx]]
  return { ...s, fieldDefs: swapped.map((d, i) => ({ ...d, order: i })) }
}

/** Rolle des Felds im Übungsmodus (Frage / Auflösung / nicht zeigen). */
export function setFieldPracticeRole(s: Snapshot, id: string, role: PracticeRole): Snapshot {
  return patchField(s, id, { practiceRole: role })
}
