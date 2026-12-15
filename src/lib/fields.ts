import type { Case, FieldDef } from '@/lib/types'

/**
 * Strukturierte Felder: feste IDs der Standardfelder + reine Lese-Hilfen.
 *
 * Die Standardfelder sind ganz normale, umbenenn- und ausblendbare Felder; die
 * festen IDs erlauben nur, gezielt darauf zu verweisen (z. B. Filter
 * „Mit Notizen", goldgelbe Hervorhebung des Notizfelds).
 */
export const DESCRIPTION_FIELD_ID = 'field-description'
export const NOTES_FIELD_ID = 'field-notes'

/**
 * Sprachdatei-Schlüssel des Standard-Platzhalters eines Felds (nur für die
 * Standardfelder), sonst null.
 */
export function defaultPlaceholderKey(
  fieldId: string,
): 'seed.field.description.placeholder' | 'seed.field.notes.placeholder' | null {
  if (fieldId === DESCRIPTION_FIELD_ID) return 'seed.field.description.placeholder'
  if (fieldId === NOTES_FIELD_ID) return 'seed.field.notes.placeholder'
  return null
}

/**
 * Wirksamer Platzhalter: eigener Wert (auch '' = bewusst keiner), sonst der
 * Standard aus der Sprachdatei (über `translateKey`), sonst ''.
 */
export function effectivePlaceholder(
  def: FieldDef,
  translateKey: (key: NonNullable<ReturnType<typeof defaultPlaceholderKey>>) => string,
): string {
  if (def.placeholder !== undefined) return def.placeholder
  const key = defaultPlaceholderKey(def.id)
  return key ? translateKey(key) : ''
}

/** Felder in Anzeigereihenfolge (stabil, ohne die Eingabe zu verändern). */
export function orderedFields(defs: FieldDef[]): FieldDef[] {
  return [...defs].sort((a, b) => a.order - b.order)
}

/** Sichtbare Felder in Anzeigereihenfolge. Ausgeblendete behalten ihre Werte. */
export function visibleFields(defs: FieldDef[]): FieldDef[] {
  return orderedFields(defs).filter((d) => !d.hidden)
}

/** Text eines Felds ('' wenn leer/nicht vorhanden). */
export function fieldText(c: Case, fieldId: string): string {
  return c.fields[fieldId] ?? ''
}

/** Ist das Feld sichtbar (existiert und ist nicht ausgeblendet)? */
export function isFieldVisible(defs: FieldDef[], fieldId: string): boolean {
  return defs.some((d) => d.id === fieldId && !d.hidden)
}

/** Notizen des Falls — nur wenn das Notizfeld sichtbar ist, sonst ''. */
export function visibleNotes(c: Case, defs: FieldDef[]): string {
  return isFieldVisible(defs, NOTES_FIELD_ID) ? fieldText(c, NOTES_FIELD_ID).trim() : ''
}

/** Ein ausgefülltes, sichtbares Feld eines Falls. */
export interface FieldEntry {
  def: FieldDef
  text: string
}

/** Kennung des Anzeige-Eintrags „Eigene Notiz" (kein echtes Feld). */
export const PERSONAL_NOTE_ID = 'personal-note'

/**
 * Hängt die eigene Notiz (Paket-Fälle, eigene Ebene neben dem Fall) als
 * Anzeige-Eintrag an. Leer → unverändert.
 */
export function withPersonalNote(entries: FieldEntry[], text: string | undefined, name: string): FieldEntry[] {
  const trimmed = text?.trim() ?? ''
  if (!trimmed) return entries
  const def: FieldDef = { id: PERSONAL_NOTE_ID, name, order: Number.MAX_SAFE_INTEGER, multiline: true, hidden: false, private: false }
  return [...entries, { def, text: trimmed }]
}

/** Alle sichtbaren, nicht-leeren Felder des Falls in Anzeigereihenfolge. */
export function filledVisibleFields(c: Case, defs: FieldDef[]): FieldEntry[] {
  const out: FieldEntry[] = []
  for (const def of visibleFields(defs)) {
    const text = fieldText(c, def.id).trim()
    if (text) out.push({ def, text })
  }
  return out
}

/**
 * Leittext eines Textfalls (Kachel, Vorschau): die Notizen, sonst das erste
 * ausgefüllte sichtbare Feld. '' wenn nichts sichtbar ausgefüllt ist.
 */
export function leadText(c: Case, defs: FieldDef[]): string {
  return visibleNotes(c, defs) || filledVisibleFields(c, defs)[0]?.text || ''
}

/** Texte der sichtbaren Felder für die Volltextsuche (ausgeblendete nicht). */
export function searchableFieldTexts(c: Case, defs: FieldDef[]): string[] {
  return visibleFields(defs).map((d) => fieldText(c, d.id))
}

/**
 * Feldwerte fürs Speichern bereinigen: trimmen, leere Felder weglassen.
 * Werte ausgeblendeter Felder bleiben erhalten (sie stehen in `values`, weil
 * das Formular mit ALLEN Werten des Falls startet).
 */
export function cleanFieldValues(values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [id, text] of Object.entries(values)) {
    const trimmed = text.trim()
    if (trimmed) out[id] = trimmed
  }
  return out
}
