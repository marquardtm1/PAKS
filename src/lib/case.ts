/**
 * Anlegen neuer Fälle — die eine Stelle, an der Defaults für v2-Felder
 * (fields, items, origin) gesetzt werden.
 */
import type { Case } from '@/lib/types'
import { OWN_ORIGIN } from '@/lib/persistence/format'
import { uid } from '@/lib/id'

/** Eingaben für einen neuen Fall; alles, was fehlt, bekommt einen Default. */
export type NewCaseData = Pick<Case, 'title'> &
  Partial<Omit<Case, 'id' | 'created' | 'updated'>>

/** Neuer eigener Fall mit frischer ID und Zeitstempel `now`. */
export function createCase(data: NewCaseData, now = Date.now()): Case {
  return {
    description: '',
    notes: '',
    image: null,
    groupValues: {},
    freeTags: [],
    fields: {},
    items: [],
    origin: OWN_ORIGIN,
    ...data,
    id: uid(),
    created: now,
    updated: now,
  }
}
