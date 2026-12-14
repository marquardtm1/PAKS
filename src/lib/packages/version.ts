/**
 * Paketversionen im Format „Haupt.Neben" (z. B. „1.0", „1.12", „2.3").
 * Verglichen wird numerisch je Teil: 1.10 ist neuer als 1.9.
 */

const VERSION_RE = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/

/** [Haupt, Neben] oder null bei ungültiger Eingabe. */
export function parseVersion(v: string): [number, number] | null {
  const m = VERSION_RE.exec(v.trim())
  return m ? [Number(m[1]), Number(m[2])] : null
}

export function isValidVersion(v: string): boolean {
  return parseVersion(v) !== null
}

/**
 * < 0: a älter als b · 0: gleich · > 0: a neuer als b.
 * Ungültige Versionen gelten als älter als jede gültige (und untereinander gleich).
 */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  if (!pa || !pb) return (pa ? 1 : 0) - (pb ? 1 : 0)
  return pa[0] - pb[0] || pa[1] - pb[1]
}

/** Vorschlag für die nächste Version: Neben + 1 („1.9" → „1.10"); ungültig → „1.0". */
export function nextMinorVersion(v: string): string {
  const p = parseVersion(v)
  return p ? `${p[0]}.${p[1] + 1}` : '1.0'
}

export const FIRST_VERSION = '1.0'
