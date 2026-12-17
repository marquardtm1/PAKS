import { describe, expect, it } from 'vitest'
import { naturalCompare, sortByName } from './naturalSort'
import { WheelStepper, applySliceNav, pixelsPerSlice, sliceFromRatio, stackKey } from './navigation'
import { FULL_RECT, isFullRect, moveRect, rectFromPoints, resizeRect, toPixelRect } from './crop'
import { DEFAULT_TOLERANCE, FINGERPRINT_SIZE, fingerprint, fingerprintDistance, keepDistinct } from './dedupe'
import { checkSizes, defaultFormat, estimateTotal, formatBytes, mimeOf, pickFrames } from './limits'

describe('natürliche Sortierung', () => {
  it('Zahlen als Zahlen, Groß-/Kleinschreibung egal', () => {
    const names = ['bild10.png', 'Bild2.png', 'bild1.png', 'IMG-0003-00012.png', 'IMG-0003-00002.png']
    expect(sortByName(names, (n) => n)).toEqual([
      'bild1.png',
      'Bild2.png',
      'bild10.png',
      'IMG-0003-00002.png',
      'IMG-0003-00012.png',
    ])
    expect(sortByName(['a2', 'a10', 'a1'], (n) => n, true)).toEqual(['a10', 'a2', 'a1'])
  })
  it('eindeutig bei Gleichstand', () => {
    expect(naturalCompare('A.png', 'a.png')).not.toBe(0)
  })
})

describe('Zuschnitt', () => {
  it('Rechteck aus zwei Punkten, begrenzt, zu klein → null', () => {
    expect(rectFromPoints(0.8, 0.9, 0.2, 0.1)).toEqual({ x: 0.2, y: 0.1, w: 0.6000000000000001, h: 0.8 })
    expect(rectFromPoints(-1, -1, 2, 2)).toEqual(FULL_RECT)
    expect(rectFromPoints(0.5, 0.5, 0.51, 0.9)).toBeNull()
    expect(isFullRect(FULL_RECT)).toBe(true)
    expect(isFullRect({ x: 0.1, y: 0, w: 0.9, h: 1 })).toBe(false)
  })
  it('verschieben und ziehen bleiben im Bild', () => {
    expect(moveRect({ x: 0.5, y: 0.5, w: 0.4, h: 0.4 }, 0.5, -1)).toEqual({ x: 0.6, y: 0, w: 0.4, h: 0.4 })
    const r = resizeRect({ x: 0.2, y: 0.2, w: 0.4, h: 0.4 }, 'se', 1.5, 0.3)
    expect(r.x).toBe(0.2)
    expect(r.w).toBeCloseTo(0.8)
    expect(r.h).toBeCloseTo(0.1)
    expect(resizeRect({ x: 0.2, y: 0.2, w: 0.4, h: 0.4 }, 'w', 0.9, 0).w).toBeCloseTo(0.02)
  })
  it('Pixel: ganze Zahlen, mindestens 1 × 1, im Bild', () => {
    expect(toPixelRect({ x: 0.25, y: 0.1, w: 0.5, h: 0.8 }, 512, 400)).toEqual({ x: 128, y: 40, w: 256, h: 320 })
    expect(toPixelRect(FULL_RECT, 100, 50)).toEqual({ x: 0, y: 0, w: 100, h: 50 })
    expect(toPixelRect({ x: 0.999, y: 0.999, w: 0.0001, h: 0.0001 }, 10, 10)).toEqual({ x: 9, y: 9, w: 1, h: 1 })
  })
})

/** RGBA-Bild aus einer Graustufenfunktion. */
function image(w: number, h: number, gray: (x: number, y: number) => number): Uint8Array {
  const out = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = gray(x, y)
      const i = (y * w + x) * 4
      out[i] = out[i + 1] = out[i + 2] = v
      out[i + 3] = 255
    }
  return out
}

