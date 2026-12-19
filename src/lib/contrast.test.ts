import { describe, expect, it } from 'vitest'
import { ANNOTATION_COLORS } from './annotations'
import { contrastRatio, MIN_TEXT_CONTRAST, readableOn, readableText } from './contrast'
import { defaultTagGroups } from './seed'

const SURFACES = {
  dark: ['#0d1117', '#161b22', '#1c2330', '#1f2d3d'],
  light: ['#f6f8fa', '#ffffff', '#eef1f5', '#eef2f7'],
} as const

describe('Kontrast', () => {
  it('rechnet wie WCAG', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#fff', '#fff')).toBeCloseTo(1, 5)
    expect(contrastRatio('kaputt', '#fff')).toBe(1)
  })

  it('lässt ausreichende Farben unverändert', () => {
    expect(readableOn('#1f2328', '#ffffff')).toBe('#1f2328')
  })

  it('hellt auf dunkler Fläche auf und dunkelt auf heller ab', () => {
    const dark = readableOn('#2a3444', '#161b22')
    expect(contrastRatio(dark, '#161b22')).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
    const light = readableOn('#ffffff', '#ffffff')
    expect(contrastRatio(light, '#ffffff')).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
  })

  it('Markierungs- und Standard-Kategorienfarben sind als Schrift auf allen Flächen lesbar', () => {
    const colors = [...ANNOTATION_COLORS.map((c) => c.hex), ...defaultTagGroups('de').map((g) => g.colorHex)]
    for (const theme of ['dark', 'light'] as const) {
      for (const hex of colors) {
        const text = readableText(hex, theme)
        for (const bg of SURFACES[theme]) expect(contrastRatio(text, bg)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
      }
    }
  })
})
