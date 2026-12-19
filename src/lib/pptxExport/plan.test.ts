import { describe, expect, it } from 'vitest'
import type { Annotation, Case, FieldDef, MediaItem, TagGroup } from '@/lib/types'
import { createCase } from '@/lib/case'
import type { ExportCase } from './prepare'
import {
  BODY_MIN_PT,
  buildPlan,
  estimateLines,
  fitBox,
  fitText,
  framesOf,
  gridBoxes,
  planMedia,
  type Para,
  type PlanContext,
  type PlanOptions,
} from './plan'

const def = (id: string, order: number, extra: Partial<FieldDef> = {}): FieldDef => ({
  id,
  name: id === 'field-description' ? 'Beschreibung' : id === 'field-notes' ? 'Notizen' : id,
  order,
  multiline: true,
  hidden: false,
  private: false,
  ...extra,
})

const groups: TagGroup[] = [
  { id: 'reg', name: 'Region', colorHex: '#2ea043', required: false, values: ['Gehirn'], order: 0 },
]

const ctx: PlanContext = {
  fieldDefs: [def('field-description', 0), def('field-notes', 1), def('frage', 2, { practiceRole: 'question' })],
  tagGroups: groups,
  settings: { practiceTitleRoleMedia: 'answer', practiceTitleRoleText: 'question' },
  locale: 'de',
}

const options = (extra: Partial<PlanOptions> = {}): PlanOptions => ({
  layout: 'single',
  series: 'each',
  stacks: 'cover',
  marks: 'shapes',
  videos: true,
  placement: {},
  ...extra,
})

const arrow = (id: string, label?: string): Annotation => ({
  id,
  type: 'arrow',
  color: 'red',
  x1: 0.1,
  y1: 0.1,
  x2: 0.5,
  y2: 0.5,
  ...(label ? { label } : {}),
})

const image = (id: string, annotations: Annotation[] = [], label?: string): MediaItem => ({
  id,
  kind: 'image',
  media: `hash-${id}`,
  mime: 'image/png',
  annotations,
  ...(label ? { label } : {}),
})

const stack = (n: number, annotated: number[] = []): MediaItem => ({
  id: 'st',
  kind: 'stack',
  slices: Array.from({ length: n }, (_, i) => ({
    id: `s${i}`,
    media: `slice-${i}`,
    mime: 'image/png',
    ...(annotated.includes(i) ? { annotations: [arrow(`a${i}`)] } : {}),
  })),
})

const ec = (c: Case, extra: Partial<ExportCase> = {}): ExportCase => ({ case: c, privateEntries: [], ...extra })

describe('Geometrie', () => {
  it('passt ein Bild zentriert ein', () => {
    expect(fitBox({ x: 0, y: 0, w: 10, h: 5 }, 100, 100)).toEqual({ x: 2.5, y: 0, w: 5, h: 5 })
  })
  it('bis 4 Bilder: nebeneinander, 4 als 2 × 2', () => {
    const area = { x: 0, y: 0, w: 10, h: 6 }
    expect(gridBoxes(area, 1)).toEqual([area])
    expect(gridBoxes(area, 3).map((b) => b.y)).toEqual([0, 0, 0])
    expect(gridBoxes(area, 4).map((b) => [b.x > 0, b.y > 0])).toEqual([
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ])
  })
})

describe('Text einpassen', () => {
  const box = { x: 0, y: 0, w: 4, h: 3 }
  it('verkleinert nicht unter 16 pt; der Rest geht in die Notizen', () => {
    const long: Para[] = Array.from({ length: 40 }, (_, i) => ({ text: `Absatz ${i} mit etwas Text darin`, role: 'body' }))
    const fitted = fitText(long, box, 'Fortsetzung')
    expect(fitted.fontPt).toBe(BODY_MIN_PT)
    expect(fitted.overflow.length).toBeGreaterThan(0)
    expect(fitted.paras[fitted.paras.length - 1]).toMatchObject({ role: 'more', text: 'Fortsetzung' })
    const shownText = fitted.paras.filter((p) => p.role === 'body').map((p) => p.text)
    const restText = fitted.overflow.map((p) => p.text)
    expect(shownText.length + restText.length).toBeGreaterThanOrEqual(40)
  })
  it('kurzer Text bleibt groß', () => {
    expect(fitText([{ text: 'kurz', role: 'body' }], box, '').fontPt).toBe(20)
  })
  it('teilt einen langen Absatz an einer Wortgrenze', () => {
    const words = Array.from({ length: 400 }, (_, i) => `Wort${i}`).join(' ')
    const fitted = fitText([{ text: words, role: 'body' }], box, 'mehr')
    expect(fitted.paras[0].text.endsWith(' …')).toBe(true)
    expect(fitted.overflow[0].text.startsWith('… ')).toBe(true)
  })
  it('schätzt Zeilen mit Umbrüchen', () => {
    expect(estimateLines('a\nb', 1000, 20)).toBe(2)
  })
})

