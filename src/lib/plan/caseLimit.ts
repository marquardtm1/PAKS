import type { Snapshot } from '@/lib/persistence/format'
import { protectCaseContent } from '@/lib/integrity'
import { countOwnCases, isCountedCase, limitState } from './features'

// =============================================================================
// Fall-Grenze des Tarifs — angewandt in applyMutation für JEDEN Änderungsweg
// =============================================================================
// Rein und getestet. Regeln (Entscheidung 2026-12-16):
//
//   * Neue eigene Fälle nur, solange die Grenze nicht überschritten wird. Eine
//     Änderung, die die Zahl eigener Fälle über die Grenze hebt (oder sie über
//     der Grenze noch erhöht), wird GANZ verworfen — kein halber Import.
//   * Über der Grenze (vor der Änderung mehr eigene Fälle als erlaubt): nur
//     lesen. Ändert eine Mutation den Inhalt eines eigenen Falls, wird sie
//     GANZ verworfen — nicht nur der Inhaltsteil: Sonst ginge z. B. beim
//     Zusammenführen von Duplikaten (ein Fall geändert, die anderen gelöscht)
//     das Übernommene verloren. Erlaubt bleiben Löschen, Tags, eigene
//     Notizen, Lernstand, Einstellungen, Kategorien und Felder.
//   * Genau an der Grenze: Bearbeiten erlaubt, nur nichts Neues.
//   * Ganze Stände (replaceAll: Sicherung laden, Ordner-Stand übernehmen,
//     Paket installieren) prüft der Store gar nicht erst — sie bleiben immer
//     möglich, nichts geht verloren.

export type LimitBlock = 'add' | 'edit'

export interface CaseLimitResult {
  snapshot: Snapshot
  /** Was verworfen wurde; null = nichts. */
  blocked: LimitBlock | null
}

export function enforceCaseLimit(
  prev: Snapshot,
  next: Snapshot,
  limit: number | null,
): CaseLimitResult {
  if (limit === null || next.cases === prev.cases) return { snapshot: next, blocked: null }

  const before = countOwnCases(prev.cases)
  const after = countOwnCases(next.cases)
  if (after > limit && after > before) return { snapshot: prev, blocked: 'add' }

  if (limitState(before, limit) === 'over') {
    const { blocked } = protectCaseContent(prev, next, isCountedCase)
    if (blocked > 0) return { snapshot: prev, blocked: 'edit' }
  }
  return { snapshot: next, blocked: null }
}
