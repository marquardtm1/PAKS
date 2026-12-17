// Tastatur in Menüs der Symbolleiste (Muster „Menu“ der ARIA-Praxis): Pfeile
// springen zum nächsten wählbaren Eintrag (am Ende wieder vorn), Pos1/Ende zum
// ersten/letzten. Nicht wählbare Einträge (gesperrt, Trennlinie) werden
// übersprungen. Rein, getestet.

export type MenuKey = 'ArrowDown' | 'ArrowUp' | 'Home' | 'End'

/**
 * Nächster Eintrag nach `key`. `enabled[i]` = Eintrag i ist wählbar;
 * `current` = aktuell fokussierter Eintrag oder -1. Ergebnis -1 = keiner wählbar.
 */
export function nextMenuIndex(enabled: readonly boolean[], current: number, key: MenuKey): number {
  const n = enabled.length
  if (!enabled.some(Boolean)) return -1
  if (key === 'Home') return enabled.indexOf(true)
  if (key === 'End') return enabled.lastIndexOf(true)
  const step = key === 'ArrowDown' ? 1 : -1
  let i = current < 0 ? (step === 1 ? -1 : n) : current
  for (let k = 0; k < n; k++) {
    i = (i + step + n) % n
    if (enabled[i]) return i
  }
  return -1
}
