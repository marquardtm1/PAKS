import { describe, expect, it } from 'vitest'
import { findDuplicateGroups } from './duplicates'
import { createCase } from './case'

const H1 = 'a'.repeat(64)
const H2 = 'b'.repeat(64)
const img = (media: string) => ({ id: media + Math.random(), kind: 'image' as const, media })

describe('findDuplicateGroups', () => {
  it('gruppiert Fälle mit identischer Datei, größte Gruppe zuerst', async () => {
    const a = createCase({ title: 'a', items: [img(H1)] })
    const b = createCase({ title: 'b', items: [img(H1)] })
    const c = createCase({ title: 'c', items: [img(H2)] })
    const d = createCase({ title: 'd', items: [img(H2)] })
    const e = createCase({ title: 'e', items: [img(H2)] })
    const text = createCase({ title: 'text' })
    const groups = await findDuplicateGroups([a, b, c, d, e, text])
    expect(groups.map((g) => [g.hash, g.cases.map((x) => x.title)])).toEqual([
      [H2, ['c', 'd', 'e']],
      [H1, ['a', 'b']],
    ])
  })

  it('ignoriert Einzelstücke, Textfälle und Pfad-Videos', async () => {
    const one = createCase({ title: 'x', items: [img(H1)] })
    const ref1 = createCase({ title: 'r1', items: [{ id: '1', kind: 'video-ref', path: 'p' }] })
    const ref2 = createCase({ title: 'r2', items: [{ id: '2', kind: 'video-ref', path: 'p' }] })
    expect(await findDuplicateGroups([one, ref1, ref2, createCase({ title: 't' })])).toEqual([])
  })
})

describe('mergeInto / metadataLoss über Felder', () => {
  it('übernimmt Texte feldweise mit Herkunft, ohne Doppelungen', async () => {
    const { mergeInto, metadataLoss } = await import('./duplicates')
    const keep = createCase({ title: 'K', fields: { n: 'gleich' } })
    const other = createCase({ title: 'O', fields: { n: 'gleich', d: 'neu', h: 'versteckt' } })
    expect(metadataLoss(keep, [other]).texts).toBe(true)
    const merged = mergeInto(keep, [other])
    expect(merged.fields).toEqual({
      n: 'gleich',
      d: '[aus „O"]\nneu',
      h: '[aus „O"]\nversteckt',
    })
    expect(metadataLoss(merged, [other]).texts).toBe(false)
  })
})
