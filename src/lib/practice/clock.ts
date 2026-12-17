/**
 * Datum im Übungsmodus. „Heute" beginnt um Mitternacht Ortszeit; Fälligkeiten
 * gelten ab Beginn des Fälligkeitstags (Epoch-ms, im Karteikasten berechnet).
 *
 * Prüfschalter (nur Entwicklungsversion): `?heute=JJJJ-MM-TT` in der Adresse
 * verschiebt das Datum — die Uhrzeit bleibt die aktuelle. So lassen sich
 * wachsende Abstände testen, ohne Tage zu warten. In der Live-Version wirkungslos.
 */

/** Beginn des lokalen Tags (00:00 Ortszeit) zu einem Zeitpunkt. */
export function dayStart(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Tagesbeginn `days` Tage nach dem Tag von `ms` (sommerzeitfest über das Kalenderdatum). */
export function addDays(ms: number, days: number): number {
  const d = new Date(dayStart(ms))
  d.setDate(d.getDate() + days)
  return d.getTime()
}

/** Liegen zwei Zeitpunkte am selben lokalen Tag? */
export function sameDay(a: number, b: number): boolean {
  return dayStart(a) === dayStart(b)
}

/**
 * Wirksames „Jetzt": echte Zeit, in der Entwicklungsversion optional auf den
 * Tag aus `?heute=` verschoben (Uhrzeit bleibt). Ungültige Angaben werden ignoriert.
 */
export function resolveNow(search: string, isDev: boolean, realNow: number): number {
  if (!isDev) return realNow
  const raw = new URLSearchParams(search).get('heute')
  const match = raw && /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  if (!match) return realNow
  const target = new Date(realNow)
  target.setFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isNaN(target.getTime()) ? realNow : target.getTime()
}

/** „Jetzt" für den Übungsmodus (mit Prüfschalter in der Entwicklungsversion). */
export function practiceNow(): number {
  const search = typeof window === 'undefined' ? '' : window.location.search
  return resolveNow(search, import.meta.env.DEV, Date.now())
}
