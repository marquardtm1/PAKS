/**
 * Vorschaubilder für den PowerPoint-Import (#44): jedes Folienbild so
 * gezeichnet, wie es importiert wird (Zuschnitt, Drehung), verkleinert. Nur im
 * Speicher (Object-URLs), beim Schließen freigegeben.
 */
import type { PptxImage } from './read'
import { canvasToBlob, renderImage } from './render'
import { imageSignature } from './toCases'

export interface Thumb {
  url: string
  /** Volle Größe nach Zuschnitt aus PowerPoint und Drehung. */
  width: number
  height: number
}

/** Schlüssel eines Vorschaubilds: gleiches Bild mit gleichem Zuschnitt und gleicher Drehung. */
export const thumbKey = imageSignature

export const THUMB_SIZE = 320

/** Bytes eines Folienbilds als Blob. */
export const imageBlob = (bytes: Uint8Array, mime: string) => new Blob([bytes as BlobPart], { type: mime })

/**
 * Vorschaubilder nacheinander erstellen (schont den Speicher). `onThumb` je
 * fertigem Bild; nicht lesbare Bilder werden übersprungen.
 */
export async function makeThumbs(
  media: Map<string, Uint8Array>,
  images: readonly PptxImage[],
  onThumb: (key: string, thumb: Thumb) => void,
  cancelled: () => boolean,
): Promise<void> {
  const done = new Set<string>()
  for (const img of images) {
    if (cancelled()) return
    const key = thumbKey(img)
    if (done.has(key)) continue
    done.add(key)
    const bytes = media.get(img.path)
    if (!bytes) continue
    try {
      const r = await renderImage(imageBlob(bytes, img.mime), img, { maxSize: THUMB_SIZE })
      const blob = await canvasToBlob(r.canvas, 'image/jpeg', 0.85)
      if (cancelled()) return
      onThumb(key, { url: URL.createObjectURL(blob), width: r.fullWidth, height: r.fullHeight })
    } catch {
      /* nicht lesbar: ohne Vorschau */
    }
  }
}
