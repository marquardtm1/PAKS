import { describe, expect, it } from 'vitest'
import { createCase } from './case'

describe('createCase', () => {
  it('setzt Defaults für einen eigenen Textfall', () => {
    const c = createCase({ title: 'T' }, 42)
    expect(c).toMatchObject({
      title: 'T',
      fields: {},
      items: [],
      origin: { kind: 'own' },
      groupValues: {},
      freeTags: [],
      created: 42,
      updated: 42,
    })
    expect(c.id).toBeTruthy()
  })

  it('übernimmt Eingaben, aber nie ID oder Zeitstempel', () => {
    const c = createCase(
      { title: 'T', freeTags: ['x'], ...({ id: 'fremd', created: 1 } as object) },
      42,
    )
    expect(c.freeTags).toEqual(['x'])
    expect(c.id).not.toBe('fremd')
    expect(c.created).toBe(42)
  })

  it('vergibt eindeutige IDs', () => {
    expect(createCase({ title: 'a' }).id).not.toBe(createCase({ title: 'b' }).id)
  })
})
