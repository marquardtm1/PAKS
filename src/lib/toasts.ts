// =============================================================================
// Eingeblendete Meldungen (Toasts) — rein, getestet
// =============================================================================
// Fehler und Warnungen bleiben stehen, bis man sie wegklickt. Hinweise und
// Bestätigungen verschwinden nach TOAST_MS, Meldungen mit Knopf (z. B.
// „Rückgängig“) nach TOAST_ACTION_MS. Solange die Maus darüber steht, läuft
// die Zeit nicht ab (ToastStack). Mehrere Meldungen stapeln sich.

export type ToastKind = 'error' | 'warning' | 'info' | 'success'

export interface ToastAction {
  label: string
  run: () => void
}

export interface Toast {
  id: number
  kind: ToastKind
  text: string
  action?: ToastAction
}

export const TOAST_MS = 8_000
export const TOAST_ACTION_MS = 10_000
/** Höchstens so viele Meldungen gleichzeitig. */
export const MAX_TOASTS = 5

/** Anzeigedauer; null = bleibt, bis man sie wegklickt. */
export function toastDuration(toast: Pick<Toast, 'kind' | 'action'>): number | null {
  if (toast.kind === 'error' || toast.kind === 'warning') return null
  return toast.action ? TOAST_ACTION_MS : TOAST_MS
}

/**
 * Neue Meldung unten anfügen. Eine gleiche Meldung (Art + Text) wird nicht
 * verdoppelt, sondern rückt mit neuer ID ans Ende (ihre Zeit beginnt neu).
 * Über MAX_TOASTS fällt zuerst die älteste, die von selbst verschwände, sonst
 * die älteste überhaupt.
 */
export function pushToast(list: readonly Toast[], toast: Toast): Toast[] {
  const next = [...list.filter((x) => !(x.kind === toast.kind && x.text === toast.text)), toast]
  while (next.length > MAX_TOASTS) {
    const i = next.findIndex((x) => toastDuration(x) !== null)
    next.splice(i >= 0 && i < next.length - 1 ? i : 0, 1)
  }
  return next
}

export function removeToast(list: readonly Toast[], id: number): Toast[] {
  return list.filter((x) => x.id !== id)
}
