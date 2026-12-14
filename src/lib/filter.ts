/**
 * Reine Filter-/Such-Logik. Keine UI, kein State — nur Eingabe → Ausgabe,
 * damit sie testbar bleibt und Header/Sidebar/Grid dieselbe Quelle teilen.
 */
import type { Case, FieldDef, PersonalNote } from '@/lib/types'
import { isImageCase, isTextCase, isVideoCase } from '@/lib/caseMedia'
import { searchableFieldTexts, visibleNotes } from '@/lib/fields'

/**
 * Welcher Sidebar-Filter aktiv ist. Zwei Familien, die sich (vorerst) gegenseitig
 * ausschließen — immer nur EIN Filter aktiv:
 *  - Typ-Filter (Falltyp): all · images · videos · noteonly
 *  - Eigenschafts-Filter: notes (mit Notiz) · untagged (ohne Tags)
 *  - group: ein einzelner Tag-Wert
 *  - origin: Herkunft — eigene Fälle (packageId null) oder ein Paket
 * Das spätere Kombinieren (Typ × Eigenschaft × Tag-Werte) ist als eigenes
 * Filter-System im Backlog (CLAUDE.md) beschrieben.
 */
export type ActiveFilter =
  | { kind: 'all' }
  | { kind: 'images' }
  | { kind: 'videos' }
  | { kind: 'noteonly' }
  | { kind: 'notes' }
  | { kind: 'untagged' }
  | { kind: 'group'; groupId: string; value: string }
  | { kind: 'origin'; packageId: string | null }

/** Eigene Notizen (caseId → Notiz), v. a. zu Paket-Fällen. */
export type PersonalNotes = Record<string, PersonalNote>

/** Hat der Fall eine Notiz — im Notizfeld oder als eigene Notiz? */
function hasNotes(c: Case, fieldDefs: FieldDef[], notes: PersonalNotes): boolean {
  return visibleNotes(c, fieldDefs) !== '' || (notes[c.id]?.text.trim() ?? '') !== ''
}

function originMatches(c: Case, packageId: string | null): boolean {
  return packageId === null
    ? c.origin.kind === 'own'
    : c.origin.kind === 'package' && c.origin.packageId === packageId
}

/**
 * Ein Fall ist „ohne Tags", wenn er KEINERLEI Zuordnung trägt: keine Werte in
 * irgendeiner Tag-Gruppe und keine freien Tags. Arbeitsliste nach dem Massen-
 * import, um noch ungetaggte Fälle nachzutaggen.
 */
function isUntagged(c: Case): boolean {
  return (
    c.freeTags.length === 0 &&
    Object.values(c.groupValues).every((values) => values.length === 0)
  )
}

export function filterEquals(a: ActiveFilter, b: ActiveFilter): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'group' && b.kind === 'group') {
    return a.groupId === b.groupId && a.value === b.value
  }
  if (a.kind === 'origin' && b.kind === 'origin') return a.packageId === b.packageId
  return true
}

/**
 * Alle Suchziele eines Falls als ein Textblock (Schreibung erhalten): Titel,
 * die SICHTBAREN Felder, freie Tags, Kategorie-Werte und die eigene Notiz.
 * Ausgeblendete Felder werden nicht durchsucht.
 */
function searchableText(c: Case, fieldDefs: FieldDef[], notes: PersonalNotes): string {
  const groupValues = Object.values(c.groupValues).flat()
  return [
    c.title,
    ...searchableFieldTexts(c, fieldDefs),
    ...c.freeTags,
    ...groupValues,
    notes[c.id]?.text ?? '',
  ].join('\n')
}

export function filterCases(
  cases: Case[],
  query: string,
  filter: ActiveFilter,
  caseSensitive: boolean,
  fieldDefs: FieldDef[],
  personalNotes: PersonalNotes = {},
): Case[] {
  const raw = query.trim()
  // Teilwortsuche in beiden Modi; bei caseSensitive ohne Schreibungs-Normalisierung,
  // sodass „HIE" nicht im klein geschriebenen „…hie…" trifft.
  const q = caseSensitive ? raw : raw.toLowerCase()
  return cases.filter((c) => {
    if (q) {
      const text = searchableText(c, fieldDefs, personalNotes)
      const haystack = caseSensitive ? text : text.toLowerCase()
      if (!haystack.includes(q)) return false
    }
    switch (filter.kind) {
      case 'all':
        return true
      case 'images':
        // Echtes Bild und KEIN Video (Video-Thumbnails nicht mitzählen).
        return isImageCase(c)
      case 'videos':
        return isVideoCase(c)
      case 'noteonly':
        // Textfall: weder Bild noch Video.
        return isTextCase(c)
      case 'notes':
        return hasNotes(c, fieldDefs, personalNotes)
      case 'untagged':
        return isUntagged(c)
      case 'group':
        return (c.groupValues[filter.groupId] ?? []).includes(filter.value)
      case 'origin':
        return originMatches(c, filter.packageId)
    }
  })
}

/** Zähler für die feststehenden Ansichts-Filter (über den gesamten Bestand). */
export interface ViewCounts {
  all: number
  images: number
  videos: number
  noteOnly: number
  withNotes: number
  untagged: number
  /** Eigene Fälle (nicht aus einem Paket). */
  own: number
  /** Fälle je Paket-ID. */
  byPackage: Map<string, number>
}

export function viewCounts(
  cases: Case[],
  fieldDefs: FieldDef[],
  personalNotes: PersonalNotes = {},
): ViewCounts {
  let images = 0
  let videos = 0
  let noteOnly = 0
  let withNotes = 0
  let untagged = 0
  let own = 0
  const byPackage = new Map<string, number>()
  for (const c of cases) {
    if (c.origin.kind === 'package') {
      byPackage.set(c.origin.packageId, (byPackage.get(c.origin.packageId) ?? 0) + 1)
    } else own++
    // Typ ist eindeutig: Video · Bild · Textfall.
    if (isVideoCase(c)) videos++
    else if (isImageCase(c)) images++
    else noteOnly++
    if (hasNotes(c, fieldDefs, personalNotes)) withNotes++
    if (isUntagged(c)) untagged++
  }
  return { all: cases.length, images, videos, noteOnly, withNotes, untagged, own, byPackage }
}

/** Pro Tag-Gruppe: wie oft jeder Wert vorkommt (für die Sidebar-Counts). */
export function groupValueCounts(
  cases: Case[],
  groupId: string,
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const c of cases) {
    for (const value of c.groupValues[groupId] ?? []) {
      counts.set(value, (counts.get(value) ?? 0) + 1)
    }
  }
  return counts
}
