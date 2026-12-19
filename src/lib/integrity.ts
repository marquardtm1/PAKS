/**
 * Zentrale Schutzregeln, die bei JEDER Datenänderung gelten (vom Store in
 * applyMutation angewandt). Reine Funktionen — testbar ohne UI.
 *
 *  - Schreibschutz für Paket-Fälle: Inhalt bleibt, wie das Paket ihn liefert.
 *  - Lernstand und eigene Notizen ohne Fall werden entfernt (kein Datenmüll).
 *  - Gelöschte Paket-Fälle werden im Paket vermerkt (Updates holen sie nicht zurück).
 */
import type { Case } from '@/lib/types'
import type { Snapshot } from '@/lib/persistence/format'

/** Stammt der Fall aus einem Paket (und ist damit schreibgeschützt)? */
export function isPackageCase(c: Case): boolean {
  return c.origin.kind === 'package'
}

/**
 * Was an einem Paket-Fall geändert werden DARF: die Einordnung in die eigenen
 * Kategorien (Tags). Alles andere — Titel, Felder, Bilder samt Markierungen,
 * Herkunft, Daten — bleibt so, wie das Paket es liefert. Begründung: Tags
 * hängen an den Kategorien des Nutzers (Umbenennen/Löschen einer Kategorie
 * wirkt auf alle Fälle); Inhalte gehören dem Paket.
 */
function withAllowedChanges(locked: Case, attempted: Case): Case {
  const tagsChanged =
    attempted.groupValues !== locked.groupValues || attempted.freeTags !== locked.freeTags
  if (!tagsChanged) return locked
  return {
    ...locked,
    groupValues: attempted.groupValues,
    freeTags: attempted.freeTags,
    updated: attempted.updated,
  }
}

/** Ergebnis der Schreibschutz-Prüfung. */
export interface ProtectResult {
  snapshot: Snapshot
  /** Anzahl Paket-Fälle, an denen eine Inhaltsänderung verworfen wurde. */
  blocked: number
}

/**
 * Wendet den Schreibschutz an: Für jeden Paket-Fall, der schon in `prev`
 * existierte, werden Inhaltsänderungen in `next` verworfen (Tags bleiben
 * änderbar, s. o.). Hinzufügen und Löschen von Fällen bleiben möglich —
 * Löschen entfernt nur die eigene Kopie, das Paket selbst ändert sich nicht.
 *
 * Ganze Stände (Sicherung laden, Datei-Stand übernehmen, später: Paket
 * installieren/aktualisieren) umgehen das bewusst über den Store.
 */
export function protectPackageCases(prev: Snapshot, next: Snapshot): ProtectResult {
  return protectCaseContent(prev, next, isPackageCase)
}

/**
 * Allgemeine Form des Schreibschutzes: Für jeden Fall aus `prev`, den
 * `isLocked` sperrt, werden Inhaltsänderungen in `next` verworfen; Tags
 * bleiben änderbar, Hinzufügen und Löschen bleiben möglich. Genutzt für
 * Paket-Fälle und für eigene Fälle über der Fall-Grenze des Tarifs
 * (lib/plan/caseLimit.ts).
 */
export function protectCaseContent(
  prev: Snapshot,
  next: Snapshot,
  isLocked: (c: Case) => boolean,
): ProtectResult {
  if (next.cases === prev.cases) return { snapshot: next, blocked: 0 }
  const before = new Map<string, Case>()
  for (const c of prev.cases) if (isLocked(c)) before.set(c.id, c)
  if (before.size === 0) return { snapshot: next, blocked: 0 }

  let blocked = 0
  let changed = false
  const cases = next.cases.map((c) => {
    const locked = before.get(c.id)
    if (!locked || c === locked) return c
    const allowed = withAllowedChanges(locked, c)
    if (contentDiffers(allowed, c)) {
      blocked++
      changed = true
      return allowed
    }
    return c
  })
  return { snapshot: changed ? { ...next, cases } : next, blocked }
}