describe('gleiche Bilder weglassen', () => {
  const a = fingerprint(image(64, 64, (x) => x * 4), 64, 64)
  const aNoise = fingerprint(image(64, 64, (x, y) => Math.min(255, x * 4 + ((x + y) % 2))), 64, 64)
  const b = fingerprint(image(64, 64, (_x, y) => (y < 32 ? 0 : 200)), 64, 64)

  it('Fingerabdruck hat feste Größe', () => {
    expect(a).toHaveLength(FINGERPRINT_SIZE * FINGERPRINT_SIZE)
  })
  it('Rauschen gleich, anderer Inhalt verschieden', () => {
    expect(fingerprintDistance(a, aNoise)).toBeLessThanOrEqual(DEFAULT_TOLERANCE)
    expect(fingerprintDistance(a, b)).toBeGreaterThan(DEFAULT_TOLERANCE)
  })
  it('vergleicht mit dem zuletzt behaltenen Bild', () => {
    expect(keepDistinct([a, aNoise, a, b, b, a])).toEqual([0, 3, 5])
    expect(keepDistinct([])).toEqual([])
  })
})

describe('Grenzen und Formate', () => {
  it('Formate und Schätzung', () => {
    expect(defaultFormat('images')).toBe('png')
    expect(defaultFormat('video')).toBe('webp')
    expect(mimeOf('webp')).toBe('image/webp')
    expect(estimateTotal(1000, 48)).toBe(48000)
    expect(formatBytes(2048)).toBe('2 KB')
    expect(formatBytes(5.5 * 1024 * 1024)).toBe('5,5 MB')
  })
  it('Bildgrößen: häufigste Größe, abweichende genannt', () => {
    expect(checkSizes([{ w: 512, h: 512 }, { w: 512, h: 512 }, { w: 400, h: 512 }])).toEqual({
      size: { w: 512, h: 512 },
      deviating: [2],
    })
    expect(checkSizes([])).toEqual({ size: null, deviating: [] })
  })
  it('Bereich und Schrittweite', () => {
    expect(pickFrames(10, 0, 9, 1)).toHaveLength(10)
    expect(pickFrames(10, 2, 8, 3)).toEqual([2, 5, 8])
    expect(pickFrames(10, -5, 99, 4)).toEqual([0, 4, 8])
    expect(pickFrames(10, 3, 1, 1)).toEqual([3])
  })
})

describe('Bedienung wie am PACS', () => {
  it('Tasten', () => {
    expect(stackKey({ key: 'ArrowDown' })).toEqual({ kind: 'slice', delta: 1 })
    expect(stackKey({ key: 'ArrowUp' })).toEqual({ kind: 'slice', delta: -1 })
    expect(stackKey({ key: 'PageDown' })).toEqual({ kind: 'series', delta: 1 })
    expect(stackKey({ key: 'End' })).toEqual({ kind: 'sliceTo', to: 'last' })
    expect(stackKey({ key: 'ArrowLeft' })).toBeNull()
    expect(stackKey({ key: 'ArrowDown', ctrlKey: true })).toBeNull()
  })
  it('hält an den Enden an', () => {
    expect(applySliceNav({ kind: 'slice', delta: 1 }, 47, 48)).toBe(47)
    expect(applySliceNav({ kind: 'slice', delta: -1 }, 0, 48)).toBe(0)
    expect(applySliceNav({ kind: 'sliceTo', to: 'last' }, 3, 48)).toBe(47)
  })
  it('Rad: Rasterung = ein Schritt, Trackpad sammelt', () => {
    const w = new WheelStepper()
    expect(w.push(100)).toBe(1)
    expect(w.push(-100)).toBe(-1)
    expect(w.push(10)).toBe(0)
    expect(w.push(10)).toBe(0)
    expect(w.push(35)).toBe(1)
    expect(w.push(3, 1)).toBe(1)
  })
  it('Ziehen und Regler', () => {
    expect(pixelsPerSlice(600, 48)).toBe(12)
    expect(pixelsPerSlice(600, 400)).toBe(3)
    expect(pixelsPerSlice(600, 1)).toBe(Infinity)
    expect(sliceFromRatio(0.5, 49)).toBe(24)
    expect(sliceFromRatio(2, 10)).toBe(9)
  })
})
