/**
 * PowerPoint-Export (#45), Schritt 1 der Kette: Welche Fälle in die Präsentation
 * gehen und mit welchen Inhalten. Rein, getestet.
 *
 * Quelle ist eine geordnete Liste von Fällen (Auswahl, Ansicht, ein Fall,
 * später eine Mappe #50); die Reihenfolge bleibt erhalten.
 *
 * Alles läuft über stripForSharing (private Felder samt Werten weg, Herkunft
 * neutral, Datei-Datum weg, Pfad-Videos weg). Paket-Fälle gehen nur mit, wenn
 * ihr Paket „Nutzung in Vorträgen erlaubt“ trägt — dann mit Quellenangabe.
 * Private Felder und die eigene Notiz kommen nur auf ausdrückliche Wahl dazu
 * (getrennt nachgereicht, stripForSharing bleibt unverändert). Der Lernstand
 * kommt nie vor.
 */
import type { Case, FieldDef, PackageInfo, PersonalNote, TagGroup } from '@/lib/types'
import { stripForSharing, type ExcludeReason } from '@/lib/sharing'
import { orderedFields } from '@/lib/fields'

/** Was der Export aus dem Stand braucht (kein Lernstand). */
export interface ExportContext {
  fieldDefs: FieldDef[]
  tagGroups: TagGroup[]
  packages: PackageInfo[]
  personalNotes: Record<string, PersonalNote>
}

export interface PrepareOptions {
  /** Private Felder und eigene Notiz mitnehmen („nicht für Vorträge gedacht“). */
  includePrivate?: boolean
  /** Freie Stichwörter mitnehmen (Standard: ja). */
  freeTags?: boolean
}

/** Quellenangabe eines Paket-Falls. */
export interface Attribution {
  packageName: string
  author: string
  license: string
}

/** Ein Text, der nur auf Wahl mitgeht (privates Feld oder eigene Notiz). */
export interface PrivateEntry {
  /** Feld-ID; bei der eigenen Notiz `null`. */
  fieldId: string | null
  name: string
  text: string
}

export interface ExportCase {
  /** Bereinigter Fall (stripForSharing). */
  case: Case
  /** Nur bei Paket-Fällen mit Erlaubnis. */
  attribution?: Attribution
  /** Leer, solange `includePrivate` nicht gewählt ist. */
  privateEntries: PrivateEntry[]
}

export type ExportExcludeReason = ExcludeReason | 'package-not-allowed'

export interface PrepareResult {
  cases: ExportCase[]
  /** Nicht private Felder (in Reihenfolge). */
  fieldDefs: FieldDef[]
  tagGroups: TagGroup[]
  /** Nicht übernommene Fälle mit Grund, in der Reihenfolge der Quelle. */
  excluded: { id: string; title: string; reason: ExportExcludeReason }[]
  /** Namen privater Felder, die (ohne Wahl) zurückbleiben und tatsächlich Werte hätten. */
  privateFieldNames: string[]
  /** Es gäbe eigene Notizen zu den Fällen (für den Hinweis im Dialog). */
  hasPersonalNotes: boolean
}

/** Paket eines Falls, sofern er aus einem installierten Paket stammt. */
function packageOf(c: Case, packages: PackageInfo[]): PackageInfo | undefined {
  const origin = c.origin
  return origin.kind === 'package' ? packages.find((p) => p.id === origin.packageId) : undefined
}

/** Darf dieser Paket-Fall in einen Vortrag? */
export function presentationAllowed(c: Case, packages: PackageInfo[]): boolean {
  return packageOf(c, packages)?.presentationUse === true
}

export function prepareExport(source: readonly Case[], ctx: ExportContext, options: PrepareOptions = {}): PrepareResult {
  const allow = (c: Case) => presentationAllowed(c, ctx.packages)
  const share = stripForSharing(
    { cases: [...source], fieldDefs: ctx.fieldDefs, tagGroups: ctx.tagGroups },
    { freeTags: options.freeTags ?? true, allowPackageCase: allow },
  )
  const byId = new Map(source.map((c) => [c.id, c]))
  const privateDefs = orderedFields(ctx.fieldDefs.filter((d) => d.private))

  const cases: ExportCase[] = share.cases.map((stripped) => {
    const original = byId.get(stripped.id)!
    const pkg = packageOf(original, ctx.packages)
    const privateEntries: PrivateEntry[] = []
    if (options.includePrivate) {
      for (const d of privateDefs) {
        const text = (original.fields[d.id] ?? '').trim()
        if (text) privateEntries.push({ fieldId: d.id, name: d.name, text })
      }
      const note = ctx.personalNotes[original.id]?.text.trim()
      if (note) privateEntries.push({ fieldId: null, name: '', text: note })
    }
    return {
      case: stripped,
      ...(pkg ? { attribution: { packageName: pkg.name, author: pkg.author, license: pkg.license } } : {}),
      privateEntries,
    }
  })

  const excluded = share.excluded.map((e) => ({
    ...e,
    reason: (e.reason === 'package' ? 'package-not-allowed' : e.reason) as ExportExcludeReason,
  }))

  const kept = share.cases.map((c) => byId.get(c.id)!)
  const privateFieldNames = privateDefs
    .filter((d) => kept.some((c) => (c.fields[d.id] ?? '').trim()))
    .map((d) => d.name)
  const hasPersonalNotes = kept.some((c) => !!ctx.personalNotes[c.id]?.text.trim())

  return {
    cases,
    fieldDefs: orderedFields(share.fieldDefs),
    tagGroups: share.tagGroups,
    excluded,
    privateFieldNames,
    hasPersonalNotes,
  }
}
