/**
 * Natürliche Sortierung von Dateinamen: Zahlen als Zahlen (bild2 vor bild10),
 * Groß-/Kleinschreibung und Akzente egal. Gleichstand → Codepunkt-Reihenfolge,
 * damit das Ergebnis eindeutig ist.
 */
export function naturalCompare(a: string, b: string, locale = 'de'): number {
  const collator = collatorFor(locale)
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0)
}

const collators = new Map<string, Intl.Collator>()
function collatorFor(locale: string): Intl.Collator {
  let c = collators.get(locale)
  if (!c) {
    c = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
    collators.set(locale, c)
  }
  return c
}

/** Nach Namen sortieren (neues Array), optional umgekehrt. */
export function sortByName<T>(
  items: readonly T[],
  nameOf: (item: T) => string,
  reverse = false,
  locale = 'de',
): T[] {
  const out = [...items].sort((x, y) => naturalCompare(nameOf(x), nameOf(y), locale))
  return reverse ? out.reverse() : out
}
