import type { DragEvent } from 'react'

/**
 * Drag & Drop fürs Tagging, in beide Richtungen:
 *  - Kachel → Seitenleisten-Wert (CASE_DND_MIME, auch Mehrfachauswahl)
 *  - Seitenleisten-Wert → Kachel (TAG_DND_MIME)
 *
 * Jede Richtung hat ihren eigenen MIME-Typ. Drop-Ziele nehmen NUR den für sie
 * bestimmten Typ an: Werte nur Kachel-Drags, Kacheln nur Tag-Drags. Dateien von
 * außerhalb tragen keinen dieser Typen und werden von beiden ignoriert; sie
 * landen in den Ablageflächen der Dialoge bzw. — ohne offenen Dialog — in der
 * Fenster-Ablage (`fileDrop.ts`, `WindowFileDrop`). Ein späteres Umsortieren
 * der Seitenleiste (Backlog #14) bekommt ebenfalls einen eigenen Typ.
 */
export const CASE_DND_MIME = 'application/x-paks-case-id'

/**
 * Eine oder mehrere Fall-IDs im Drag ablegen (Mehrfachauswahl). Als JSON-Array,
 * damit ein Drop alle gezogenen Fälle gemeinsam taggen kann.
 */
export function setCaseDragData(e: DragEvent, caseIds: string[]): void {
  e.dataTransfer.setData(CASE_DND_MIME, JSON.stringify(caseIds))
  e.dataTransfer.effectAllowed = 'copy'
}

/** Die gezogenen Fall-IDs lesen. Toleriert das alte Einzel-ID-Format. */
export function getCaseDragIds(e: DragEvent): string[] {
  const raw = e.dataTransfer.getData(CASE_DND_MIME)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : []
  } catch {
    // Rückwärtskompatibel: früher wurde eine nackte ID gespeichert.
    return [raw]
  }
}

/** true, wenn der aktuelle Drag eine PAKS-Kachel trägt (für dragOver/drop-Filter). */
export function isCaseDrag(e: DragEvent): boolean {
  return e.dataTransfer.types.includes(CASE_DND_MIME)
}

/** MIME-Typ für das Ziehen eines Kategorie-Werts aus der Seitenleiste. */
export const TAG_DND_MIME = 'application/x-paks-tag'

/** Ein gezogener Kategorie-Wert. */
export interface TagDragData {
  groupId: string
  value: string
}

/** Einen Kategorie-Wert in den Drag legen (Seitenleiste → Kachel). */
export function setTagDragData(e: DragEvent, data: TagDragData): void {
  e.dataTransfer.setData(TAG_DND_MIME, JSON.stringify(data))
  e.dataTransfer.effectAllowed = 'copy'
}

/** Den gezogenen Kategorie-Wert lesen (null bei fremden/kaputten Daten). */
export function getTagDragData(e: DragEvent): TagDragData | null {
  try {
    const parsed: unknown = JSON.parse(e.dataTransfer.getData(TAG_DND_MIME))
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as TagDragData).groupId === 'string' &&
      typeof (parsed as TagDragData).value === 'string'
    ) {
      return parsed as TagDragData
    }
  } catch {
    // leer oder kein JSON
  }
  return null
}

/** true, wenn der aktuelle Drag einen Kategorie-Wert trägt. */
export function isTagDrag(e: DragEvent): boolean {
  return e.dataTransfer.types.includes(TAG_DND_MIME)
}
