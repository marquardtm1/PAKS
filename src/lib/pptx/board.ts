/**
 * Bildtafel (#44): die Bilder einer Folie, angeordnet wie auf der Folie, ohne
 * Text und Zeichenelemente. Position, Größe, Zuschnitt, Drehung (in 90°-
 * Schritten) und Spiegelung kommen aus der .pptx; Rahmen, Schatten und
 * Effekte entfallen. Ausschnitt = Bereich um die Bilder mit kleinem Rand,
 * Hintergrund Schwarz (Entscheidung Nutzer 2026-12-18).
 *
 * `planBoard` ist rein (getestet), `renderBoard` zeichnet im Browser.
 */
import type { PptxBox, PptxImage } from './read'
import { canvasToBlob, geometryOf, renderImage } from './render'
import { isFullRect, toPixelRect, type CropRect } from '@/lib/stack/crop'

/** Höchstens so groß wird die Tafel (lange Kante, Pixel), wie die Folie aus dem PDF. */
export const BOARD_MAX = 4000
/** Rand um die Bilder als Anteil der langen Kante des Bereichs. */
export const BOARD_MARGIN = 0.02
export const BOARD_BACKGROUND = '#000000'

export interface BoardInput {
  image: PptxImage
  /** Pixelgröße des Originals (vor Zuschnitt und Drehung). */
  naturalWidth: number
  naturalHeight: number
}

export interface BoardPlacement {
  image: PptxImage
  /** Ziel-Rechteck auf der Tafel (Pixel), so wie das Bild auf der Folie erscheint. */
  x: number
  y: number
  w: number
  h: number
}

export interface BoardPlan {
  width: number
  height: number
  /** In Stapelreihenfolge der Folie (unten zuerst). */
  placements: BoardPlacement[]
}

/** Sichtbares Rechteck auf der Folie: bei Vierteldrehung um die Mitte gedreht. */
export function visualBox(img: Pick<PptxImage, 'box' | 'quarterTurns'>): PptxBox {
  const { x, y, w, h } = img.box
  if (img.quarterTurns % 2 === 0) return { x, y, w, h }
  const cx = x + w / 2
  const cy = y + h / 2
  return { x: cx - h / 2, y: cy - w / 2, w: h, h: w }
}

/**
 * Anordnung: Maßstab so, dass das Bild mit der höchsten Auflösung in voller
 * Größe erscheint, höchstens `maxSize` an der langen Kante. null, wenn es
 * nichts anzuordnen gibt.
 */
export function planBoard(items: readonly BoardInput[], maxSize = BOARD_MAX): BoardPlan | null {
  const usable = items.filter((it) => it.image.box.w > 0 && it.image.box.h > 0)
  if (usable.length === 0) return null
  const boxes = usable.map((it) => visualBox(it.image))
  const left = Math.min(...boxes.map((b) => b.x))
  const top = Math.min(...boxes.map((b) => b.y))
  const right = Math.max(...boxes.map((b) => b.x + b.w))
  const bottom = Math.max(...boxes.map((b) => b.y + b.h))
  const margin = Math.max(right - left, bottom - top) * BOARD_MARGIN
  const areaW = right - left + 2 * margin
  const areaH = bottom - top + 2 * margin
  // Pixel je Folien-Einheit, bei dem ein Bild in voller Auflösung erscheint.
  const density = Math.max(
    ...usable.map((it, i) => {
      const g = geometryOf(it.naturalWidth, it.naturalHeight, it.image)
      return Math.max(g.width / boxes[i].w, g.height / boxes[i].h)
    }),
  )
  const scale = Math.min(density, maxSize / Math.max(areaW, areaH))
  const order = usable.map((it, i) => ({ it, b: boxes[i] })).sort((a, b) => (a.it.image.z ?? 0) - (b.it.image.z ?? 0))
  return {
    width: Math.max(1, Math.round(areaW * scale)),
    height: Math.max(1, Math.round(areaH * scale)),
    placements: order.map(({ it, b }) => ({
      image: it.image,
      x: (b.x - left + margin) * scale,
      y: (b.y - top + margin) * scale,
      w: b.w * scale,
      h: b.h * scale,
    })),
  }
}

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement

