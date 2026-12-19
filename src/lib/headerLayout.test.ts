import { describe, expect, it } from 'vitest'
import { headerLayout, MIN_INLINE_TITLE } from './headerLayout'

describe('Kopfzeile der Großansicht', () => {
  it('breit: Titel einzeilig, beide Seiten so breit wie die breitere Gruppe', () => {
    expect(headerLayout(1400, 200, 380, 16)).toEqual({ stacked: false, side: 380 })
  })

  it('zu wenig Platz in der Mitte: Titel in eigener Zeile', () => {
    // 1000 − 2·380 − 2·16 = 208 < 240
    expect(headerLayout(1000, 120, 380, 16).stacked).toBe(true)
  })

  it('genau an der Grenze bleibt der Titel in der Zeile', () => {
    const width = MIN_INLINE_TITLE + 2 * 300 + 2 * 16
    expect(headerLayout(width, 300, 300, 16).stacked).toBe(false)
    expect(headerLayout(width - 1, 300, 300, 16).stacked).toBe(true)
  })

  it('krumme Messwerte werden aufgerundet (Titel nie zu breit)', () => {
    expect(headerLayout(1400, 100.2, 99, 16).side).toBe(101)
  })
})
