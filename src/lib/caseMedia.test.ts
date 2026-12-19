import { describe, expect, it } from 'vitest'
import type { Annotation, MediaItem } from '@/lib/types'
import {
  annotatedSlices,
  sliceMarks,
  buildItem,
  buildStack,
  coverSliceIndex,
  duplicateKey,
  frameAnnotations,
  frameHash,
  hasAnyAnnotations,
  hasStack,
  isStack,
  sliceCount,
  stackBadge,
  withFrameAnnotations,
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

describe('Stapel und Serien (#41)', () => {
  const H3 = '3'.repeat(64)
  const mark: Annotation = { id: 'm', type: 'circle', color: 'red', x: 0.1, y: 0.1, w: 0.2, h: 0.2 }
  const stack: MediaItem = {
    id: 's',
    kind: 'stack',
    label: 'T2 ax',
    slices: [
      { id: 's0', media: H1, mime: 'image/png' },
      { id: 's1', media: H2, mime: 'image/png', annotations: [mark] },
      { id: 's2', media: H3, mime: 'image/png' },
    ],
  }

  it('erkennt Stapel und zählt Schichten', () => {
    expect(isStack(stack)).toBe(true)
    expect(isStack(image)).toBe(false)
    expect(isStack({ id: 'x', kind: 'stack', slices: [] })).toBe(false)
    expect(sliceCount(stack)).toBe(3)
    expect(sliceCount(image)).toBe(1)
    expect(caseKind({ items: [stack] })).toBe('stack')
    expect(isImageCase({ items: [stack] })).toBe(true)
    expect(hasStack({ items: [image, stack] })).toBe(true)
  })

  it('Vorschau: mittlere Schicht oder die gewählte', () => {
    expect(coverHash({ items: [stack] })).toBe(H2)
    expect(coverHash({ items: [{ ...stack, cover: 2 }] })).toBe(H3)
    expect(coverHash({ items: [{ ...stack, cover: 9 }] })).toBe(H2)
    expect(coverSliceIndex({ ...stack, slices: stack.slices!.slice(0, 2) })).toBe(0)
  })

  it('Frames: Bild-Schlüssel und Markierungen je Schicht', () => {
    expect(frameHash(stack, 2)).toBe(H3)
    expect(frameHash(stack, 99)).toBe(H3)
    expect(frameHash(video, 0)).toBeUndefined()
    expect(frameAnnotations(stack, 1)).toEqual([mark])
    expect(frameAnnotations(stack, 0)).toEqual([])
    expect(annotatedSlices(stack)).toEqual([1])
    expect(sliceMarks(stack)).toEqual([{ slice: 1, colors: [mark.color] }])
    expect(sliceMarks(image)).toEqual([])
    expect(hasAnyAnnotations({ items: [image, stack] })).toBe(true)
    expect(hasAnyAnnotations({ items: [image] })).toBe(false)
  })

  it('Markierungen an einem Frame ersetzen, Rest unverändert', () => {
    const items = [image, stack]
    const next = withFrameAnnotations(items, { series: 1, slice: 2 }, [arrow])
    expect(next[0]).toBe(image)
    expect(next[1].slices![2].annotations).toEqual([arrow])
    expect(next[1].slices![1]).toBe(stack.slices![1])
    expect(withFrameAnnotations(items, { series: 0, slice: 5 }, [arrow])[0].annotations).toEqual([arrow])
    expect(stack.slices![2].annotations).toBeUndefined()
  })

  it('verweist auf alle Schichten, Duplikatschlüssel aus der Schichtfolge', () => {
    expect(referencedHashes({ items: [stack, video] })).toEqual([H1, H2, H3, H1, H2])
    expect(duplicateKey({ items: [stack] })).toBe(`stack:${H1},${H2},${H3}`)
    expect(duplicateKey({ items: [image] })).toBe(H1)
    expect(stackBadge({ items: [image, stack] })).toEqual({ slices: 3, series: 2 })
    expect(stackBadge({ items: [image] })).toBeNull()
  })

  it('baut Stapel mit eigenen IDs und Serienname', () => {
    const s = buildStack([{ media: H1, mime: 'image/png' }, { media: H2, mime: 'image/webp' }], '  T1 sag ')
    expect(s.kind).toBe('stack')
    expect(s.label).toBe('T1 sag')
    expect(s.slices!.map((x) => x.media)).toEqual([H1, H2])
    expect(new Set(s.slices!.map((x) => x.id)).size).toBe(2)
    expect(buildStack([{ media: H1, mime: 'image/png' }], ' ').label).toBeUndefined()
  })
})
