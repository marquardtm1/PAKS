/**
 * Zuschnitt (#41): ein Rechteck relativ zum Bild (0..1), gemeinsam für alle
 * Schichten eines Stapels. PAKS speichert nur den Ausschnitt, nie das Original
 * (Datenschutz: PACS-Overlays enthalten Patientendaten).
 */
export interface CropRect {
  x: number
  y: number
  w: number
  h: number
}

/** Pixel-Rechteck (ganze Zahlen, mindestens 1 × 1, innerhalb des Bildes). */
export interface PixelRect {
  x: number
  y: number
  w: number
  h: number
}

export const FULL_RECT: CropRect = { x: 0, y: 0, w: 1, h: 1 }

/**
 * Vorgeschlagener Ausschnitt (Knopf „Rand 10 % weg“, auch Anfangswert): an
 * jeder Seite 10 % weg, die Mitte 80 % × 80 % bleibt. Fest, ohne Bildanalyse —
 * PACS-Beschriftungen (Name, Datum, Klinik) stehen meist am Rand.
 */
export const PROPOSED_CROP: CropRect = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }

/** Kleinste Ausschnittgröße (relativ), damit kein versehentlicher Punkt entsteht. */
export const MIN_CROP = 0.02

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** Ganzes Bild (mit kleiner Toleranz für Rundung)? */
export function isFullRect(r: CropRect): boolean {
  const e = 1e-3
  return r.x <= e && r.y <= e && r.x + r.w >= 1 - e && r.y + r.h >= 1 - e
}

/**
 * Rechteck aus zwei Eckpunkten (beliebige Richtung), ins Bild begrenzt.
 * Zu kleine Rechtecke → null.
 */
export function rectFromPoints(ax: number, ay: number, bx: number, by: number): CropRect | null {
  const x1 = clamp01(Math.min(ax, bx))
  const y1 = clamp01(Math.min(ay, by))
  const x2 = clamp01(Math.max(ax, bx))
  const y2 = clamp01(Math.max(ay, by))
  if (x2 - x1 < MIN_CROP || y2 - y1 < MIN_CROP) return null
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

/** Rechteck verschieben, ohne das Bild zu verlassen. */
export function moveRect(r: CropRect, dx: number, dy: number): CropRect {
  return {
    ...r,
    x: Math.min(1 - r.w, Math.max(0, r.x + dx)),
    y: Math.min(1 - r.h, Math.max(0, r.y + dy)),
  }
}

export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

/** Rechteck an einem Anfasser ziehen (Gegenseite bleibt stehen). */
export function resizeRect(r: CropRect, handle: Handle, px: number, py: number): CropRect {
  let x1 = r.x
  let y1 = r.y
  let x2 = r.x + r.w
  let y2 = r.y + r.h
  const x = clamp01(px)
  const y = clamp01(py)
  if (handle.includes('w')) x1 = Math.min(x, x2 - MIN_CROP)
  if (handle.includes('e')) x2 = Math.max(x, x1 + MIN_CROP)
  if (handle.includes('n')) y1 = Math.min(y, y2 - MIN_CROP)
  if (handle.includes('s')) y2 = Math.max(y, y1 + MIN_CROP)
  x1 = clamp01(x1)
  y1 = clamp01(y1)
  x2 = clamp01(x2)
  y2 = clamp01(y2)
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

/** Relatives Rechteck → Pixel eines Bildes der Größe w × h. */
export function toPixelRect(r: CropRect, width: number, height: number): PixelRect {
  const x = Math.min(width - 1, Math.max(0, Math.round(r.x * width)))
  const y = Math.min(height - 1, Math.max(0, Math.round(r.y * height)))
  const x2 = Math.min(width, Math.max(x + 1, Math.round((r.x + r.w) * width)))
  const y2 = Math.min(height, Math.max(y + 1, Math.round((r.y + r.h) * height)))
  return { x, y, w: x2 - x, h: y2 - y }
}
