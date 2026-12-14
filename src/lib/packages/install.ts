/**
 * Installieren, Aktualisieren und Deinstallieren von Paketen — reine
 * Funktionen über dem Stand. Die Oberfläche zeigt zuerst `planInstall`
 * (Vorschau) und wendet dann `applyInstall` als ganzen Stand an (replaceAll:
 * umgeht den Schreibschutz bewusst, ist mit Strg+Z als Ganzes rückgängig).
 *
 * Regeln:
 *  - Fall-ID = pkg:<paketId>:<quellId> → Lernstand und eigene Notiz hängen
 *    daran und überstehen jedes Update.
 *  - Felder: Abgleich über die ID (Standardfelder sind überall gleich);
 *    fehlende werden angelegt (inkl. Übungs-Rolle), vorhandene bleiben, wie
 *    der Nutzer sie eingestellt hat.
 *  - Kategorien: Abgleich über den Namen (ohne Groß-/Kleinschreibung);
 *    fehlende Werte werden ergänzt, unbekannte Gruppen angelegt. Danach sind
 *    es die Kategorien des Nutzers.
 *  - Update: Inhalt (Titel, Felder, Bilder samt Markierungen) aus der neuen
 *    Version, die TAGS DES NUTZERS bleiben unverändert; neue Fälle bekommen
 *    die Paket-Tags; entfallene Fälle werden entfernt (auch mit Lernstand oder
 *    eigener Notiz — die Vorschau nennt sie); vom Nutzer gelöschte Fälle
 *    (excludedSourceIds) kommen nicht zurück, außer `restoreExcluded`.
 *  - Deinstallieren: alle Fälle des Pakets samt Lernstand und eigener Notiz;
 *    Felder und Kategorien bleiben (sie gehören jetzt dem Nutzer).
 */
import type { Case, CaseOrigin, FieldDef, PackageInfo, TagGroup } from '@/lib/types'
import type { Snapshot } from '@/lib/persistence/format'
import { pruneOrphans } from '@/lib/integrity'
import type { PackageFile } from './packageFile'
import { isFromPackage, packageCaseId } from './ids'
import { compareVersions } from './version'

export type InstallMode = 'install' | 'update' | 'same' | 'downgrade'

export interface CaseRef {
  id: string
  title: string
}

export interface RemovedCaseRef extends CaseRef {
  hasLearning: boolean
  hasNote: boolean
}

export interface InstallPlan {
  mode: InstallMode
  /** Bisher installierte Fassung (bei Update/gleich/Rückstufung). */
  installed?: PackageInfo
  /** Das Paket stammt vom Nutzer selbst (Dubletten-Warnung). */
  ownPackage: boolean
  added: CaseRef[]
  changed: CaseRef[]
  unchanged: CaseRef[]
  /** Fälle, die in der neuen Version fehlen und entfernt werden. */
  removed: RemovedCaseRef[]
  /** Im Paket enthalten, vom Nutzer aber gelöscht → bleiben weg. */
  skipped: CaseRef[]
  /** Neu angelegte Felder (Namen). */
  newFields: string[]
  /** Neu angelegte Kategorien (Namen). */
  newGroups: string[]
  /** Vorhandene Kategorien, die Werte dazubekommen. */
  extendedGroups: { name: string; values: string[] }[]
}

export interface InstallOptions {
  /** Vom Nutzer gelöschte Paket-Fälle wiederherstellen. */
  restoreExcluded?: boolean
}

/** Vorschau: was eine Installation/Aktualisierung bewirken würde. */
export function planInstall(
  s: Snapshot,
  file: PackageFile,
  options: InstallOptions = {},
): InstallPlan {
  return computeInstall(s, file, Date.now(), options).plan
}

/** Installation/Aktualisierung anwenden → neuer Stand. */
export function applyInstall(
  s: Snapshot,
  file: PackageFile,
  now: number,
  options: InstallOptions = {},
): Snapshot {
  return computeInstall(s, file, now, options).snapshot
}