describe('Bilder eines Falls', () => {
  const c = createCase({ title: 'T', items: [image('a'), stack(9, [1, 7]), { id: 'r', kind: 'video-ref', path: 'x' }] })
  it('jede Serie; Stapel: Vorschau-Schicht oder zusätzlich markierte', () => {
    expect(framesOf(c, { series: 'each', stacks: 'cover' }).map((f) => [f.series, f.slice])).toEqual([
      [0, 0],
      [1, 4],
    ])
    expect(framesOf(c, { series: 'each', stacks: 'annotated' }).map((f) => f.slice)).toEqual([0, 1, 4, 7])
    expect(framesOf(c, { series: 'first', stacks: 'annotated' })).toHaveLength(1)
  })
})

describe('Folienplan', () => {
  const c = createCase({
    title: 'Glioblastom',
    fields: { 'field-description': 'Randständig KM-anreichernd', 'field-notes': 'Merke: Schmetterling', frage: 'Diagnose?' },
    groupValues: { reg: ['Gehirn'] },
    freeTags: ['Lehrfall'],
    items: [image('a', [arrow('x', 'Nekrose')]), image('b', [], 'T2 ax')],
  })

  it('ein Fall je Folie: jede Serie eigene Folie, Text nur auf der ersten', () => {
    const { slides } = buildPlan([ec(c)], options(), ctx)
    expect(slides).toHaveLength(2)
    expect(slides[0].heading).toBe('Glioblastom')
    const texts = slides[0].text!.paras.map((p) => p.text)
    expect(texts).toContain('Randständig KM-anreichernd')
    expect(texts).toContain('Region: Gehirn')
    expect(texts).toContain('Nekrose')
    expect(texts).not.toContain('Merke: Schmetterling') // Notizen-Feld → Sprechernotizen
    expect(texts.join()).not.toContain('Lehrfall') // freie Stichwörter: weglassen
    expect(slides[0].notes).toContain('Merke: Schmetterling')
    expect(slides[0].pictures[0].annotations).toHaveLength(1)
    expect(slides[1].subheading).toBe('T2 ax')
    expect(slides[1].text).toBeUndefined()
  })

  it('Serien nebeneinander: beide Bilder auf einer Folie', () => {
    const { slides } = buildPlan([ec(c)], options({ series: 'grid' }), ctx)
    expect(slides).toHaveLength(1)
    expect(slides[0].pictures).toHaveLength(2)
  })

  it('Frage und Lösung: Frage ohne Markierungen und ohne Titel, Lösung mit allem', () => {
    const { slides } = buildPlan([ec(c)], options({ layout: 'quiz' }), ctx)
    expect(slides.map((s) => s.subheading)).toEqual(['Frage', 'Lösung', 'T2 ax'])
    expect(slides[0].heading).toBe('Fall 1')
    expect(slides[0].pictures[0].annotations).toEqual([])
    expect(slides[0].text!.paras.map((p) => p.text)).toEqual(['Diagnose?'])
    expect(slides[0].notes).not.toContain('Glioblastom')
    expect(slides[1].heading).toBe('Glioblastom')
    expect(slides[1].pictures[0].annotations).toHaveLength(1)
    expect(slides[1].text!.paras.map((p) => p.text)).not.toContain('Diagnose?')
  })

  it('Nur Bild: kein Textblock, alles in den Notizen', () => {
    const { slides } = buildPlan([ec(c)], options({ layout: 'image', series: 'first' }), ctx)
    expect(slides).toHaveLength(1)
    expect(slides[0].text).toBeUndefined()
    expect(slides[0].compact).toBe(true)
    expect(slides[0].notes).toContain('Randständig KM-anreichernd')
    expect(slides[0].notes).toContain('Nekrose')
  })

  it('Markierungen weglassen: keine Formen, keine Legende', () => {
    const { slides } = buildPlan([ec(c)], options({ marks: 'none', series: 'first' }), ctx)
    expect(slides[0].pictures[0].annotations).toEqual([])
    expect(slides[0].text!.paras.map((p) => p.text)).not.toContain('Nekrose')
  })

  it('Ort je Element wählbar', () => {
    const { slides } = buildPlan(
      [ec(c)],
      options({ series: 'first', placement: { title: 'notes', categories: 'omit', 'field:field-notes': 'slide' } }),
      ctx,
    )
    expect(slides[0].heading).toBe('Fall 1')
    expect(slides[0].notes).toContain('Glioblastom')
    const texts = slides[0].text!.paras.map((p) => p.text)
    expect(texts).toContain('Merke: Schmetterling')
    expect(texts).not.toContain('Region: Gehirn')
  })

  it('Textfall: Folie ohne Bild; als Frage und Lösung zwei Folien mit Titel als Frage', () => {
    const t = createCase({ title: 'Fazekas', fields: { 'field-description': 'Grad 0–3' } })
    expect(buildPlan([ec(t)], options(), ctx).slides).toHaveLength(1)
    const quiz = buildPlan([ec(t)], options({ layout: 'quiz' }), ctx).slides
    expect(quiz).toHaveLength(2)
    expect(quiz[0].heading).toBe('Fazekas')
    expect(quiz[1].text!.paras.map((p) => p.text)).toContain('Grad 0–3')
  })

  it('Quellenangabe und private Einträge', () => {
    const { slides } = buildPlan(
      [
        ec(c, {
          attribution: { packageName: 'Neuro', author: 'Dr. A', license: 'CC BY' },
          privateEntries: [{ fieldId: null, name: '', text: 'meine Notiz' }],
        }),
      ],
      options({ series: 'first' }),
      ctx,
    )
    expect(slides[0].source).toBe('Quelle: Neuro · Dr. A · CC BY')
    expect(slides[0].notes).toContain('Quelle: Neuro')
    expect(slides[0].notes).toContain('Eigene Notiz:\nmeine Notiz') // Vorgabe: Notizen
  })

  it('Stapel: Unterzeile mit Schicht', () => {
    const s = createCase({ title: 'S', items: [stack(9, [2])] })
    const { slides } = buildPlan([ec(s)], options({ stacks: 'annotated' }), ctx)
    expect(slides.map((x) => x.subheading)).toEqual(['Schicht 3 / 9', 'Schicht 5 / 9'])
  })

  it('Videos: MP4 eingebettet, WebM nur Vorschaubild mit Hinweis', () => {
    const v = createCase({
      title: 'V',
      items: [
        { id: 'v1', kind: 'video', media: 'mp4', mime: 'video/mp4', poster: 'p1' },
        { id: 'v2', kind: 'video', media: 'webm', mime: 'video/webm', poster: 'p2' },
      ],
    })
    const { slides, warnings } = buildPlan([ec(v)], options(), ctx)
    expect(slides[0].pictures[0]).toMatchObject({ kind: 'video', video: 'mp4', image: 'p1' })
    expect(slides[1].pictures[0]).toMatchObject({ kind: 'image', image: 'p2' })
    expect(warnings).toEqual([{ kind: 'video-not-embeddable', caseId: v.id, title: 'V' }])
    const off = buildPlan([ec(v)], options({ videos: false }), ctx)
    expect(off.slides[0].pictures[0].kind).toBe('image')
  })

  it('nennt jede Datei der Präsentation einmal', () => {
    const plan = buildPlan([ec(c)], options({ layout: 'quiz' }), ctx)
    expect(planMedia(plan).sort()).toEqual(['hash-a', 'hash-b'])
  })

  it('Titelfolie', () => {
    const { slides } = buildPlan([ec(c)], options({ titleSlide: { title: 'Fortbildung', subtitle: '19.12.2026' } }), ctx)
    expect(slides[0]).toMatchObject({ kind: 'title', heading: 'Fortbildung', subheading: '19.12.2026' })
  })
})
