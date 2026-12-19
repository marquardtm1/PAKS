/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Basis des Hubs (Konto, Tarif), z. B. https://my.example.com. Fehlt = ohne Konto. */
  readonly VITE_HUB_URL?: string
  /** Externes Feedbackformular (Tally). Fehlt = kein Feedback-Link. */
  readonly VITE_FEEDBACK_URL?: string
  /** Basis der Rechtstexte (Impressum, Datenschutz, AGB …). Fehlt = Hauptdomain. */
  readonly VITE_LEGAL_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
