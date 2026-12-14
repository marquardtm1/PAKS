/**
 * Weitergabe an andere (Fallpakete, später Bild-Export #22): EINE zentrale
 * Funktion entfernt alles Persönliche. Jeder Weg, auf dem Daten das eigene
 * PAKS verlassen und an andere gehen, MUSS hier durch.
 *
 * Nicht betroffen: die eigene Sicherung und der Sync-Ordner — die enthalten
 * bewusst auch private Felder (es sind die eigenen Daten).
 */
import type { Case, FieldDef } from '@/lib/types'

/** Was weitergegeben werden darf: Fälle und die Felddefinitionen dazu. */
export interface ShareableData {
  cases: Case[]
  fieldDefs: FieldDef[]
}

/**
 * Entfernt private Felder (Definition UND Werte in jedem Fall) sowie Werte
 * ohne zugehörige Definition (verwaist, Herkunft unklar → nicht weitergeben).
 * Der Lernstand gehört nicht zu den weitergebbaren Daten und kommt in
 * ShareableData gar nicht vor. Die Eingabe wird nicht verändert.
 *
 * Hinweis: Ausgeblendet ≠ privat. Ausgeblendete Felder sind eine
 * Anzeige-Einstellung und werden mitgegeben; wer etwas zurückhalten will,
 * markiert es als privat.
 */
export function stripForSharing(data: ShareableData): ShareableData {
  const fieldDefs = data.fieldDefs.filter((d) => !d.private)
  const allowed = new Set(fieldDefs.map((d) => d.id))
  const cases = data.cases.map((c) => {
    const fields: Record<string, string> = {}
    for (const [id, text] of Object.entries(c.fields)) {
      if (allowed.has(id)) fields[id] = text
    }
    return { ...c, fields }
  })
  return { cases, fieldDefs }
}
