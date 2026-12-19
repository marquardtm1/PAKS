import { describe, expect, it } from 'vitest'
import { BOARD_MARGIN, dominantOfPixels, planBoard, visualBox } from './board'
import type { PptxImage } from './read'

const img = (box: PptxImage['box'], extra: Partial<PptxImage> = {}): PptxImage => ({
  path: 'ppt/media/a.png',
  mime: 'image/png',
  quarterTurns: 0,
  freeRotation: false,
  flipH: false,
  flipV: false,
  box,
  ...extra,
})

describe('Bildtafel (#44)', () => {
  it('Vierteldrehung: sichtbares Rechteck um die Mitte gedreht', () => {
    expect(visualBox(img({ x: 0, y: 0, w: 200, h: 100 }, { quarterTurns: 1 }))).toEqual({ x: 50, y: -50, w: 100, h: 200 })
    expect(visualBox(img({ x: 0, y: 0, w: 200, h: 100 }, { quarterTurns: 2 }))).toEqual({ x: 0, y: 0, w: 200, h: 100 })
  })

  it('nichts anzuordnen → null', () => {
    expect(planBoard([])).toBeNull()
    expect(planBoard([{ image: img({ x: 0, y: 0, w: 0, h: 0 }), naturalWidth: 10, naturalHeight: 10 }])).toBeNull()
  })

  it('Bereich um die Bilder mit Rand, Maßstab nach dem schärfsten Bild', () => {
    // Zwei Bilder nebeneinander (Folien-Einheiten), Lücke 100 dazwischen.
    const plan = planBoard([
      { image: img({ x: 1000, y: 500, w: 400, h: 300 }), naturalWidth: 800, naturalHeight: 600 }, // 2 px je Einheit
      { image: img({ x: 1500, y: 500, w: 400, h: 300 }, { path: 'b' }), naturalWidth: 400, naturalHeight: 300 }, // 1 px
    ])!
    const margin = 900 * BOARD_MARGIN // lange Kante des Bereichs 900
    expect(plan.width).toBe(Math.round((900 + 2 * margin) * 2))
    expect(plan.height).toBe(Math.round((300 + 2 * margin) * 2))
    expect(plan.placements[0]).toMatchObject({ x: margin * 2, y: margin * 2, w: 800, h: 600 })
    expect(plan.placements[1].x).toBeCloseTo((500 + margin) * 2)
  })

  it('höchstens 4000 px an der langen Kante', () => {
    const plan = planBoard([{ image: img({ x: 0, y: 0, w: 100, h: 50 }), naturalWidth: 10000, naturalHeight: 5000 }])!
    expect(Math.max(plan.width, plan.height)).toBe(4000)
  })

  it('Zuschnitt aus PowerPoint zählt für die Auflösung; Stapelreihenfolge der Folie', () => {
    const plan = planBoard([
      { image: img({ x: 0, y: 0, w: 100, h: 100 }, { z: 1, path: 'oben' }), naturalWidth: 100, naturalHeight: 100 },
      // Hälfte weggeschnitten: 100 px auf 100 Einheiten → 1 px je Einheit, nicht 2.
      { image: img({ x: 0, y: 0, w: 100, h: 100 }, { z: 0, path: 'unten', crop: { l: 0.5, t: 0, r: 0, b: 0.5 } }), naturalWidth: 200, naturalHeight: 200 },
    ])!
    expect(plan.placements.map((p) => p.image.path)).toEqual(['unten', 'oben'])
    expect(plan.width).toBe(Math.round(100 * (1 + 2 * BOARD_MARGIN)))
  })
})

describe('Vorherrschende Farbe (Tafel „wie auf der Folie“)', () => {
  it('häufigste Farbgruppe, durchsichtige Punkte zählen nicht', () => {
    const px = (r: number, g: number, b: number, a = 255) => [r, g, b, a]
    const data = [...px(10, 20, 30), ...px(12, 22, 30), ...px(200, 0, 0), ...px(255, 255, 255, 0), ...px(255, 255, 255, 0), ...px(255, 255, 255, 0)]
    expect(dominantOfPixels(data)).toBe('#0b151e')
    expect(dominantOfPixels([0, 0, 0, 0])).toBeNull()
  })
})
