/**
 * PowerPoint-Export (#45): Bild neu zeichnen — Markierungen einbrennen und/oder
 * verkleinern. Nur im Browser (Canvas). Die Geometrie entspricht der Anzeige in
 * PAKS (AnnotationLayer): Kontur unter der Farbe, Pfeilspitze als Dreieck,
 * Text mit Kontur, Nummern-Abzeichen.
 */
import type { Annotation } from '@/lib/types'
import {
  CONTOUR_PX,
  arrowHeadPoints,
  badgeCenter,
  colorHex,
  computeAnnotationIndices,
  contourColor,
  contrastInk,
  resolveStrokePx,
  resolveTextSize,
  swatchEdge,
} from '@/lib/annotations'
import { BADGE_FONT_PX, BADGE_R_PX } from './shapes'

const TEXT_FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif'

export interface RenderOptions {
  /** Einzubrennende Markierungen (leer = keine). */
  annotations: Annotation[]
  /** Bild-Pixel je Bildschirm-Pixel (imagePxPerScreenPx), für Strich und Abzeichen. */
  pxPerScreenPx: number
  /** Lange Kante höchstens so viele Pixel (fehlt = Originalgröße). */
  maxLong?: number
  /** Ausgabeformat; Vorgabe PNG. */
  mime?: 'image/png' | 'image/jpeg'
}

/** Zielgröße bei Verkleinerung auf `maxLong` (nie vergrößern). */
export function scaledSize(w: number, h: number, maxLong?: number): { w: number; h: number; scale: number } {
  const long = Math.max(w, h)
  const scale = maxLong && long > maxLong ? maxLong / long : 1
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)), scale }
}

export async function renderImage(source: Blob, options: RenderOptions): Promise<{ blob: Blob; w: number; h: number }> {
  const bitmap = await createImageBitmap(source)
  try {
    const { w, h, scale } = scaledSize(bitmap.width, bitmap.height, options.maxLong)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas nicht verfügbar')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, w, h)
    drawAnnotations(ctx, options.annotations, w, h, options.pxPerScreenPx * scale)
    const mime = options.mime ?? 'image/png'
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.92))
    if (!blob) throw new Error('Bild konnte nicht erzeugt werden')
    return { blob, w, h }
  } finally {
    bitmap.close()
  }
}

/** Markierungen auf eine Zeichenfläche der Größe w × h; k = Bild-Pixel je Bildschirm-Pixel. */
export function drawAnnotations(ctx: CanvasRenderingContext2D, list: Annotation[], w: number, h: number, k: number): void {
  const contour = CONTOUR_PX * k
  const long = Math.max(w, h)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const a of list) {
    const hex = colorHex(a.color)
    const ink = contourColor(a.color)
    const sw = resolveStrokePx(a.strokeWidth) * k
    if (a.type === 'arrow') {
      const x1 = a.x1 * w
      const y1 = a.y1 * h
      const x2 = a.x2 * w
      const y2 = a.y2 * h
      const head = arrowHeadPoints(x1, y1, x2, y2, sw)
      const poly = () => {
        ctx.beginPath()
        head.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
        ctx.closePath()
      }
      line(ctx, x1, y1, x2, y2, ink, sw + 2 * contour)
      poly()
      ctx.fillStyle = ink
      ctx.fill()
      ctx.strokeStyle = ink
      ctx.lineWidth = 2 * contour
      ctx.stroke()
      line(ctx, x1, y1, x2, y2, hex, sw)
      poly()
      ctx.fillStyle = hex
      ctx.fill()
    } else if (a.type === 'rect' || a.type === 'circle') {
      const path = () => {
        ctx.beginPath()
        if (a.type === 'rect') ctx.rect(a.x * w, a.y * h, a.w * w, a.h * h)
        else ctx.ellipse((a.x + a.w / 2) * w, (a.y + a.h / 2) * h, (a.w / 2) * w, (a.h / 2) * h, 0, 0, Math.PI * 2)
      }
      ctx.lineCap = 'butt'
      ctx.lineJoin = 'miter'
      path()
      ctx.strokeStyle = ink
      ctx.lineWidth = sw + 2 * contour
      ctx.stroke()
      path()
      ctx.strokeStyle = hex
      ctx.lineWidth = sw
      ctx.stroke()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
    } else if (a.type === 'text') {
      const text = (a.label ?? '').trim()
      if (!text) continue
      const fs = resolveTextSize(a.size) * long
      ctx.font = `600 ${fs}px ${TEXT_FONT}`
      ctx.textBaseline = 'top'
      text.split('\n').forEach((row, i) => {
        const x = a.x * w
        const y = a.y * h + i * fs * 1.2
        ctx.strokeStyle = ink
        ctx.lineWidth = 2 * contour
        ctx.strokeText(row, x, y)
        ctx.fillStyle = hex
        ctx.fillText(row, x, y)
      })
    }
  }
  // Nummern-Abzeichen
  const indices = computeAnnotationIndices(list)
  const r = BADGE_R_PX * k
  for (const a of list) {
    const n = indices.get(a.id)
    if (!n) continue
    const c = badgeCenter(a, w, h, r)
    ctx.beginPath()
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2)
    ctx.fillStyle = colorHex(a.color)
    ctx.fill()
    ctx.strokeStyle = swatchEdge(a.color) ?? '#0d1117'
    ctx.lineWidth = r * 0.16
    ctx.stroke()
    ctx.fillStyle = contrastInk(a.color)
    ctx.font = `700 ${BADGE_FONT_PX * k}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(n), c.x, c.y)
    ctx.textAlign = 'start'
  }
}

function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string, width: number) {
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}
