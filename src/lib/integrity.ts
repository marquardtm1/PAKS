/**
 * Zentrale Schutzregeln, die bei JEDER Datenänderung gelten (vom Store in
 * applyMutation angewandt). Reine Funktionen — testbar ohne UI.
 *
 *  - Schreibschutz für Paket-Fälle: Inhalt bleibt, wie das Paket ihn liefert.
 *  - Lernstand ohne Fall wird entfernt (kein Datenmüll nach dem Löschen).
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
  if (next.cases === prev.cases) return { snapshot: next, blocked: 0 }
  const before = new Map<string, Case>()
  for (const c of prev.cases) if (isPackageCase(c)) before.set(c.id, c)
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

/**
 * Entfernt Lernstände, deren Fall nicht mehr existiert. Undo stellt einen
 * gelöschten Fall samt Lernstand wieder her, weil der Undo-Schritt den ganzen
 * vorherigen Stand enthält.
 */
export function pruneLearning(s: Snapshot): Snapshot {
  const ids = Object.keys(s.learning)
  if (ids.length === 0) return s
  const existing = new Set(s.cases.map((c) => c.id))
  if (ids.every((id) => existing.has(id))) return s
  const learning: Snapshot['learning'] = {}
  for (const id of ids) if (existing.has(id)) learning[id] = s.learning[id]
  return { ...s, learning }
}

/**
 * Stand für globales Rückgängig/Wiederherstellen: Daten aus `target`, aktuelle
 * Einstellungen bleiben. Der Lernstand wird NICHT zurückgedreht (er hat einen
 * eigenen Rückgängig-Verlauf in der Übungssitzung): aktuelle Einträge gewinnen,
 * Einträge aus `target` ergänzen (z. B. für einen wiederhergestellten Fall).
 * `full` (Rücknahme eines ganzen Stands, z. B. Sicherung laden) stellt alles
 * außer den Einstellungen exakt wieder her.
 */
export function restoreForUndo(target: Snapshot, current: Snapshot, full: boolean): Snapshot {
  const base: Snapshot = { ...target, settings: current.settings }
  if (full) return base
  return pruneLearning({ ...base, learning: { ...target.learning, ...current.learning } })
}
