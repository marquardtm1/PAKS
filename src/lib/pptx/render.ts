/**
 * Folienbild so zeichnen, wie es importiert wird (#44): Zuschnitt aus
 * PowerPoint, Vierteldrehung, Spiegelung, optional ein eigener Zuschnitt
 * darauf. Gleiche Funktion für Vorschau (verkleinert) und Import (volle
 * Größe), damit die Vorschau genau zeigt, was abgelegt wird. Das Original
 * wird nur im Speicher dekodiert.
 */
import type { CropRect } from '@/lib/stack/crop'
import { isFullRect, toPixelRect } from '@/lib/stack/crop'
import type { PptxImage } from './read'

export interface Geometry {
  /** Ausschnitt im Original (Pixel). */
  sx: number
  sy: number
  sw: number
  sh: number
  /** Größe nach Drehung (Pixel, ohne Verkleinerung). */
  width: number
  height: number
}

/** Rein: Ausschnitt und Ausgabegröße aus Bildgröße, Zuschnitt und Drehung. */
export function geometryOf(w: number, h: number, img: Pick<PptxImage, 'crop' | 'quarterTurns'>): Geometry {
  const c = img.crop ?? { l: 0, t: 0, r: 0, b: 0 }
  const sx = Math.round(w * c.l)
  const sy = Math.round(h * c.t)
  const sw = Math.max(1, Math.min(w - sx, Math.round(w * (1 - c.l - c.r))))
  const sh = Math.max(1, Math.min(h - sy, Math.round(h * (1 - c.t - c.b))))
  const turned = img.quarterTurns % 2 === 1
  return { sx, sy, sw, sh, width: turned ? sh : sw, height: turned ? sw : sh }
}

/** Muss das Bild neu gezeichnet werden, oder kann das Original bleiben? */
export function needsRender(img: Pick<PptxImage, 'crop' | 'quarterTurns' | 'flipH' | 'flipV'>, userCrop?: CropRect): boolean {
  return !!img.crop || img.quarterTurns !== 0 || img.flipH || img.flipV || (!!userCrop && !isFullRect(userCrop))
}

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement

function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function ctx2d(c: AnyCanvas) {
  const ctx = c.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null
  if (!ctx) throw new Error('Canvas 2D nicht verfügbar.')
  return ctx
}

export async function canvasToBlob(c: AnyCanvas, type = 'image/png', quality?: number): Promise<Blob> {
  if ('convertToBlob' in c) return c.convertToBlob({ type, quality })
  return new Promise((resolve, reject) =>
    (c as HTMLCanvasElement).toBlob((b) => (b ? resolve(b) : reject(new Error('Kodieren fehlgeschlagen.'))), type, quality),
  )
}

export interface Rendered {
  canvas: AnyCanvas
  /** Volle Größe nach Zuschnitt aus PowerPoint und Drehung (vor eigenem Zuschnitt). */
  fullWidth: number
  fullHeight: number
}

/**
 * Zeichnen. `maxSize` verkleinert (Vorschau); `userCrop` schneidet das
 * gedrehte Bild zusätzlich zu (Anteile 0..1).
 */
export async function renderImage(
  data: Blob,
  img: Pick<PptxImage, 'crop' | 'quarterTurns' | 'flipH' | 'flipV'>,
  opts: { maxSize?: number; userCrop?: CropRect } = {},
): Promise<Rendered> {
  const bmp = await createImageBitmap(data)
  try {
    const g = geometryOf(bmp.width, bmp.height, img)
    const scale = opts.maxSize ? Math.min(1, opts.maxSize / Math.max(g.width, g.height)) : 1
    const cw = Math.max(1, Math.round(g.width * scale))
    const ch = Math.max(1, Math.round(g.height * scale))
    const turned = makeCanvas(cw, ch)
    const ctx = ctx2d(turned)
    ctx.imageSmoothingEnabled = true
    ctx.translate(cw / 2, ch / 2)
    ctx.rotate((img.quarterTurns * Math.PI) / 2)
    ctx.scale(img.flipH ? -1 : 1, img.flipV ? -1 : 1)
    const dw = g.sw * scale
    const dh = g.sh * scale
    ctx.drawImage(bmp, g.sx, g.sy, g.sw, g.sh, -dw / 2, -dh / 2, dw, dh)
    if (!opts.userCrop || isFullRect(opts.userCrop)) return { canvas: turned, fullWidth: g.width, fullHeight: g.height }
    const px = toPixelRect(opts.userCrop, cw, ch)
    const out = makeCanvas(px.w, px.h)
    ctx2d(out).drawImage(turned, px.x, px.y, px.w, px.h, 0, 0, px.w, px.h)
    return { canvas: out, fullWidth: g.width, fullHeight: g.height }
  } finally {
    bmp.close()
  }
}
