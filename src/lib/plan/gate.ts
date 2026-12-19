// =============================================================================
// Zugang: PAKS liegt komplett hinter der Anmeldung (Entscheidung 2026-12-19)
// =============================================================================
// Rein und getestet. Ohne Anmeldung zeigt PAKS nur den Anmeldebildschirm
// (SignInScreen); liegen schon Fälle auf dem Gerät, dazu „Sicherung speichern“
// und „Daten löschen“. Einmal angemeldet, bleibt PAKS nutzbar — auch offline
// und bei nicht erreichbarem Hub (`hasAccount`, lib/plan/entitlement.ts), bis
// zum Abmelden in PAKS.

export type AccessState =
  /** Angemeldet (oder kein Hub konfiguriert): die App. */
  | 'app'
  /** Noch nie angemeldet, erste Abfrage läuft: ruhiger Ladezustand. */
  | 'checking'
  /** Nicht angemeldet: Anmeldebildschirm. */
  | 'signIn'

export function accessState(input: {
  /** VITE_HUB_URL gesetzt? Ohne Hub gibt es kein Konto (Entwicklung). */
  hubConfigured: boolean
  /** In diesem Browser angemeldet und nicht in PAKS abgemeldet? */
  hasAccount: boolean
  /** Erste Abfrage beim Hub abgeschlossen (mit oder ohne Antwort)? */
  ready: boolean
}): AccessState {
  if (!input.hubConfigured || input.hasAccount) return 'app'
  return input.ready ? 'signIn' : 'checking'
}
