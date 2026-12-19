/**
 * Weitergabe an andere (Pakete, PowerPoint-Export #45, später Bild-Export #22): EINE zentrale
 * Funktion entfernt alles Persönliche. Jeder Weg, auf dem Daten das eigene
 * PAKS verlassen und an andere gehen, MUSS hier durch.
 *
 * Nicht betroffen: die eigene Sicherung und der Sync-Ordner — die enthalten
 * bewusst auch private Felder (es sind die eigenen Daten).
 */
import type { Case, FieldDef, TagGroup } from '@/lib/types'
import { OWN_ORIGIN } from '@/lib/persistence/format'

/** Was weitergegeben werden darf: Fälle, Felddefinitionen und Kategorien. */
export interface ShareableData {
  cases: Case[]
  fieldDefs: FieldDef[]
  tagGroups?: TagGroup[]
}

export interface ShareOptions {
  /** IDs der Kategorien, die mitgehen (fehlt = alle übergebenen). */
  tagGroupIds?: readonly string[]
  /** Freie Stichwörter mitgeben (Standard: ja). */
  freeTags?: boolean
  /**
   * Paket-Fälle, die trotzdem mitgehen dürfen (PowerPoint-Export: Pakete mit
   * „Nutzung in Vorträgen erlaubt“). Fehlt = keiner. Private Felder werden
   * auch bei ihnen entfernt, die Herkunft neutralisiert — die Quellenangabe
   * baut der Aufrufer vorher aus der ursprünglichen Herkunft.
   */
  allowPackageCase?: (c: Case) => boolean
}

/** Warum ein Fall nicht weitergegeben wird. */
export type ExcludeReason = 'package' | 'video-ref'

export interface ShareResult {
  cases: Case[]
  fieldDefs: FieldDef[]
  tagGroups: TagGroup[]
  /** Nicht weitergegebene Fälle (für den Hinweis im Dialog). */
  excluded: { id: string; title: string; reason: ExcludeReason }[]
  /** Namen der zurückgehaltenen privaten Felder. */
  privateFieldNames: string[]
}

/**
 * Bereitet Daten zur Weitergabe auf. Die Eingabe wird nicht verändert.
 *
 * - Private Felder: Definition UND Werte entfernt; Werte ohne Definition
 *   (verwaist, Herkunft unklar) ebenso. Ausgeblendet ≠ privat: ausgeblendete
 *   Felder gehen mit (samt Übungs-Rolle).
 * - Paket-Fälle anderer Autoren gehen nicht mit (nur eigene Fälle), außer
 *   `allowPackageCase` lässt sie ausdrücklich zu.
 * - Video-Pfadverweise: die Datei liegt nicht in PAKS, der Pfad verrät die
 *   eigene Ordnerstruktur → Element entfernt; besteht der Fall nur daraus,
 *   geht er nicht mit.
 * - Herkunft wird neutralisiert, das Datei-Datum (`fileModified`) entfernt.
 * - Kategorien: nur die gewählten (Name, Farbe, Werteliste), Zuordnungen nur
 *   zu diesen; freie Stichwörter je nach Option.
 * - Markierungen gehen vollständig mit (inkl. Beschriftung und `solution`).
 * - Lernstand und eigene Notizen kommen in ShareableData gar nicht vor.
 */
export function stripForSharing(data: ShareableData, options: ShareOptions = {}): ShareResult {
  const fieldDefs = data.fieldDefs.filter((d) => !d.private)
  const privateFieldNames = data.fieldDefs.filter((d) => d.private).map((d) => d.name)
  const allowedFields = new Set(fieldDefs.map((d) => d.id))

  const allGroups = data.tagGroups ?? []
  const groupIds = new Set(options.tagGroupIds ?? allGroups.map((g) => g.id))
  const tagGroups = allGroups.filter((g) => groupIds.has(g.id))
  const keepFreeTags = options.freeTags ?? true

  const excluded: ShareResult['excluded'] = []
  const cases: Case[] = []
  for (const c of data.cases) {
    if (c.origin.kind === 'package' && !options.allowPackageCase?.(c)) {
      excluded.push({ id: c.id, title: c.title, reason: 'package' })
      continue
    }
    const items = c.items.filter((it) => it.kind !== 'video-ref')
    if (c.items.length > 0 && items.length === 0) {
      excluded.push({ id: c.id, title: c.title, reason: 'video-ref' })
      continue
    }
    const fields: Record<string, string> = {}
    for (const [id, text] of Object.entries(c.fields)) {
      if (allowedFields.has(id)) fields[id] = text
    }
    const groupValues: Record<string, string[]> = {}
    for (const [id, values] of Object.entries(c.groupValues)) {
      if (groupIds.has(id) && values.length > 0) groupValues[id] = values
    }
    const { fileModified: _fileModified, ...rest } = c
    cases.push({
      ...rest,
      origin: OWN_ORIGIN,
      fields,
      items: items.length === c.items.length ? c.items : items,
      groupValues,
      freeTags: keepFreeTags ? c.freeTags : [],
    })
  }
  return { cases, fieldDefs, tagGroups, excluded, privateFieldNames }
}
