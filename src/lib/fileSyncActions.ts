/**
 * Dünne UI-Aktion über `disconnectFile`: „Synchronisierung beenden" mit
 * Warn-Rückfrage. Zentralisiert, damit Kopfzeilen-Button und Settings-Modal
 * dasselbe Verhalten verwenden. Den Text (`t('sync.endConfirm')`) reicht der
 * Aufrufer herein — er muss für alle Zustände stimmen, in denen beendet werden
 * kann ('connected', aber auch 'needs-reconnect'/'error' in den Einstellungen).
 */
export function confirmEndSync(disconnect: () => Promise<void>, message: string): void {
  if (window.confirm(message)) void disconnect()
}
