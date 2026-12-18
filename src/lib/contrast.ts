// =============================================================================
// Kontrast: lesbare Schriftfarbe aus einer frei gewählten Farbe
// =============================================================================
// Kategorien (frei wählbare Gruppenfarbe) und Markierungen (Rot, Gelb, Grün,
// Blau, Weiß) färben auch Schrift. Damit sie in beiden Designs lesbar bleibt
// (WCAG AA, mindestens 4,5:1), wird die Farbe für Schrift so weit zum Weiß
// (dunkles Design) bzw. zum Schwarz (helles Design) gemischt, bis sie gegen
// die ungünstigste Fläche ausreicht. Der Farbton bleibt erkennbar; Flächen,
// Rahmen und Zeichnungen behalten die Originalfarbe.

import type { Theme } from './types'

/** Mindestkontrast für Schrift (WCAG AA, normale Schriftgröße). */
export const MIN_TEXT_CONTRAST = 4.5

/**
 * Ungünstigste Fläche, auf der solche Schrift steht: im dunklen Design der
 * Chip-Hintergrund (hellste dunkle Fläche), im hellen die Fläche surface-2.
 */
const WORST_BG: Record<Theme, string> = { dark: '#1f2d3d', light: '#eef1f5' }

type Rgb = [number, number, number]

export function parseHex(hex: string): Rgb | null {
  let h = hex.trim().replace(/^#/, '')
  if (h.length === 3) h = h.replace(/./g, (c) => c + c)
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb
}

function toHex(rgb: Rgb): string {
  return '#' + rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')
}

function luminance([r, g, b]: Rgb): number {
  const f = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

/** Kontrastverhältnis zweier Farben (1 … 21). Ungültige Farben → 1. */
export function contrastRatio(a: string, b: string): number {
  const x = parseHex(a)
  const y = parseHex(b)
  if (!x || !y) return 1
  const la = luminance(x)
  const lb = luminance(y)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/**
 * Farbe, die auf `bg` mindestens `min` Kontrast hat: unverändert, wenn sie
 * schon reicht, sonst schrittweise zum Weiß (dunkle Fläche) bzw. Schwarz
 * (helle Fläche) gemischt. Ungültige Farben bleiben, wie sie sind.
 */
export function readableOn(hex: string, bg: string, min = MIN_TEXT_CONTRAST): string {
  const rgb = parseHex(hex)
  const bgRgb = parseHex(bg)
  if (!rgb || !bgRgb) return hex
  if (contrastRatio(hex, bg) >= min) return hex
  const target: Rgb = luminance(bgRgb) < 0.18 ? [255, 255, 255] : [0, 0, 0]
  for (let step = 1; step <= 20; step++) {
    const a = step / 20
    const mixed = toHex(rgb.map((c, i) => c + (target[i] - c) * a) as Rgb)
    if (contrastRatio(mixed, bg) >= min) return mixed
  }
  return toHex(target)
}

/** Lesbare Schriftfarbe zu einer Kategorien- oder Markierungsfarbe im Design. */
export function readableText(hex: string, theme: Theme): string {
  return readableOn(hex, WORST_BG[theme])
}