/** Unterscheiden sich zwei Fassungen desselben Falls außerhalb der Tags? */
function contentDiffers(a: Case, b: Case): boolean {
  const strip = (c: Case) => ({ ...c, groupValues: null, freeTags: null, updated: null })
  return JSON.stringify(strip(a)) !== JSON.stringify(strip(b))
}

/** Behält nur Einträge, deren Fall existiert (unverändert → dasselbe Objekt). */
function keepExisting<T>(entries: Record<string, T>, existing: Set<string>): Record<string, T> {
  const ids = Object.keys(entries)
  if (ids.every((id) => existing.has(id))) return entries
  const out: Record<string, T> = {}
  for (const id of ids) if (existing.has(id)) out[id] = entries[id]
  return out
}

/**
 * Entfernt Lernstände und eigene Notizen, deren Fall nicht mehr existiert.
 * Undo stellt einen gelöschten Fall samt beidem wieder her, weil der
 * Undo-Schritt den ganzen vorherigen Stand enthält.
 */
export function pruneOrphans(s: Snapshot): Snapshot {
  const existing = new Set(s.cases.map((c) => c.id))
  const learning = keepExisting(s.learning, existing)
  const personalNotes = keepExisting(s.personalNotes, existing)
  if (learning === s.learning && personalNotes === s.personalNotes) return s
  return { ...s, learning, personalNotes }
}

/**
 * Merkt sich die Quell-IDs gelöschter Paket-Fälle im jeweiligen Paket
 * (`excludedSourceIds`), damit ein Update sie nicht zurückholt. Gilt für jeden
 * Löschweg (vom Store in applyMutation angewandt, nicht bei ganzen Ständen).
 * Pakete, die in `next` nicht mehr installiert sind, bleiben unberührt.
 */
export function trackDeletedPackageCases(prev: Snapshot, next: Snapshot): Snapshot {
  if (next.cases === prev.cases || next.packages.length === 0) return next
  const remaining = new Set(next.cases.map((c) => c.id))
  const removed = new Map<string, string[]>()
  for (const c of prev.cases) {
    if (c.origin.kind !== 'package' || remaining.has(c.id)) continue
    const list = removed.get(c.origin.packageId) ?? []
    list.push(c.origin.sourceId)
    removed.set(c.origin.packageId, list)
  }
  if (removed.size === 0) return next
  let changed = false
  const packages = next.packages.map((p) => {
    const ids = removed.get(p.id)
    if (!ids) return p
    const fresh = ids.filter((id) => !p.excludedSourceIds.includes(id))
    if (fresh.length === 0) return p
    changed = true
    return { ...p, excludedSourceIds: [...p.excludedSourceIds, ...fresh] }
  })
  return changed ? { ...next, packages } : next
}

/**
 * Stand für globales Rückgängig/Wiederherstellen: Daten aus `target`, aktuelle
 * Einstellungen bleiben. Der Lernstand wird NICHT zurückgedreht (er hat einen
 * eigenen Rückgängig-Verlauf in der Übungssitzung): aktuelle Einträge gewinnen,
 * Einträge aus `target` ergänzen (z. B. für einen wiederhergestellten Fall).
 * Eigene Notizen sind Inhalt und kommen — wie die Fälle — aus `target`;
 * die Liste selbst erstellter Pakete bleibt aktuell.
 * `full` (Rücknahme eines ganzen Stands, z. B. Sicherung laden) stellt alles
 * außer den Einstellungen exakt wieder her.
 */
export function restoreForUndo(target: Snapshot, current: Snapshot, full: boolean): Snapshot {
  const base: Snapshot = { ...target, settings: current.settings }
  if (full) return base
  // Selbst erstellte Pakete gehören zur Identität (gleiche Paket-ID für neue
  // Versionen) und werden nicht zurückgedreht.
  return pruneOrphans({
    ...base,
    authoredPackages: current.authoredPackages,
    learning: { ...target.learning, ...current.learning },
  })
}
