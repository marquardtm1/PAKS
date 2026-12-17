import { describe, expect, it } from 'vitest'
import { dropThroughLast } from './historyTrim'

describe('dropThroughLast', () => {
  it('lässt den Verlauf unverändert, wenn nichts verweist', () => {
    expect(dropThroughLast([1, 2, 3], () => false)).toEqual([1, 2, 3])
  })
  it('kappt bis einschließlich des letzten verweisenden Eintrags', () => {
    expect(dropThroughLast([1, 2, 3, 4], (n) => n === 2)).toEqual([3, 4])
    expect(dropThroughLast([1, 2, 3, 4], (n) => n === 1 || n === 3)).toEqual([4])
    expect(dropThroughLast([1, 2], (n) => n === 2)).toEqual([])
  })
})
