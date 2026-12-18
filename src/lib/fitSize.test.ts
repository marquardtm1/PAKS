import { describe, expect, it } from 'vitest'
import { fitSize } from './fitSize'

describe('fitSize', () => {
  it('kleines Bild wird hochskaliert, Seitenverhältnis bleibt', () => {
    expect(fitSize({ w: 256, h: 256 }, { w: 1000, h: 800 })).toEqual({ w: 800, h: 800 })
    expect(fitSize({ w: 400, h: 300 }, { w: 1000, h: 800 })).toEqual({ w: 1000, h: 750 })
  })
  it('großes Bild wird verkleinert', () => {
    expect(fitSize({ w: 4000, h: 1000 }, { w: 1000, h: 800 })).toEqual({ w: 1000, h: 250 })
  })
})

describe('fitSize Rundung', () => {
  it('füllt die Bühne genau', () => {
    expect(fitSize({ w: 400, h: 300 }, { w: 1020, h: 1112 })).toEqual({ w: 1020, h: 765 })
  })
})
