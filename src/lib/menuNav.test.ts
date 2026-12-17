import { describe, expect, it } from 'vitest'
import { nextMenuIndex } from './menuNav'

describe('Menü-Tastatur', () => {
  const all = [true, true, true]

  it('Pfeil runter / hoch mit Umlauf', () => {
    expect(nextMenuIndex(all, 0, 'ArrowDown')).toBe(1)
    expect(nextMenuIndex(all, 2, 'ArrowDown')).toBe(0)
    expect(nextMenuIndex(all, 0, 'ArrowUp')).toBe(2)
  })

  it('ohne Fokus: runter = erster, hoch = letzter', () => {
    expect(nextMenuIndex(all, -1, 'ArrowDown')).toBe(0)
    expect(nextMenuIndex(all, -1, 'ArrowUp')).toBe(2)
  })

  it('überspringt nicht wählbare Einträge', () => {
    const e = [false, true, false, true, false]
    expect(nextMenuIndex(e, 1, 'ArrowDown')).toBe(3)
    expect(nextMenuIndex(e, 3, 'ArrowDown')).toBe(1)
    expect(nextMenuIndex(e, -1, 'ArrowDown')).toBe(1)
    expect(nextMenuIndex(e, -1, 'Home')).toBe(1)
    expect(nextMenuIndex(e, -1, 'End')).toBe(3)
  })

  it('nichts wählbar → -1', () => {
    expect(nextMenuIndex([false, false], 0, 'ArrowDown')).toBe(-1)
    expect(nextMenuIndex([], -1, 'Home')).toBe(-1)
  })
})
