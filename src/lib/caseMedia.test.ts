import { describe, expect, it } from 'vitest'
import type { Annotation, MediaItem } from '@/lib/types'
import {
  buildItem,
  caseKind,
  coverHash,
  isEmbeddedVideo,
  isImageCase,
  isReferencedVideo,
  isTextCase,
  isVideoCase,
  primaryAnnotations,
  referencedHashes,
  videoPathOf,
  withPrimaryAnnotations,
} from './caseMedia'

const H1 = '1'.repeat(64)
const H2 = '2'.repeat(64)
const arrow: Annotation = { id: 'a', type: 'arrow', color: 'red', x1: 0, y1: 0, x2: 1, y2: 1 }

const image: MediaItem = { id: 'i', kind: 'image', media: H1, mime: 'image/png' }
const video: MediaItem = { id: 'v', kind: 'video', media: H1, mime: 'video/mp4', poster: H2 }
const ref: MediaItem = { id: 'r', kind: 'video-ref', path: 'C:\\v.mp4', poster: H2 }

describe('Art eines Falls', () => {
  it('erkennt Textfall, Bild, eingebettetes und referenziertes Video', () => {
    expect(caseKind({ items: [] })).toBe('text')
    expect(isTextCase({ items: [] })).toBe(true)
    expect(isImageCase({ items: [image] })).toBe(true)
    expect(isVideoCase({ items: [image] })).toBe(false)
    expect(isEmbeddedVideo({ items: [video] })).toBe(true)
    expect(isReferencedVideo({ items: [ref] })).toBe(true)
    expect(isVideoCase({ items: [ref] })).toBe(true)
  })
})

describe('Titelbild', () => {
  it('nimmt beim Bild das Bild, bei Videos das Vorschaubild', () => {
    expect(coverHash({ items: [image] })).toBe(H1)
    expect(coverHash({ items: [video] })).toBe(H2)
    expect(coverHash({ items: [{ ...ref, poster: undefined }] })).toBeUndefined()
    expect(coverHash({ items: [] })).toBeUndefined()
  })

  it('liefert den Pfad nur bei referenzierten Videos', () => {
    expect(videoPathOf({ items: [ref] })).toBe('C:\\v.mp4')
    expect(videoPathOf({ items: [video] })).toBeUndefined()
  })

  it('sammelt alle verwiesenen Dateien', () => {
    expect(referencedHashes({ items: [video, image] })).toEqual([H1, H2, H1])
  })
})

describe('Annotationen am Titelbild', () => {
  it('liest und ersetzt sie, ohne weitere Bilder anzufassen', () => {
    const second: MediaItem = { id: 'j', kind: 'image', media: H2 }
    const items = withPrimaryAnnotations({ items: [image, second] }, [arrow])
    expect(primaryAnnotations({ items })).toEqual([arrow])
    expect(items[1]).toBe(second)
  })

  it('lässt Textfälle unverändert', () => {
    expect(withPrimaryAnnotations({ items: [] }, [arrow])).toEqual([])
  })
})

describe('buildItem', () => {
  it('behält ID und Annotationen, solange dasselbe Bild bleibt', () => {
    const previous = { ...image, annotations: [arrow] }
    const item = buildItem({ kind: 'image', media: H1, mime: 'image/png' }, previous)
    expect(item.id).toBe('i')
    expect(item.annotations).toEqual([arrow])
  })

  it('beginnt bei neuem Bild ohne Annotationen und mit neuer ID', () => {
    const previous = { ...image, annotations: [arrow] }
    const item = buildItem({ kind: 'image', media: H2, mime: 'image/png' }, previous)
    expect(item.id).not.toBe('i')
    expect(item.annotations).toBeUndefined()
  })

  it('vergleicht referenzierte Videos über den Pfad', () => {
    expect(buildItem({ kind: 'video-ref', path: 'C:\\v.mp4' }, ref).id).toBe('r')
    expect(buildItem({ kind: 'video-ref', path: 'D:\\x.mp4' }, ref).id).not.toBe('r')
  })
})
