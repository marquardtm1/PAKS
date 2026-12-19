/**
 * PowerPoint-Export (#45), Schritt 2 der Kette: Folienplan. Rein, getestet;
 * kennt die Bibliothek nicht. Aus den vorbereiteten Fällen (prepare.ts) und
 * den Optionen entsteht eine Liste von Folien mit Bildflächen, Textblöcken
 * und Sprechernotizen. Maße in Zoll auf einer 16:9-Folie (13,333 × 7,5).
 *
 * Bilder werden hier nur als Fläche geplant; die genaue Lage im Seitenverhältnis
 * bestimmt der Schreiber, sobald er die Pixelgröße kennt (fitBox).
 */
import type { Annotation, AnnotationColor, Case, FieldDef, MediaItem, Settings, TagGroup } from '@/lib/types'
import type { Locale, MessageParams } from '@/i18n/translate'
import type { MessageKey } from '@/i18n/de'
import { translate } from '@/i18n/translate'
import { NOTES_FIELD_ID, orderedFields } from '@/lib/fields'
import { coverSliceIndex, frameAnnotations, frameHash, isStack, sliceCount, annotatedSlices } from '@/lib/caseMedia'
import { computeAnnotationIndices, hasLabel } from '@/lib/annotations'
import { practiceRoleOf, titleRoleOf } from '@/lib/practice/roles'
import type { ExportCase } from './prepare'

// ── Optionen ─────────────────────────────────────────────────────────────────

/** Aufbau je Fall. */
export type SlideLayout = 'single' | 'quiz' | 'image'
/** Mehrere Serien: jede auf eigener Folie · nur die erste · nebeneinander (bis 4 je Folie). */
export type SeriesMode = 'each' | 'first' | 'grid'
/** Stapel: Vorschau-Schicht · zusätzlich alle Schichten mit Markierungen. */
export type StackMode = 'cover' | 'annotated'
/** Markierungen: als bearbeitbare Formen · ins Bild eingebrannt · weglassen. */
export type MarksMode = 'shapes' | 'burned' | 'none'
/** Wohin ein Element kommt. */
export type Placement = 'slide' | 'notes' | 'omit'

/**
 * Elemente mit wählbarem Ort: Titel, Kategorien, freie Stichwörter, Legende der
 * beschrifteten Markierungen, private Felder samt eigener Notiz (nur auf Wahl)
 * und jedes Feld als `field:<id>`.
 */
export type ElementKey = 'title' | 'categories' | 'freeTags' | 'legend' | 'private' | `field:${string}`

export interface PlanOptions {
  layout: SlideLayout
  series: SeriesMode
  stacks: StackMode
  marks: MarksMode
  /** Eingebettete Videos mitnehmen (sonst nur das Vorschaubild). */
  videos: boolean
  /** Ort je Element; fehlende Einträge → defaultPlacement. */
  placement: Partial<Record<ElementKey, Placement>>
  /** Titelfolie (leer = keine). */
  titleSlide?: { title: string; subtitle: string }
}

/** Vorgabe-Ort eines Elements. */
export function defaultPlacement(key: ElementKey): Placement {
  if (key === 'freeTags') return 'omit'
  if (key === 'private') return 'notes'
  if (key === `field:${NOTES_FIELD_ID}`) return 'notes'
  return 'slide'
}

export function placementOf(options: Pick<PlanOptions, 'placement'>, key: ElementKey): Placement {
  return options.placement[key] ?? defaultPlacement(key)
}

// ── Geometrie ────────────────────────────────────────────────────────────────

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export const SLIDE_W = 13.333
export const SLIDE_H = 7.5
const MARGIN = 0.4
const GAP = 0.3
/** Anteil der Bildfläche an der Breite, wenn eine Textspalte daneben steht. */
const IMAGE_SHARE = 0.62

export const HEADING_BOX: Box = { x: MARGIN, y: 0.25, w: SLIDE_W - 2 * MARGIN, h: 0.75 }
/** Kleinere Überschrift beim Aufbau „Nur Bild“. */
export const HEADING_BOX_SMALL: Box = { x: MARGIN, y: 0.15, w: SLIDE_W - 2 * MARGIN, h: 0.5 }
export const FOOTER_BOX: Box = { x: MARGIN, y: SLIDE_H - 0.42, w: SLIDE_W - 2 * MARGIN, h: 0.3 }
const BODY_TOP = 1.15
const BODY_TOP_IMAGE = 0.75
const BODY_BOTTOM = SLIDE_H - 0.5

