/**
 * Verlauf kappen (Rückgängig/Wiederherstellen): alle Einträge bis einschließlich
 * des letzten, auf den `references` zutrifft, fallen weg. Die Stapel sind so
 * geordnet, dass der nächste Schritt am Ende liegt; ein Eintrag, der auf eine
 * gelöschte Datei verweist, darf nicht mehr erreichbar sein — und damit auch
 * keiner dahinter.
 */
export function dropThroughLast<T>(stack: readonly T[], references: (entry: T) => boolean): T[] {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (references(stack[i])) return stack.slice(i + 1)
  }
  return [...stack]
}
