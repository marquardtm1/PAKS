// =============================================================================
// Meldungs-Kanal: Code außerhalb von AppShell meldet, AppShell zeigt an
// =============================================================================
// Für Abläufe ohne Zugriff auf die Anzeige (lib-Code wie backupActions, der
// Store). Meldungen, die vor dem Start der Anzeige kommen, werden gepuffert
// und beim Anmelden nachgereicht. Regeln der Anzeige: lib/toasts.ts.

import type { ToastAction, ToastKind } from './toasts'

export interface Notification {
  text: string
  kind: ToastKind
  action?: ToastAction
}

type Listener = (n: Notification) => void

let listener: Listener | null = null
const buffer: Notification[] = []
/** Puffer begrenzt — falls nie eine Anzeige startet. */
const MAX_BUFFER = 20

export function notify(text: string, kind: ToastKind = 'info', action?: ToastAction): void {
  const n: Notification = { text, kind, action }
  if (listener) {
    listener(n)
    return
  }
  buffer.push(n)
  if (buffer.length > MAX_BUFFER) buffer.shift()
}

/** Anzeige anmelden (eine zur Zeit); reicht Gepuffertes nach. Liefert die Abmeldung. */
export function subscribeNotifications(next: Listener): () => void {
  listener = next
  for (const n of buffer.splice(0)) next(n)
  return () => {
    if (listener === next) listener = null
  }
}
