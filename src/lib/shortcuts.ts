// =============================================================================
// Tastenkürzel der Hauptansicht
// =============================================================================
// Einzeltasten ohne Strg/Alt/Cmd, damit sie keine Browser-Kürzel überdecken
// (Strg+N, Strg+I usw. lassen sich im Browser ohnehin nicht abfangen):
//   N  Fall hinzufügen · I  Importieren · U  Üben · D  Diashow
//   F oder /  Suche (/ braucht auf deutscher und Schweizer Tastatur Umschalt+7)
//   Strg+S (Cmd+S)  Sicherung speichern — ersetzt „Seite speichern“ des Browsers
// Wann sie gelten (kein Dialog, keine Großansicht, kein Eingabefeld), regelt
// AppShell; hier nur die Zuordnung Taste → Befehl. Rein, getestet.

export type ShortcutAction = 'addCase' | 'import' | 'practice' | 'slideshow' | 'search' | 'saveBackup'

export interface KeyLike {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}

const SINGLE: Record<string, ShortcutAction> = {
  n: 'addCase',
  i: 'import',
  u: 'practice',
  d: 'slideshow',
  f: 'search',
}

export function shortcutFor(e: KeyLike): ShortcutAction | null {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
    return 'saveBackup'
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return null
  // „/“ entsteht je nach Tastatur mit oder ohne Umschalt.
  if (e.key === '/') return 'search'
  if (e.shiftKey) return null
  return SINGLE[e.key] ?? null
}
