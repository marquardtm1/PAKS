import { describe, expect, it } from 'vitest'
import type { CaseDraft } from './toCases'
import { draftDefault, importSummary, isDraftSelected, isImageOn } from './selection'
import { geometryOf, needsRender } from './render'
import type { PptxImage } from './read'

const img = (path: string): PptxImage => ({
  path,
  mime: 'image/png',
  quarterTurns: 0,
  freeRotation: false,
  flipH: false,
  flipV: false,
  box: { x: 0, y: 0, w: 1, h: 1 },
})
const draft = (key: string, d: Partial<CaseDraft> = {}): CaseDraft => ({
  key,
  slides: [1],
  title: key,
  titleFallback: false,
  fields: {},
  images: [],
  videos: [],
  hidden: false,
  textOnly: false,
  sensitive: false,
  skippedImages: 0,
  linkedMedia: 0,
  audio: 0,
  unsupportedVideos: 0,
  freeRotation: 0,
  ...d,
})

describe('Auswahl im PowerPoint-Import (#44)', () => {
  it('Vorgaben: ausgeblendet ab, Textfall je nach Wahl', () => {
    expect(draftDefault(draft('a'), 'case')).toBe(true)
    expect(draftDefault(draft('a', { hidden: true }), 'case')).toBe(false)
    expect(isDraftSelected(draft('a', { textOnly: true }), {}, 'case')).toBe(true)
    expect(isDraftSelected(draft('a', { textOnly: true }), { a: true }, 'skip')).toBe(false)
    expect(isDraftSelected(draft('a', { hidden: true }), { a: true }, 'case')).toBe(true)
    expect(isDraftSelected(draft('a'), { a: false }, 'case')).toBe(false)
  })

  it('Bilder: Logo ab, Wahl des Nutzers gilt', () => {
    const logo = new Set(['logo.png'])
    expect(isImageOn('1:0', 'logo.png', {}, logo)).toBe(false)
    expect(isImageOn('1:0', 'logo.png', { '1:0': true }, logo)).toBe(true)
    expect(isImageOn('1:1', 'x.png', {}, logo)).toBe(true)
  })

  it('Zusammenfassung zählt nur Ausgewähltes', () => {
    const drafts = [
      draft('1-1', { images: [{ key: '1:0', slide: 1, image: img('a.png') }, { key: '1:1', slide: 1, image: img('logo.png') }] }),
      draft('2-2', { hidden: true, images: [{ key: '2:0', slide: 2, image: img('b.png') }] }),
      draft('3-3', { textOnly: true, sensitive: true }),
    ]
    expect(importSummary(drafts, {}, {}, new Set(['logo.png']), 'case')).toEqual({ cases: 2, images: 1, videos: 0, sensitive: 1 })
    expect(importSummary(drafts, { '2-2': true }, {}, new Set(), 'skip')).toEqual({ cases: 2, images: 3, videos: 0, sensitive: 0 })
  })

  it('Videos zählen, abgewählte nicht', () => {
    const video = { path: 'm.mp4', mime: 'video/mp4', size: 1, box: { x: 0, y: 0, w: 1, h: 1 } }
    const drafts = [draft('1-1', { videos: [{ key: '1:v0', slide: 1, video }, { key: '1:v1', slide: 1, video: { ...video, path: 'n.mp4' } }] })]
    expect(importSummary(drafts, {}, { '1:v1': false }, new Set(), 'case').videos).toBe(1)
  })
})

describe('Bildgeometrie (#44)', () => {
  it('Zuschnitt und Vierteldrehung', () => {
    expect(geometryOf(1000, 500, { quarterTurns: 0 })).toEqual({ sx: 0, sy: 0, sw: 1000, sh: 500, width: 1000, height: 500 })
    expect(geometryOf(1000, 500, { crop: { l: 0.1, t: 0.2, r: 0.1, b: 0 }, quarterTurns: 1 })).toEqual({
      sx: 100,
      sy: 100,
      sw: 800,
      sh: 400,
      width: 400,
      height: 800,
    })
  })

  it('Original bleibt, wenn nichts zu tun ist', () => {
    const base = { quarterTurns: 0 as const, flipH: false, flipV: false }
    expect(needsRender(base)).toBe(false)
    expect(needsRender(base, { x: 0, y: 0, w: 1, h: 1 })).toBe(false)
    expect(needsRender(base, { x: 0.1, y: 0, w: 0.8, h: 1 })).toBe(true)
    expect(needsRender({ ...base, flipV: true })).toBe(true)
    expect(needsRender({ ...base, crop: { l: 0.1, t: 0, r: 0, b: 0 } })).toBe(true)
  })
})