/** Rechteck im Seitenverhältnis w:h in die Fläche einpassen, zentriert. */
export function fitBox(area: Box, w: number, h: number): Box {
  if (!(w > 0 && h > 0)) return area
  const scale = Math.min(area.w / w, area.h / h)
  const fw = w * scale
  const fh = h * scale
  return { x: area.x + (area.w - fw) / 2, y: area.y + (area.h - fh) / 2, w: fw, h: fh }
}

/** Fläche für n Bilder nebeneinander (1–4; 4 = 2 × 2). */
export function gridBoxes(area: Box, n: number): Box[] {
  if (n <= 1) return [area]
  if (n === 4) {
    const w = (area.w - GAP) / 2
    const h = (area.h - GAP) / 2
    return [0, 1, 2, 3].map((i) => ({ x: area.x + (i % 2) * (w + GAP), y: area.y + Math.floor(i / 2) * (h + GAP), w, h }))
  }
  const w = (area.w - GAP * (n - 1)) / n
  return Array.from({ length: n }, (_, i) => ({ x: area.x + i * (w + GAP), y: area.y, w, h: area.h }))
}

// ── Text ─────────────────────────────────────────────────────────────────────

/** Höchste und kleinste Schriftgröße im Textblock (pt). Darunter → Sprechernotizen. */
export const BODY_MAX_PT = 20
export const BODY_MIN_PT = 16

export type ParaRole = 'label' | 'body' | 'tag' | 'legend' | 'private' | 'more'

export interface Para {
  text: string
  role: ParaRole
  /** Farbe der Kategorie (Hex) bzw. der Markierung. Der Schreiber macht sie lesbar. */
  color?: string
  annotationColor?: AnnotationColor
  /** Legende: Symbol der Form. */
  shape?: Annotation['type']
  /** Legende: Nummer der Markierung (wie im Bild). */
  index?: number | null
  /** Abstand vor dem Absatz (neuer Abschnitt). */
  spaceBefore?: boolean
}

/** Geschätzte Zahl der Zeilen eines Absatzes (mittlere Zeichenbreite ≈ 0,5 em). */
export function estimateLines(text: string, widthPt: number, fontPt: number): number {
  const perLine = Math.max(1, Math.floor(widthPt / (fontPt * 0.5)))
  return text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0)
}

const LINE_FACTOR = 1.2
/** Labels kleiner als der Text. */
const labelPt = (fontPt: number) => Math.max(12, Math.round(fontPt * 0.7))

function paraHeightPt(p: Para, widthPt: number, fontPt: number): number {
  const fs = p.role === 'label' ? labelPt(fontPt) : fontPt
  return estimateLines(p.text, widthPt, fs) * fs * LINE_FACTOR + (p.spaceBefore ? fontPt * 0.5 : 0)
}

export interface FittedText {
  fontPt: number
  paras: Para[]
  /** Was nicht mehr passt (geht in die Sprechernotizen). */
  overflow: Para[]
}

/**
 * Text in die Fläche einpassen: erst von 20 bis 16 pt verkleinern; passt es
 * dann noch nicht, bleibt der Rest für die Sprechernotizen (mit Vermerk auf
 * der Folie). Ein zu langer Absatz wird an einer Wortgrenze geteilt.
 */
