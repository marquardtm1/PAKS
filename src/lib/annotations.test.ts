import { describe, expect, it } from 'vitest'
import type { Annotation } from '@/lib/types'
import {
  arrowHeadPoints,
  colorHex,
  contourColor,
  contrastInk,
  swatchEdge,
  TEXT_SIZES,
  annotationAnchor,
  computeAnnotationIndices,
  hasLabel,
  moveText,
  resolveTextSize,
} from './annotations'

const text = (id: string, label: string, extra: Partial<Annotation> = {}): Annotation =>
  ({ id, type: 'text', color: 'red', x: 0.2, y: 0.3, label, ...extra }) as Annotation
const circle = (id: string, label?: string): Annotation => ({
  id,
  type: 'circle',
  color: 'red',
  x: 0.1,
  y: 0.1,
  w: 0.2,
  h: 0.2,
  label,
})

describe('Text-Markierung', () => {
  it('Schriftgröße: fehlt = mittel; drei Stufen aufsteigend', () => {
    expect(resolveTextSize(undefined)).toBe(TEXT_SIZES[1].size)
    expect(resolveTextSize(0.055)).toBe(0.055)
    const sizes = TEXT_SIZES.map((s) => s.size)
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes)
  })

  it('verschieben bleibt im Bild; andere Formen unverändert', () => {
    const moved = moveText(text('t', 'A'), 0.5, -0.5)
    expect(moved).toMatchObject({ x: 0.7, y: 0 })
    expect(moveText(text('t', 'A'), 2, 2)).toMatchObject({ x: 1, y: 1 })
    const c = circle('c')
    expect(moveText(c, 0.3, 0.3)).toBe(c)
  })

  it('ist eine beschriftete Markierung (Liste), bekommt aber keine Nummer im Bild', () => {
    const list = [text('t1', 'Infarkt'), text('t2', 'Ödem'), circle('c1', 'a'), circle('c2', 'b')]
    expect(hasLabel(list[0])).toBe(true)
    const idx = computeAnnotationIndices(list)
    expect(idx.get('t1')).toBeNull()
    expect(idx.get('t2')).toBeNull()
    // Kreise gleicher Farbe weiter nummeriert, unabhängig von den Texten.
    expect(idx.get('c1')).toBe(1)
    expect(idx.get('c2')).toBe(2)
  })

  it('Anker ist die linke obere Ecke', () => {
    expect(annotationAnchor(text('t', 'A'))).toEqual({ x: 0.2, y: 0.3 })
  })
})

describe('Kontur und Pfeilspitze (#46)', () => {
  it('Kontur dunkel um farbige Markierungen', () => {
    expect(contourColor('red')).toBe('rgba(0,0,0,0.85)')
    expect(contourColor('white')).toBe('rgba(0,0,0,0.85)')
  })
  it('Schwarz: helle Kontur, heller Rand, weiße Ziffer', () => {
    expect(contourColor('black')).toBe('rgba(255,255,255,0.9)')
    expect(swatchEdge('black')).toBeDefined()
    expect(swatchEdge('red')).toBeUndefined()
    expect(contrastInk('black')).toBe('#ffffff')
    expect(colorHex('black')).toBe('#000000')
  })
  it('Pfeilspitze: Spitze 1 Strichstärke über dem Ende, Basis 3 dahinter, Breite 4', () => {
    const [tip, l, r] = arrowHeadPoints(0, 0, 100, 0, 2)
    expect(tip).toEqual([102, 0])
    expect(l).toEqual([94, 4])
    expect(r).toEqual([94, -4])
  })
  it('Pfeilspitze folgt der Richtung', () => {
    const [tip, l, r] = arrowHeadPoints(0, 0, 0, 10, 1)
    expect(tip).toEqual([0, 11])
    expect(l[1]).toBeCloseTo(7)
    expect(r[1]).toBeCloseTo(7)
    expect(Math.abs(l[0] - r[0])).toBeCloseTo(4)
  })
})
