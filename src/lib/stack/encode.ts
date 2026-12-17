/**
 * Zuschneiden und Kodieren im Browser (Canvas). Die Originaldatei wird nur im
 * Speicher dekodiert; abgelegt wird ausschließlich der kodierte Ausschnitt.
 */
import type { CropRect } from './crop'
import { toPixelRect } from './crop'
import { fingerprint, FINGERPRINT_SIZE } from './dedupe'
import { mimeOf, WEBP_QUALITY, type SliceFormat } from './limits'

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement
type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D

function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function ctxOf(c: AnyCanvas): Ctx2D {
  const ctx = c.getContext('2d', { willReadFrequently: false }) as Ctx2D | null
  if (!ctx) throw new Error('Canvas 2D nicht verfügbar.')
  return ctx
}

async function toBlob(c: AnyCanvas, format: SliceFormat): Promise<Blob> {
  const type = mimeOf(format)
  const quality = format === 'webp' ? WEBP_QUALITY : undefined
  if ('convertToBlob' in c) return c.convertToBlob({ type, quality })
  return new Promise<Blob>((resolve, reject) =>
    (c as HTMLCanvasElement).toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Kodieren fehlgeschlagen.'))),
      type,
      quality,
    ),
  )
}

/** Bilddatei dekodieren (nur im Speicher). Aufrufer gibt die Bitmap mit close() frei. */
export function decodeImage(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file)
}

export interface EncodedSlice {
  blob: Blob
  /** Fingerabdruck des Ausschnitts (für „gleiche Bilder weglassen“). */
  print: Uint8Array
  width: number
  height: number
}

/**
 * Ausschnitt eines Bildes (oder Video-Bildes) kodieren. `encode: false` liefert
 * nur den Fingerabdruck (Analyse-Durchlauf, schnell).
 */
export async function cropAndEncode(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  rect: CropRect,
  format: SliceFormat,
  encode = true,
): Promise<EncodedSlice> {
  const px = toPixelRect(rect, srcWidth, srcHeight)
  // Fingerabdruck über eine kleine Verkleinerung (64², Glättung an).
  const small = makeCanvas(FINGERPRINT_SIZE * 2, FINGERPRINT_SIZE * 2)
  const sctx = ctxOf(small)
  sctx.imageSmoothingEnabled = true
  sctx.drawImage(source, px.x, px.y, px.w, px.h, 0, 0, small.width, small.height)
  const data = sctx.getImageData(0, 0, small.width, small.height).data
  const print = fingerprint(data, small.width, small.height)
  if (!encode) return { blob: new Blob(), print, width: px.w, height: px.h }

  const canvas = makeCanvas(px.w, px.h)
  ctxOf(canvas).drawImage(source, px.x, px.y, px.w, px.h, 0, 0, px.w, px.h)
  const blob = await toBlob(canvas, format)
  return { blob, print, width: px.w, height: px.h }
}
