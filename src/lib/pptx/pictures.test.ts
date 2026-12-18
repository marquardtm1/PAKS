import { describe, expect, it } from 'vitest'
import type { PptxImage } from './read'
import type { CaseDraft, DraftImage } from './toCases'
import { pictureCounts, picturesOf } from './pictures'

const img = (path: string, x: number): PptxImage => ({
  path,
  mime: 'image/png',
  quarterTurns: 0,
  freeRotation: false,
  flipH: false,
  flipV: false,
  box: { x, y: 0, w: 10, h: 10 },
})
const di = (slide: number, i: number, path: string): DraftImage => ({ key: `${slide}:${i}`, slide, image: img(path, i * 20) })
const draft = (d: Partial<CaseDraft>): CaseDraft => ({
  key: '1-2',
  slides: [1, 2],
  title: 't',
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
const video = { key: '2:v0', slide: 2, video: { path: 'v.mp4', mime: 'video/mp4', size: 1, box: { x: 50, y: 0, w: 10, h: 10 } } }
const d = draft({ images: [di(1, 0, 'a'), di(1, 1, 'logo'), di(2, 0, 'b')], videos: [video] })
const all = () => true
const kinds = (p: ReturnType<typeof picturesOf>) => p.map((x) => `${x.kind}:${x.key}`)

describe('Serien je „Übernehmen als“ (#44)', () => {
  it('Einzelne Bilder: Bilder und Videos in Leserichtung', () => {
    expect(kinds(picturesOf(d, 'images', false, all, all))).toEqual(['image:1:0', 'image:1:1', 'image:2:0', 'video:2:v0'])
  })

  it('Bildtafel ab zwei Bildern je Folie, sonst das Bild selbst; Videos bleiben', () => {
    expect(kinds(picturesOf(d, 'board', false, all, all))).toEqual(['board:1:board', 'image:2:0', 'video:2:v0'])
  })

  it('abgewähltes Bild fehlt auch auf der Tafel (Logo) — dann bleibt ein Bild', () => {
    const p = picturesOf(d, 'board', false, (im) => im.image.path !== 'logo', all)
    expect(kinds(p)).toEqual(['image:1:0', 'image:2:0', 'video:2:v0'])
  })

  it('einzelne Bilder als weitere Serien', () => {
    expect(kinds(picturesOf(d, 'board', true, all, all))).toEqual([
      'board:1:board',
      'image:1:0',
      'image:1:1',
      'image:2:0',
      'video:2:v0',
    ])
  })

  it('Ganze Folie: je Folie die Seite, auch ohne Bild', () => {
    const textOnly = draft({ slides: [3], key: '3-3' })
    expect(kinds(picturesOf(textOnly, 'page', false, all, all))).toEqual(['page:3:page'])
    expect(kinds(picturesOf(d, 'page', false, all, all))).toEqual(['page:1:page', 'page:2:page', 'video:2:v0'])
    expect(pictureCounts(picturesOf(d, 'page', true, all, all))).toEqual({ images: 5, videos: 1 })
  })

  it('Folie ohne Seite im PDF: Einzelbilder', () => {
    expect(kinds(picturesOf(d, 'page', false, all, all, (n) => n !== 1))).toEqual([
      'image:1:0',
      'image:1:1',
      'page:2:page',
      'video:2:v0',
    ])
  })
})