export function fitText(paras: Para[], box: Box, moreText: string): FittedText {
  const widthPt = box.w * 72
  const heightPt = box.h * 72
  const total = (fs: number, list: Para[]) => list.reduce((h, p) => h + paraHeightPt(p, widthPt, fs), 0)
  for (let fs = BODY_MAX_PT; fs >= BODY_MIN_PT; fs--) {
    if (total(fs, paras) <= heightPt) return { fontPt: fs, paras, overflow: [] }
  }
  const fs = BODY_MIN_PT
  const more: Para = { text: moreText, role: 'more', spaceBefore: true }
  const budget = heightPt - paraHeightPt(more, widthPt, fs)
  const shown: Para[] = []
  let used = 0
  let i = 0
  for (; i < paras.length; i++) {
    const h = paraHeightPt(paras[i], widthPt, fs)
    if (used + h > budget) break
    shown.push(paras[i])
    used += h
  }
  const overflow = paras.slice(i)
  // Den angebrochenen Absatz an einer Wortgrenze teilen, wenn noch Platz ist.
  const first = overflow[0]
  if (first && (first.role === 'body' || first.role === 'private')) {
    const words = first.text.split(' ')
    let lo = 0
    let hi = words.length
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2)
      const part = { ...first, text: words.slice(0, mid).join(' ') }
      if (used + paraHeightPt(part, widthPt, fs) <= budget) lo = mid
      else hi = mid - 1
    }
    if (lo > 0) {
      shown.push({ ...first, text: words.slice(0, lo).join(' ') + ' …' })
      overflow[0] = { ...first, text: '… ' + words.slice(lo).join(' '), spaceBefore: false }
    }
  }
  // Ein Label ohne seinen Text bleibt nicht allein am Ende stehen.
  while (shown.length > 0 && shown[shown.length - 1].role === 'label') overflow.unshift(shown.pop()!)
  shown.push(more)
  return { fontPt: fs, paras: shown, overflow }
}

/** Absätze als Text für die Sprechernotizen. */
export function parasToNotes(paras: Para[]): string {
  const out: string[] = []
  for (const p of paras) {
    if (p.role === 'more') continue
    if (p.spaceBefore && out.length > 0) out.push('')
    if (p.role === 'label') out.push(`${p.text}:`)
    else if (p.role === 'legend') out.push(`${p.index ? `${p.index} ` : ''}${p.text}`)
    else out.push(p.text)
  }
  return out.join('\n')
}

// ── Bilder ───────────────────────────────────────────────────────────────────

export interface PictureSpec {
  /** Serie im Fall und Schicht (Einzelbild/Video: 0). */
  series: number
  slice: number
  kind: 'image' | 'video'
  /** Bild (bei Videos das Vorschaubild, sofern vorhanden). */
  image?: string
  /** Video-Datei (nur wenn eingebettet). */
  video?: string
  mime?: string
  /** Fläche, in die das Bild eingepasst wird. */
  area: Box
  /** Markierungen, die auf diesem Bild gezeigt werden (leer = keine). */
  annotations: Annotation[]
  /** Unterzeile: Serienname, Schicht. */
  caption?: string
}

export interface SlideSpec {
  kind: 'title' | 'case'
  /** Fall-ID (Folien eines Falls) — für Fortschritt und Hinweise. */
  caseId?: string
  heading: string
  subheading?: string
  /** Überschrift klein (Aufbau „Nur Bild“). */
  compact?: boolean
  pictures: PictureSpec[]
  text?: { box: Box } & FittedText
  /** Sprechernotizen. */
  notes: string
  /** Quellenangabe unten (Paket-Fälle). */
  source?: string
}

export type PlanWarning =
  | { kind: 'video-not-embeddable'; caseId: string; title: string }
  | { kind: 'video-no-poster'; caseId: string; title: string }
  | { kind: 'text-to-notes'; caseId: string; title: string }

export interface ExportPlan {
  slides: SlideSpec[]
  warnings: PlanWarning[]
}

/** Videos, die PowerPoint auf Windows und Mac sicher abspielt. */
export function embeddableVideo(mime: string | undefined): boolean {
  return mime === 'video/mp4' || mime === 'video/quicktime' || mime === 'video/x-m4v'
}

interface Frame {
  series: number
  slice: number
  item: MediaItem
}

/** Welche Bilder eines Falls gezeigt werden, in Reihenfolge. */
export function framesOf(c: Case, options: Pick<PlanOptions, 'series' | 'stacks'>): Frame[] {
  const out: Frame[] = []
  c.items.forEach((item, series) => {
    if (item.kind === 'video-ref') return
    if (options.series === 'first' && out.length > 0) return
    if (isStack(item)) {
      const cover = coverSliceIndex(item)
      const slices = options.stacks === 'annotated' ? [...new Set([cover, ...annotatedSlices(item)])].sort((a, b) => a - b) : [cover]
      for (const slice of slices) out.push({ series, slice, item })
    } else {
      out.push({ series, slice: 0, item })
    }
  })
  return out
}

// ── Plan ─────────────────────────────────────────────────────────────────────

