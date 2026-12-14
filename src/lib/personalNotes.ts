/**
 * Eigene Notizen — eine Ebene neben dem Fall (wie der Lernstand), damit sie
 * Paket-Aktualisierungen überstehen und nie weitergegeben werden.
 */
import type { Snapshot } from '@/lib/persistence/format'

/** Eigene Notiz setzen; leerer Text entfernt sie. Unverändert → derselbe Stand. */
export function setPersonalNote(s: Snapshot, caseId: string, text: string, now: number): Snapshot {
  const trimmed = text.trim()
  const current = s.personalNotes[caseId]
  if ((current?.text ?? '') === trimmed) return s
  const personalNotes = { ...s.personalNotes }
  if (trimmed) personalNotes[caseId] = { text: trimmed, updated: now }
  else delete personalNotes[caseId]
  return { ...s, personalNotes }
}
