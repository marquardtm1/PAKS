/**
 * Dünne UI-Aktion über `disconnectFile`: „Synchronisierung beenden" mit
 * Warn-Rückfrage. Zentralisiert, damit Kopfzeilen-Button und Settings-Modal
 * denselben Wortlaut und dasselbe Verhalten verwenden — keine Duplikation.
 *
 * Der Text muss für alle Zustände stimmen, in denen beendet werden kann
 * ('connected', aber auch 'needs-reconnect'/'error' in den Einstellungen) —
 * daher keine Aussage, dass die Datei den aktuellen Stand enthält.
 */
export function confirmEndSync(disconnect: () => Promise<void>): void {
  if (
    window.confirm(
      'Synchronisierung beenden?\n\n' +
        'Die Datendatei bleibt erhalten, wird aber nicht mehr aktualisiert. ' +
        'PAKS speichert danach nur noch im Browser (flüchtig) — bei ' +
        '„Browserdaten löschen" gehen spätere Änderungen verloren, sofern Sie ' +
        'nicht erneut synchronisieren oder eine Sicherung speichern.',
    )
  ) {
    void disconnect()
  }
}
