import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import type { Annotation, Case, FieldDef } from '@/lib/types'
import { createCase } from '@/lib/case'
import { readPresentation } from '@/lib/pptx/read'
import { testXml } from '@/lib/pptx/testing'
import { buildPlan, type PlanOptions } from './plan'
import { addEmptyEffects, countPictures, paraRuns, PALETTE, writePptx } from './write'

// 1 × 1 Pixel, PNG
const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
)
const png = () => new Blob([PNG], { type: 'image/png' })
const mp4 = () => new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], { type: 'video/mp4' })

const defs: FieldDef[] = [
  { id: 'field-description', name: 'Beschreibung', order: 0, multiline: true, hidden: false, private: false },
  { id: 'field-notes', name: 'Notizen', order: 1, multiline: true, hidden: false, private: false },
]

const arrow: Annotation = { id: 'a', type: 'arrow', color: 'red', x1: 0.1, y1: 0.1, x2: 0.6, y2: 0.6, label: 'Befund' }

const cases: Case[] = [
  createCase({
    title: 'Glioblastom',
    fields: { 'field-description': 'Schmetterling', 'field-notes': 'Nur für mich als Sprecher' },
    items: [{ id: 'i1', kind: 'image', media: 'img', mime: 'image/png', annotations: [arrow] }],
  }),
  createCase({
    title: 'Video',
    items: [{ id: 'v', kind: 'video', media: 'vid', mime: 'video/mp4', poster: 'img' }],
  }),
]

const options = (extra: Partial<PlanOptions> = {}): PlanOptions => ({
  layout: 'single',
  series: 'each',
  stacks: 'cover',
  marks: 'shapes',
  videos: true,
  placement: {},
  ...extra,
})

const plan = (extra: Partial<PlanOptions> = {}) =>
  buildPlan(
    cases.map((c) => ({ case: c, privateEntries: [] })),
    options(extra),
    { fieldDefs: defs, tagGroups: [], settings: { practiceTitleRoleMedia: 'answer', practiceTitleRoleText: 'question' }, locale: 'de' },
  )

const write = (p: ReturnType<typeof plan>, extra: Partial<Parameters<typeof writePptx>[1]> = {}) =>
  writePptx(p, {
    theme: 'dark',
    marks: 'shapes',
    title: 'Test',
    getMedia: async (h) => (h === 'img' ? png() : h === 'vid' ? mp4() : null),
    measure: async () => ({ w: 800, h: 600 }),
    ...extra,
  })

