import { describe, expect, it } from 'vitest'
import type { Annotation } from '@/lib/types'
import { STROKE_WIDTHS } from '@/lib/annotations'
import { scaledSize } from './burn'
import { PT_PER_SCREEN_PX, annotationShapes, imagePxPerScreenPx } from './shapes'

const box = { x: 1, y: 1, w: 8, h: 4 }

describe('Markierungen als PowerPoint-Formen', () => {
  it('1 Bildschirm-Pixel = 0,5 pt (Folie auf Full HD)', () => {
    expect(PT_PER_SCREEN_PX).toBeCloseTo(0.5, 2)
  })

  it('Pfeil: Umrissbox mit Richtung, Strich in pt, ohne Kontur', () => {
    const a: Annotation = { id: 'a', type: 'arrow', color: 'red', x1: 0.75, y1: 0.25, x2: 0.25, y2: 0.75, strokeWidth: STROKE_WIDTHS[1].px }
    const [s] = annotationShapes([a], box, 800, 400)
    expect(s).toMatchObject({ kind: 'line', x: 3, y: 2, w: 4, h: 2, flipH: true, flipV: false, color: '#EF4444' })
    if (s.kind !== 'line') throw new Error()
    expect(s.widthPt).toBeCloseTo(1.5, 1)
    expect(s).not.toHaveProperty('glow')
  })

  it('Kreis und Rechteck: Lage relativ zum Bild; Schwarz ohne Kontur', () => {
    const c: Annotation = { id: 'c', type: 'circle', color: 'black', x: 0.5, y: 0.5, w: 0.25, h: 0.5 }
    const [s] = annotationShapes([c], box, 800, 400)
    expect(s).toMatchObject({ kind: 'ellipse', x: 5, y: 3, w: 2, h: 2, color: '#000000' })
    if (s.kind !== 'ellipse') throw new Error()
    expect(s).not.toHaveProperty('glow')
  })

  it('Text wächst mit dem Bild, leerer Text fällt weg', () => {
    const t: Annotation = { id: 't', type: 'text', color: 'yellow', x: 0, y: 0, size: 0.05, label: 'Nekrose' }
    const empty: Annotation = { id: 'e', type: 'text', color: 'yellow', x: 0, y: 0, label: ' ' }
    const shapes = annotationShapes([t, empty], box, 800, 400)
    expect(shapes).toHaveLength(1)
    // 5 % der langen Kante (8 Zoll) = 0,4 Zoll = 28,8 pt
    expect(shapes[0]).toMatchObject({ kind: 'text', text: 'Nekrose', x: 1, y: 1 })
    if (shapes[0].kind !== 'text') throw new Error()
    expect(shapes[0].fontPt).toBeCloseTo(28.8, 1)
    // Text behält eine dünne Schriftkontur: dunkel, bei Schwarz hell.
    expect(shapes[0]).toMatchObject({ outlineColor: '#000000' })
    expect(shapes[0].outlinePt).toBeCloseTo(0.75, 2)
    const black = annotationShapes([{ ...t, color: 'black' }], box, 800, 400)[0]
    expect(black).toMatchObject({ outlineColor: '#FFFFFF' })
  })

  it('Nummern nur bei mehreren gleichen beschrifteten Formen', () => {
    const r = (id: string, label?: string): Annotation => ({ id, type: 'rect', color: 'green', x: 0.1, y: 0.1, w: 0.1, h: 0.1, label })
    const badges = (list: Annotation[]) => annotationShapes(list, box, 800, 400).filter((s) => s.kind === 'badge')
    expect(badges([r('a', 'eins')])).toHaveLength(0)
    expect(badges([r('a', 'eins'), r('b', 'zwei')]).map((b) => (b.kind === 'badge' ? b.n : 0))).toEqual([1, 2])
  })
})

describe('Einbrennen', () => {
  it('Strich in Bild-Pixeln passend zur Größe auf der Folie', () => {
    // 1440 px breites Bild auf 10 Zoll = 1440 Bildschirm-Pixel → Faktor 1
    expect(imagePxPerScreenPx({ x: 0, y: 0, w: 10, h: 5 }, 1440, 720)).toBeCloseTo(1, 2)
    expect(imagePxPerScreenPx({ x: 0, y: 0, w: 5, h: 2.5 }, 1440, 720)).toBeCloseTo(2, 2)
  })

  it('verkleinert nur, nie vergrößert', () => {
    expect(scaledSize(4000, 2000, 2560)).toEqual({ w: 2560, h: 1280, scale: 0.64 })
    expect(scaledSize(1000, 500, 2560)).toEqual({ w: 1000, h: 500, scale: 1 })
    expect(scaledSize(1000, 500)).toEqual({ w: 1000, h: 500, scale: 1 })
  })
})