function computeInstall(
  s: Snapshot,
  file: PackageFile,
  now: number,
  options: InstallOptions,
): { plan: InstallPlan; snapshot: Snapshot } {
  const { meta } = file
  const installed = s.packages.find((p) => p.id === meta.id)
  const mode: InstallMode = !installed
    ? 'install'
    : ((cmp) => (cmp > 0 ? 'update' : cmp === 0 ? 'same' : 'downgrade'))(
        compareVersions(meta.version, installed.version),
      )

  const { fieldDefs, newFields } = mergeFields(s.fieldDefs, file.fieldDefs)
  const { tagGroups, groupMap, newGroups, extendedGroups } = mergeGroups(s.tagGroups, file.tagGroups)

  const excluded = new Set(options.restoreExcluded ? [] : (installed?.excludedSourceIds ?? []))
  const existing = new Map<string, Case>()
  for (const c of s.cases) if (isFromPackage(c, meta.id)) existing.set(c.id, c)

  const added: CaseRef[] = []
  const changed: CaseRef[] = []
  const unchanged: CaseRef[] = []
  const skipped: CaseRef[] = []
  const incoming = new Map<string, Case>()
  for (const src of file.cases) {
    const id = packageCaseId(meta.id, src.id)
    const origin: CaseOrigin = {
      kind: 'package',
      packageId: meta.id,
      packageVersion: meta.version,
      sourceId: src.id,
    }
    const prev = existing.get(id)
    if (!prev && excluded.has(src.id)) {
      skipped.push({ id, title: src.title })
      continue
    }
    const content = {
      title: src.title,
      fields: src.fields,
      items: src.items,
      created: src.created,
      updated: src.updated,
    }
    if (prev) {
      const next: Case = {
        ...content,
        id,
        origin,
        groupValues: prev.groupValues, // Tags des Nutzers bleiben
        freeTags: prev.freeTags,
      }
      ;(sameContent(prev, next) ? unchanged : changed).push({ id, title: src.title })
      incoming.set(id, next)
    } else {
      added.push({ id, title: src.title })
      incoming.set(id, {
        ...content,
        id,
        origin,
        groupValues: remapGroupValues(src.groupValues, groupMap),
        freeTags: src.freeTags,
      })
    }
  }

  const removed: RemovedCaseRef[] = []
  for (const c of existing.values()) {
    if (incoming.has(c.id)) continue
    removed.push({
      id: c.id,
      title: c.title,
      hasLearning: (s.learning[c.id]?.reviews.length ?? 0) > 0,
      hasNote: !!s.personalNotes[c.id]?.text.trim(),
    })
  }

  // Reihenfolge: vorhandene Fälle an ihrer Stelle ersetzen, neue anhängen.
  const cases: Case[] = []
  for (const c of s.cases) {
    if (!existing.has(c.id)) cases.push(c)
    else if (incoming.has(c.id)) cases.push(incoming.get(c.id)!)
  }
  for (const [id, c] of incoming) if (!existing.has(id)) cases.push(c)

  const sourceIds = new Set(file.cases.map((c) => c.id))
  const info: PackageInfo = {
    ...meta,
    installedAt: installed?.installedAt ?? now,
    ...(installed ? { updatedAt: now } : {}),
    excludedSourceIds: options.restoreExcluded
      ? []
      : (installed?.excludedSourceIds ?? []).filter((id) => sourceIds.has(id)),
  }
  const packages = installed
    ? s.packages.map((p) => (p.id === meta.id ? info : p))
    : [...s.packages, info]

  const snapshot = pruneOrphans({ ...s, cases, fieldDefs, tagGroups, packages })
  const plan: InstallPlan = {
    mode,
    installed,
    ownPackage: s.authoredPackages.some((a) => a.id === meta.id),
    added,
    changed,
    unchanged,
    removed,
    skipped,
    newFields,
    newGroups,
    extendedGroups,
  }
  return { plan, snapshot }
}