export interface PlanContext {
  fieldDefs: FieldDef[]
  tagGroups: TagGroup[]
  settings: Pick<Settings, 'practiceTitleRoleMedia' | 'practiceTitleRoleText'>
  locale: Locale
}


export function buildPlan(cases: ExportCase[], options: PlanOptions, ctx: PlanContext): ExportPlan {
  const tr = (key: MessageKey, params?: MessageParams) => translate(ctx.locale, key, params)
  const slides: SlideSpec[] = []
  const warnings: PlanWarning[] = []
  const place = (key: ElementKey) => placementOf(options, key)
  const defs = orderedFields(ctx.fieldDefs)
  const groups = [...ctx.tagGroups].sort((a, b) => a.order - b.order)

  if (options.titleSlide && options.titleSlide.title.trim()) {
    slides.push({
      kind: 'title',
      heading: options.titleSlide.title.trim(),
      subheading: options.titleSlide.subtitle.trim() || undefined,
      pictures: [],
      notes: '',
    })
  }

  cases.forEach((ec, caseIndex) => {
    const c = ec.case
    const number = tr('pptxExport.slide.caseNumber', { n: caseIndex + 1 })
    const source = ec.attribution
      ? tr('pptxExport.slide.source', {
          name: ec.attribution.packageName,
          author: ec.attribution.author || '—',
          license: ec.attribution.license,
        })
      : undefined

    // Textbausteine nach Ort
    const fieldParas = (role: 'question' | 'rest' | 'all', target: Placement): Para[] => {
      const list = defs.filter((d) => {
        if (place(`field:${d.id}`) !== target) return false
        if (role === 'all') return true
        const r = practiceRoleOf(d)
        return role === 'question' ? r === 'question' : r !== 'question'
      })
      const filled = list.map((d) => ({ d, text: (c.fields[d.id] ?? '').trim() })).filter((f) => f.text)
      const withLabels = filled.length > 1 || target === 'notes'
      const out: Para[] = []
      filled.forEach(({ d, text }, i) => {
        if (withLabels) out.push({ text: d.name, role: 'label', spaceBefore: i > 0 })
        out.push({ text, role: 'body', spaceBefore: !withLabels && i > 0 })
      })
      return out
    }
    const categoryParas = (target: Placement): Para[] => {
      const out: Para[] = []
      if (place('categories') === target) {
        for (const g of groups) {
          const values = c.groupValues[g.id] ?? []
          if (values.length) out.push({ text: `${g.name}: ${values.join(', ')}`, role: 'tag', color: g.colorHex })
        }
      }
      if (place('freeTags') === target && c.freeTags.length) {
        out.push({ text: tr('pptxExport.slide.freeTags', { tags: c.freeTags.join(', ') }), role: 'tag' })
      }
      if (out.length) out[0] = { ...out[0], spaceBefore: true }
      return out
    }
    const privateParas = (target: Placement): Para[] => {
      if (place('private') !== target || ec.privateEntries.length === 0) return []
      const out: Para[] = []
      ec.privateEntries.forEach((e) => {
        out.push({ text: e.fieldId ? e.name : tr('pptxExport.slide.personalNote'), role: 'label', spaceBefore: true })
        out.push({ text: e.text, role: 'private' })
      })
      return out
    }
    const legendParas = (pictures: PictureSpec[], target: Placement): Para[] => {
      if (place('legend') !== target || options.marks === 'none') return []
      const out: Para[] = []
      const multi = pictures.filter((p) => p.annotations.some((a) => hasLabel(a) && a.type !== 'text')).length > 1
      pictures.forEach((p, i) => {
        const labelled = p.annotations.filter((a) => hasLabel(a) && a.type !== 'text')
        if (!labelled.length) return
        const indices = computeAnnotationIndices(p.annotations)
        if (multi) out.push({ text: p.caption ?? tr('pptxExport.slide.picture', { n: i + 1 }), role: 'label', spaceBefore: true })
        labelled.forEach((a, j) =>
          out.push({
            text: a.label!.trim(),
            role: 'legend',
            annotationColor: a.color,
            shape: a.type,
            index: indices.get(a.id) ?? null,
            spaceBefore: !multi && j === 0,
          }),
        )
      })
      return out
    }

    const frames = framesOf(c, options)
    const picture = (f: Frame, area: Box, marks: boolean): PictureSpec | null => {
      const caption = captionOf(f, c.items.length, tr)
      if (f.item.kind === 'video') {
        const embed = options.videos && embeddableVideo(f.item.mime) && !!f.item.media
        if (options.videos && !embeddableVideo(f.item.mime)) warnings.push({ kind: 'video-not-embeddable', caseId: c.id, title: c.title })
        if (!embed && !f.item.poster) {
          warnings.push({ kind: 'video-no-poster', caseId: c.id, title: c.title })
          return null
        }
        return {
          series: f.series,
          slice: 0,
          kind: embed ? 'video' : 'image',
          image: f.item.poster,
          video: embed ? f.item.media : undefined,
          mime: embed ? f.item.mime : undefined,
          area,
          annotations: [],
          caption,
        }
      }
      const hash = frameHash(f.item, f.slice)
      if (!hash) return null
      const mime = isStack(f.item) ? f.item.slices[f.slice]?.mime : f.item.mime
      return {
        series: f.series,
        slice: f.slice,
        kind: 'image',
        image: hash,
        mime,
        area,
        annotations: marks && options.marks !== 'none' ? frameAnnotations(f.item, f.slice) : [],
        caption,
      }
    }

    // Folien-Gruppen: je Folie ein oder mehrere Frames
    const perSlide = options.series === 'grid' ? 4 : 1
    const groupsOfFrames: Frame[][] = []
    for (let i = 0; i < frames.length; i += perSlide) groupsOfFrames.push(frames.slice(i, i + perSlide))

    const titleIsQuestion = titleRoleOf(c, ctx.settings) === 'question'
    const heading = place('title') === 'slide' ? c.title || number : number
    const titleInNotes = place('title') === 'notes' && c.title ? [{ text: c.title, role: 'body' as const }] : []

    const makeSlide = (args: {
      heading: string
      subheading?: string
      frames: Frame[]
      marks: boolean
      slideParas: Para[]
      notesParas: Para[]
      /** Titel in die Notizen (nur einmal je Fall). */
      titleNote?: boolean
    }) => {
      const compact = options.layout === 'image'
      const top = compact ? BODY_TOP_IMAGE : BODY_TOP
      const bottom = source ? FOOTER_BOX.y - 0.1 : BODY_BOTTOM
      const full: Box = { x: MARGIN, y: top, w: SLIDE_W - 2 * MARGIN, h: bottom - top }
      // Legende braucht die Bilder; erst ohne Textspalte planen, dann ggf. verkleinern.
      const draft = args.frames.map((f) => picture(f, full, args.marks)).filter((p): p is PictureSpec => !!p)
      // Beim Aufbau „Nur Bild“ geht aller Text, der auf die Folie sollte, in die Notizen.
      let slidePara = compact ? [] : [...args.slideParas, ...legendParas(draft, 'slide')]
      const notesPara = compact
        ? [...args.slideParas, ...args.notesParas, ...legendParas(draft, 'slide'), ...legendParas(draft, 'notes')]
        : [...args.notesParas, ...legendParas(draft, 'notes')]
      const hasPictures = draft.length > 0
      let textBox: Box | undefined
      let imageArea = full
      if (slidePara.length) {
        if (hasPictures) {
          const iw = (full.w - GAP) * IMAGE_SHARE
          imageArea = { ...full, w: iw }
          textBox = { x: full.x + iw + GAP, y: full.y, w: full.w - iw - GAP, h: full.h }
        } else {
          textBox = full
        }
      }
      const boxes = gridBoxes(imageArea, draft.length)
      const pictures = draft.map((p, i) => ({ ...p, area: boxes[i] }))
      let fitted: FittedText | undefined
      let overflow: Para[] = []
      if (textBox) {
        fitted = fitText(slidePara, textBox, tr('pptxExport.slide.more'))
        overflow = fitted.overflow
        slidePara = fitted.paras
        if (overflow.length) warnings.push({ kind: 'text-to-notes', caseId: c.id, title: c.title })
      }
      const notes = [
        parasToNotes([...(args.titleNote ? titleInNotes : []), ...notesPara]),
        overflow.length ? `${tr('pptxExport.slide.continued')}\n${parasToNotes(overflow)}` : '',
        source ?? '',
      ]
        .filter(Boolean)
        .join('\n\n')
      slides.push({
        kind: 'case',
        caseId: c.id,
        heading: args.heading,
        subheading: args.subheading,
        compact: compact || undefined,
        pictures,
        text: textBox && fitted ? { box: textBox, ...fitted, overflow: [] } : undefined,
        notes,
        source,
      })
    }

    const subOf = (fs: Frame[]) =>
      fs.length === 1 && (c.items.length > 1 || isStack(fs[0].item)) ? captionOf(fs[0], c.items.length, tr) : undefined

    if (options.layout === 'quiz') {
      const first = groupsOfFrames[0] ?? []
      // Frage: Bild ohne Markierungen, nur Felder mit Rolle „Frage“
      makeSlide({
        heading: titleIsQuestion && place('title') === 'slide' ? c.title || number : number,
        subheading: tr('pptxExport.slide.question'),
        frames: first,
        marks: false,
        slideParas: fieldParas('question', 'slide'),
        notesParas: fieldParas('question', 'notes'),
      })
      // Lösung: alles übrige, mit Markierungen
      groupsOfFrames.forEach((fs, i) => {
        const firstOfSolution = i === 0
        makeSlide({
          heading,
          subheading: firstOfSolution ? tr('pptxExport.slide.solution') : subOf(fs),
          frames: fs,
          marks: true,
          slideParas: firstOfSolution ? [...fieldParas('rest', 'slide'), ...categoryParas('slide'), ...privateParas('slide')] : [],
          notesParas: firstOfSolution ? [...fieldParas('rest', 'notes'), ...categoryParas('notes'), ...privateParas('notes')] : [],
          titleNote: firstOfSolution,
        })
      })
      if (groupsOfFrames.length === 0) {
        // Textfall: Lösung als zweite Folie ohne Bild
        makeSlide({
          heading,
          subheading: tr('pptxExport.slide.solution'),
          frames: [],
          marks: true,
          slideParas: [...fieldParas('rest', 'slide'), ...categoryParas('slide'), ...privateParas('slide')],
          notesParas: [...fieldParas('rest', 'notes'), ...categoryParas('notes'), ...privateParas('notes')],
          titleNote: true,
        })
      }
      return
    }

    const all = groupsOfFrames.length ? groupsOfFrames : [[]]
    all.forEach((fs, i) => {
      const firstSlide = i === 0
      makeSlide({
        heading,
        subheading: subOf(fs),
        frames: fs,
        marks: true,
        slideParas: firstSlide ? [...fieldParas('all', 'slide'), ...categoryParas('slide'), ...privateParas('slide')] : [],
        notesParas: firstSlide ? [...fieldParas('all', 'notes'), ...categoryParas('notes'), ...privateParas('notes')] : [],
        titleNote: firstSlide,
      })
    })
  })

  return { slides, warnings: dedupeWarnings(warnings) }
}