describe('PowerPoint schreiben', () => {
  it('Folien, Text, Notizen und Bilder lassen sich wieder lesen', async () => {
    const p = plan({ titleSlide: { title: 'Fortbildung', subtitle: 'Dezember' } })
    const progress: boolean[] = []
    const { bytes, missing } = await write(p, { onProgress: (x) => progress.push(x.packing) })
    expect(missing).toEqual([])
    expect(progress[progress.length - 1]).toBe(true)
    const read = await readPresentation(bytes, testXml)
    if (!read.ok) throw new Error(read.error)
    const slides = read.deck.slides
    expect(slides).toHaveLength(3)
    expect(read.deck.slideSize.w / read.deck.slideSize.h).toBeCloseTo(16 / 9, 2)
    expect(slides[0].texts.join(' ')).toContain('Fortbildung')
    expect(slides[1].texts.join(' ')).toContain('Glioblastom')
    expect(slides[1].texts.join(' ')).toContain('Schmetterling')
    expect(slides[1].texts.join(' ')).toContain('Befund')
    expect(slides[1].notes).toContain('Nur für mich als Sprecher')
    expect(slides[1].images).toHaveLength(1)
    expect(slides[2].videos).toHaveLength(1)
  })

  it('Markierungen als Formen: Pfeil mit Spitze, ohne Schein und Kontur', async () => {
    const { bytes } = await write(plan())
    const files = unzipSync(bytes)
    const xml = strFromU8(files['ppt/slides/slide1.xml'])
    expect(xml).toContain('prstGeom prst="line"')
    expect(xml).toContain('tailEnd type="triangle"')
    expect(xml).not.toContain('outerShdw')
    expect(xml).not.toContain('a:glow')
  })

  it('alle Formen ausdrücklich ohne Effekte, nichts aus dem Formstil; Schriftkontur bleibt', async () => {
    const text: Annotation = { id: 't', type: 'text', color: 'yellow', x: 0.5, y: 0.5, label: 'Nekrose' }
    const circle: Annotation = { id: 'c', type: 'circle', color: 'green', x: 0.2, y: 0.2, w: 0.2, h: 0.2 }
    const rect: Annotation = { id: 'r', type: 'rect', color: 'blue', x: 0.6, y: 0.1, w: 0.2, h: 0.2 }
    const withMarks = createCase({
      title: 'Formen',
      items: [{ id: 'i', kind: 'image', media: 'img', mime: 'image/png', annotations: [arrow, circle, rect, text] }],
    })
    const p = buildPlan(
      [{ case: withMarks, privateEntries: [] }],
      options(),
      { fieldDefs: defs, tagGroups: [], settings: { practiceTitleRoleMedia: 'answer', practiceTitleRoleText: 'question' }, locale: 'de' },
    )
    const { bytes } = await write(p)
    const files = unzipSync(bytes)
    const parts = Object.keys(files).filter((k) => /^ppt\/(slides|slideLayouts|slideMasters)\/[^/]+\.xml$/.test(k))
    expect(parts.length).toBeGreaterThan(2)
    for (const name of parts) {
      const xml = strFromU8(files[name])
      expect(xml, name).not.toMatch(/Shdw|<a:glow|<a:softEdge|<a:reflection|<p:style|effectRef/)
      const spPr = xml.match(/<p:spPr[\s\S]*?<\/p:spPr>|<p:spPr\s*\/>/g) ?? []
      for (const s of spPr) expect(s, name).toMatch(/<a:effectLst\/>/)
    }
    const slide = strFromU8(files['ppt/slides/slide1.xml'])
    expect(slide).toContain('prst="line"')
    expect(slide).toContain('prst="ellipse"')
    // Schriftkontur des Texts bleibt (a:ln im Textlauf).
    expect(slide).toMatch(/<a:rPr[^>]*>\s*<a:ln w="\d+">/)
    // Die Datei lässt sich weiterhin lesen.
    const read = await readPresentation(bytes, testXml)
    expect(read.ok).toBe(true)
  })

  it('leere Effektliste an der richtigen Stelle, vorhandene bleibt', () => {
    expect(addEmptyEffects('<p:spPr><a:ln/></p:spPr>')).toBe('<p:spPr><a:ln/><a:effectLst/></p:spPr>')
    expect(addEmptyEffects('<p:spPr><a:ln/><a:extLst/></p:spPr>')).toBe('<p:spPr><a:ln/><a:effectLst/><a:extLst/></p:spPr>')
    expect(addEmptyEffects('<p:spPr/>')).toBe('<p:spPr><a:effectLst/></p:spPr>')
    const own = '<p:spPr><a:effectLst><a:outerShdw/></a:effectLst></p:spPr>'
    expect(addEmptyEffects(own)).toBe(own)
  })

  it('eingebrannt: keine Formen, Bild wird neu gezeichnet', async () => {
    const rendered: number[] = []
    const { bytes } = await write(plan({ marks: 'burned' }), {
      marks: 'burned',
      render: async (_b, o) => {
        rendered.push(o.annotations.length)
        return { blob: png(), w: 800, h: 600 }
      },
    })
    expect(rendered).toEqual([1])
    const xml = strFromU8(unzipSync(bytes)['ppt/slides/slide1.xml'])
    expect(xml).not.toContain('prst="line"')
  })

  it('meldet fehlende Bilder und bricht auf Wunsch ab', async () => {
    const { missing } = await write(plan(), { getMedia: async () => null })
    expect(missing.sort()).toEqual(['img', 'vid'])
    const ctrl = new AbortController()
    ctrl.abort()
    await expect(write(plan(), { signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('zählt die Bilder für den Fortschritt', () => {
    expect(countPictures(plan())).toBe(2)
  })

  it('Kategorienfarbe wird auf dem Hintergrund lesbar', () => {
    const runs = paraRuns([{ text: 'Region: Gehirn', role: 'tag', color: '#000080' }], 20, PALETTE.dark)
    expect(runs[0].options?.color).not.toBe('000080')
  })
})