function sameContent(a: Case, b: Case): boolean {
  const pick = (c: Case) => [c.title, c.fields, c.items]
  return JSON.stringify(pick(a)) === JSON.stringify(pick(b))
}

/** Fehlende Felder anlegen (über die ID); vorhandene bleiben unverändert. */
function mergeFields(
  mine: FieldDef[],
  theirs: FieldDef[],
): { fieldDefs: FieldDef[]; newFields: string[] } {
  const have = new Set(mine.map((d) => d.id))
  let order = mine.reduce((m, d) => Math.max(m, d.order + 1), 0)
  const add: FieldDef[] = []
  for (const d of [...theirs].sort((a, b) => a.order - b.order)) {
    if (have.has(d.id)) continue
    have.add(d.id)
    add.push({ ...d, order: order++, private: false })
  }
  return {
    fieldDefs: add.length ? [...mine, ...add] : mine,
    newFields: add.map((d) => d.name),
  }
}

const groupKey = (name: string) => name.trim().toLocaleLowerCase('de')

/** Kategorien über den Namen zusammenführen; Map Paket-ID → eigene ID. */
function mergeGroups(
  mine: TagGroup[],
  theirs: TagGroup[],
): {
  tagGroups: TagGroup[]
  groupMap: Map<string, string>
  newGroups: string[]
  extendedGroups: { name: string; values: string[] }[]
} {
  const byName = new Map(mine.map((g) => [groupKey(g.name), g]))
  const ids = new Set(mine.map((g) => g.id))
  const groupMap = new Map<string, string>()
  const patched = new Map<string, TagGroup>()
  const added: TagGroup[] = []
  const extendedGroups: { name: string; values: string[] }[] = []
  let order = mine.reduce((m, g) => Math.max(m, g.order + 1), 0)

  for (const g of [...theirs].sort((a, b) => a.order - b.order)) {
    const target = byName.get(groupKey(g.name))
    if (target) {
      groupMap.set(g.id, target.id)
      const current = patched.get(target.id) ?? target
      const missing = g.values.filter((v) => !current.values.includes(v))
      if (missing.length) {
        patched.set(target.id, { ...current, values: [...current.values, ...missing] })
        extendedGroups.push({ name: target.name, values: missing })
      }
      continue
    }
    let id = g.id
    for (let n = 2; ids.has(id); n++) id = `${g.id}-${n}`
    ids.add(id)
    const group: TagGroup = { ...g, id, order: order++ }
    added.push(group)
    byName.set(groupKey(g.name), group)
    groupMap.set(g.id, id)
  }
  return {
    tagGroups:
      patched.size || added.length ? [...mine.map((g) => patched.get(g.id) ?? g), ...added] : mine,
    groupMap,
    newGroups: added.map((g) => g.name),
    extendedGroups,
  }
}

function remapGroupValues(
  values: Record<string, string[]>,
  groupMap: Map<string, string>,
): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const [id, vals] of Object.entries(values)) {
    const target = groupMap.get(id)
    if (!target || vals.length === 0) continue
    out[target] = [...new Set([...(out[target] ?? []), ...vals])]
  }
  return out
}

// ── Deinstallieren ──────────────────────────────────────────────────────────

export interface UninstallPlan {
  cases: number
  withLearning: number
  withNotes: number
}

export function planUninstall(s: Snapshot, packageId: string): UninstallPlan {
  const ids = s.cases.filter((c) => isFromPackage(c, packageId)).map((c) => c.id)
  return {
    cases: ids.length,
    withLearning: ids.filter((id) => (s.learning[id]?.reviews.length ?? 0) > 0).length,
    withNotes: ids.filter((id) => !!s.personalNotes[id]?.text.trim()).length,
  }
}

/** Paket entfernen: Fälle samt Lernstand/Notiz; Felder und Kategorien bleiben. */
export function applyUninstall(s: Snapshot, packageId: string): Snapshot {
  return pruneOrphans({
    ...s,
    cases: s.cases.filter((c) => !isFromPackage(c, packageId)),
    packages: s.packages.filter((p) => p.id !== packageId),
  })
}
