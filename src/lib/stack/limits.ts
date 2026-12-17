/**
 * Grenzen und Formate für Stapel (#41).
 *
 *  - Höchstens MAX_SLICES Schichten je Stapel: typische Serien haben 20–300
 *    Schichten; 500 PNG zu 512² sind ≈ 100 MB. Beim Betrachten bleiben nur
 *    die benachbarten Schichten dekodiert.
 *  - Hinweis ab CASE_SIZE_WARN Bytes je Fall (kein Verbot).
 */
export const MAX_SLICES = 500
export const CASE_SIZE_WARN = 200 * 1024 * 1024

/** Speicherformat einer Schicht. */
export type SliceFormat = 'png' | 'webp'

export const WEBP_QUALITY = 0.92

export function mimeOf(format: SliceFormat): string {
  return format === 'png' ? 'image/png' : 'image/webp'
}

/** Vorgabe: Bilder verlustfrei, Video-Bilder (schon verlustbehaftet) kompakt. */
export function defaultFormat(source: 'images' | 'video'): SliceFormat {
  return source === 'images' ? 'png' : 'webp'
}

/** Geschätzte Gesamtgröße aus einer Probe (Bytes einer kodierten Schicht). */
export function estimateTotal(sampleBytes: number, slices: number): number {
  return Math.max(0, Math.round(sampleBytes * slices))
}

/** Bildgrößen prüfen: häufigste Größe und die Indizes abweichender Bilder. */
export function checkSizes(sizes: readonly { w: number; h: number }[]): {
  size: { w: number; h: number } | null
  deviating: number[]
} {
  const counts = new Map<string, number>()
  for (const s of sizes) counts.set(`${s.w}x${s.h}`, (counts.get(`${s.w}x${s.h}`) ?? 0) + 1)
  let best: string | null = null
  for (const [k, n] of counts) if (best === null || n > counts.get(best)!) best = k
  if (best === null) return { size: null, deviating: [] }
  const [w, h] = best.split('x').map(Number)
  const deviating: number[] = []
  sizes.forEach((s, i) => {
    if (s.w !== w || s.h !== h) deviating.push(i)
  })
  return { size: { w, h }, deviating }
}

/** Schritte/Bereich für die Video-Umwandlung: welche Bildnummern (0-basiert)? */
export function pickFrames(total: number, from: number, to: number, step: number): number[] {
  const a = Math.max(0, Math.min(total - 1, Math.floor(from)))
  const b = Math.max(a, Math.min(total - 1, Math.floor(to)))
  const st = Math.max(1, Math.floor(step))
  const out: number[] = []
  for (let i = a; i <= b; i += st) out.push(i)
  return out
}

/** Bytes lesbar (KB/MB). */
export function formatBytes(bytes: number, locale = 'de'): string {
  const fmt = (v: number, d: number) =>
    v.toLocaleString(locale, { maximumFractionDigits: d, minimumFractionDigits: 0 })
  if (bytes < 1024 * 1024) return `${fmt(Math.max(1, bytes / 1024), 0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${fmt(bytes / (1024 * 1024), 1)} MB`
  return `${fmt(bytes / (1024 * 1024 * 1024), 2)} GB`
}
