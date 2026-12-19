/**
 * PowerPoint-Export (#45): Markierungen als bearbeitbare PowerPoint-Formen.
 * Rein, getestet. Maße in Zoll (Lage) und pt (Strich, Schrift).
 *
 * Maßstab: In PAKS ist die Strichstärke auf den Bildschirm bezogen (CSS-px,
 * #24). Für die Folie gilt eine Folie auf einem Full-HD-Bildschirm als
 * Bezug: 1920 px auf 13,333 Zoll = 144 px je Zoll, also 1 px = 0,5 pt.
 * Text-Markierungen wachsen mit dem Bild (Anteil der langen Bildkante).
 *
 * Formen ohne Kontur (Entscheidung Nutzer 2026-12-19): ein Schein ohne
 * Versatz wirkte in PowerPoint wie ein Schatten. Text behält eine echte
 * Schriftkontur (dünn, dunkel; bei Schwarz hell), damit er lesbar bleibt.
 * Eingebrannt bleibt die Kontur wie in PAKS (burn.ts).
 */
import type { Annotation } from '@/lib/types'
import {
  CONTOUR_PX,
  badgeCenter,
  colorHex,
  computeAnnotationIndices,
  contrastInk,
  resolveStrokePx,
  resolveTextSize,
} from '@/lib/annotations'
import type { Box } from './plan'

/** Bildschirm-Pixel je Zoll auf der Folie (Full HD). */
export const SCREEN_PX_PER_INCH = 1920 / 13.333
/** pt je Bildschirm-Pixel. */
export const PT_PER_SCREEN_PX = 72 / SCREEN_PX_PER_INCH

/** Radius und Schrift des Nummern-Abzeichens auf dem Bildschirm (wie in PAKS). */
export const BADGE_R_PX = 8
export const BADGE_FONT_PX = 11

export type ShapeSpec =
  | {
      kind: 'line'
      /** Umrissbox der Linie; flipH/flipV geben die Richtung an (Spitze am Ende). */
      x: number
      y: number
      w: number
      h: number
      flipH: boolean
      flipV: boolean
      color: string
      widthPt: number
    }
  | { kind: 'rect' | 'ellipse'; x: number; y: number; w: number; h: number; color: string; widthPt: number }
  | {
      kind: 'text'
      x: number
      y: number
      w: number
      h: number
      text: string
      fontPt: number
      color: string
      outlineColor: string
      outlinePt: number
    }
  | { kind: 'badge'; x: number; y: number; d: number; fill: string; ink: string; edge: string; n: number; fontPt: number }

/** Geschätzte Breite einer Textzeile (Zoll) bei mittlerer Zeichenbreite 0,6 em. */
function textWidth(text: string, fontPt: number): number {
  const longest = Math.max(...text.split('\n').map((l) => l.length), 1)
  return (longest * fontPt * 0.6) / 72
}

/**
 * Markierungen eines Bildes als Formen. `box` = Lage des Bildes auf der Folie
 * (Zoll), `naturalW/H` die Pixelgröße des Bildes.
 */
export function annotationShapes(annotations: Annotation[], box: Box, naturalW: number, naturalH: number): ShapeSpec[] {
  const out: ShapeSpec[] = []
  const at = (fx: number, fy: number) => ({ x: box.x + fx * box.w, y: box.y + fy * box.h })
  const longIn = Math.max(box.w, box.h)
  const longPx = Math.max(naturalW, naturalH) || 1
  // Pixel des Bildes → Zoll auf der Folie (für Text-Größen in Bild-Einheiten).
  const inPerImagePx = longIn / longPx

  for (const a of annotations) {
    const hex = colorHex(a.color).toUpperCase()
    const widthPt = resolveStrokePx(a.strokeWidth) * PT_PER_SCREEN_PX
    if (a.type === 'arrow') {
      const p1 = at(a.x1, a.y1)
      const p2 = at(a.x2, a.y2)
      out.push({
        kind: 'line',
        x: Math.min(p1.x, p2.x),
        y: Math.min(p1.y, p2.y),
        w: Math.abs(p2.x - p1.x),
        h: Math.abs(p2.y - p1.y),
        flipH: p2.x < p1.x,
        flipV: p2.y < p1.y,
        color: hex,
        widthPt,
      })
    } else if (a.type === 'circle' || a.type === 'rect') {
      const p = at(a.x, a.y)
      out.push({
        kind: a.type === 'circle' ? 'ellipse' : 'rect',
        x: p.x,
        y: p.y,
        w: a.w * box.w,
        h: a.h * box.h,
        color: hex,
        widthPt,
      })
    } else if (a.type === 'text') {
      const text = (a.label ?? '').trim()
      if (!text) continue
      const fontPt = resolveTextSize(a.size) * longPx * inPerImagePx * 72
      const p = at(a.x, a.y)
      const lines = text.split('\n').length
      out.push({
        kind: 'text',
        x: p.x,
        y: p.y,
        w: textWidth(text, fontPt) + 0.1,
        h: (lines * fontPt * 1.25) / 72,
        text,
        fontPt,
        color: hex,
        outlineColor: a.color === 'black' ? '#FFFFFF' : '#000000',
        outlinePt: 2 * CONTOUR_PX * PT_PER_SCREEN_PX,
      })
    }
  }

  // Nummern wie in PAKS: nur bei mehreren gleichen Formen gleicher Farbe.
  const indices = computeAnnotationIndices(annotations)
  const rIn = BADGE_R_PX / SCREEN_PX_PER_INCH
  for (const a of annotations) {
    const n = indices.get(a.id)
    if (!n) continue
    const c = badgeCenter(a, box.w, box.h, rIn)
    out.push({
      kind: 'badge',
      x: box.x + c.x - rIn,
      y: box.y + c.y - rIn,
      d: 2 * rIn,
      fill: colorHex(a.color).toUpperCase(),
      ink: contrastInk(a.color).toUpperCase(),
      edge: a.color === 'black' ? '#FFFFFF' : '#0D1117',
      n,
      fontPt: BADGE_FONT_PX * PT_PER_SCREEN_PX,
    })
  }
  return out
}

/**
 * Für das Einbrennen: Bild-Pixel je Bildschirm-Pixel, wenn das Bild in `box`
 * (Zoll) auf einer Full-HD-Folie steht. Strichstärken in PAKS-px × Faktor =
 * Strich in Bild-Pixeln.
 */
export function imagePxPerScreenPx(box: Box, naturalW: number, naturalH: number): number {
  const longIn = Math.max(box.w, box.h)
  const longPx = Math.max(naturalW, naturalH)
  return longIn > 0 ? longPx / (longIn * SCREEN_PX_PER_INCH) : 1
}