function captionOf(
  f: Frame,
  seriesCount: number,
  tr: (key: MessageKey, params?: MessageParams) => string,
): string | undefined {
  const parts: string[] = []
  if (f.item.label?.trim()) parts.push(f.item.label.trim())
  else if (seriesCount > 1) parts.push(tr('pptxExport.slide.series', { n: f.series + 1 }))
  if (isStack(f.item)) parts.push(tr('pptxExport.slide.slice', { n: f.slice + 1, total: sliceCount(f.item) }))
  return parts.length ? parts.join(' · ') : undefined
}


function dedupeWarnings(list: PlanWarning[]): PlanWarning[] {
  const seen = new Set<string>()
  return list.filter((w) => {
    const key = `${w.kind}|${w.caseId}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}


/** Hinweis ab dieser geschätzten Dateigröße; ab SIZE_MAX_BYTES wird abgelehnt (alles liegt im Arbeitsspeicher). */
export const SIZE_HINT_BYTES = 300 * 1024 * 1024
export const SIZE_MAX_BYTES = 1.5 * 1024 * 1024 * 1024

/** Alle Dateien, die die Präsentation enthält (je einmal). */
export function planMedia(plan: ExportPlan): string[] {
  const out = new Set<string>()
  for (const s of plan.slides) {
    for (const p of s.pictures) {
      if (p.image) out.add(p.image)
      if (p.video) out.add(p.video)
    }
  }
  return [...out]
}