function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

/** Pixelgröße eines Bildes, ohne es ganz zu dekodieren zu behalten. */
export async function naturalSize(blob: Blob): Promise<{ width: number; height: number }> {
  const bmp = await createImageBitmap(blob)
  try {
    return { width: bmp.width, height: bmp.height }
  } finally {
    bmp.close()
  }
}

/**
 * Tafel zeichnen. `maxSize` verkleinert (Vorschau). `blobOf` liefert das
 * Original eines Folienbilds (nur im Speicher).
 */
export async function renderBoard(
  items: readonly BoardInput[],
  blobOf: (image: PptxImage) => Blob | undefined,
  maxSize = BOARD_MAX,
): Promise<AnyCanvas | null> {
  const plan = planBoard(items, maxSize)
  if (!plan) return null
  const canvas = makeCanvas(plan.width, plan.height)
  const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null
  if (!ctx) throw new Error('Canvas 2D nicht verfügbar.')
  ctx.fillStyle = BOARD_BACKGROUND
  ctx.fillRect(0, 0, plan.width, plan.height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  for (const p of plan.placements) {
    const blob = blobOf(p.image)
    if (!blob) continue
    const long = Math.ceil(Math.max(p.w, p.h))
    const r = await renderImage(blob, p.image, { maxSize: long })
    ctx.drawImage(r.canvas as CanvasImageSource, p.x, p.y, p.w, p.h)
  }
  return canvas
}

/** Pixelgrößen der Originale holen (nur im Speicher dekodiert). */
export async function boardInputs(
  images: readonly PptxImage[],
  blobOf: (image: PptxImage) => Blob | undefined,
): Promise<BoardInput[]> {
  const out: BoardInput[] = []
  for (const image of images) {
    const blob = blobOf(image)
    if (!blob) continue
    const size = await naturalSize(blob)
    out.push({ image, naturalWidth: size.width, naturalHeight: size.height })
  }
  return out
}

/**
 * Tafel wie importiert: volle Größe bzw. verkleinert (`maxSize`, Vorschau),
 * optional mit eigenem Zuschnitt. `fullWidth`/`fullHeight` = Größe der
 * importierten Tafel (vor eigenem Zuschnitt).
 */
export async function boardImage(
  inputs: readonly BoardInput[],
  blobOf: (image: PptxImage) => Blob | undefined,
  opts: { maxSize?: number; userCrop?: CropRect } = {},
): Promise<{ canvas: AnyCanvas; fullWidth: number; fullHeight: number } | null> {
  const full = planBoard(inputs)
  if (!full) return null
  const canvas = await renderBoard(inputs, blobOf, Math.min(BOARD_MAX, opts.maxSize ?? BOARD_MAX))
  if (!canvas) return null
  if (!opts.userCrop || isFullRect(opts.userCrop)) return { canvas, fullWidth: full.width, fullHeight: full.height }
  const px = toPixelRect(opts.userCrop, canvas.width, canvas.height)
  const out = makeCanvas(px.w, px.h)
  const ctx = out.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D
  ctx.drawImage(canvas as CanvasImageSource, px.x, px.y, px.w, px.h, 0, 0, px.w, px.h)
  return { canvas: out, fullWidth: full.width, fullHeight: full.height }
}

/** Tafel als PNG (für den Import). */
export async function boardPng(
  inputs: readonly BoardInput[],
  blobOf: (image: PptxImage) => Blob | undefined,
  userCrop?: CropRect,
): Promise<Blob | null> {
  const r = await boardImage(inputs, blobOf, { userCrop })
  return r ? canvasToBlob(r.canvas, 'image/png') : null
}
