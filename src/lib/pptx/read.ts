/**
 * PowerPoint-Präsentation (.pptx) lesen (#44): Folien in der Reihenfolge der
 * Präsentation mit Titel, Text, Notizen, Bildern (samt Zuschnitt, Drehung,
 * Lage) und Videos. Rein bis auf den XML-Leser, der hineingereicht wird
 * (Browser: DOMParser; Tests: @xmldom/xmldom). Nur DOM-Grundfunktionen
 * (childNodes, localName, attributes), damit beide Leser gleich funktionieren.
 *
 * Bewusst nicht gelesen: Folienmaster und Layouts (Logos, Hintergründe),
 * Diagramme, SmartArt, Formeln, in PowerPoint gezeichnete Formen.
 */
import { listEntries, readEntries, sniffFile } from './zip'

export type XmlParse = (text: string) => Document

/** Lage auf der Folie in EMU (English Metric Units). */
export interface PptxBox {
  x: number
  y: number
  w: number
  h: number
}

/** Zuschnitt aus PowerPoint als Anteile (0..1) je Seite. */
export interface PptxCrop {
  l: number
  t: number
  r: number
  b: number
}

export interface PptxImage {
  /** Pfad im ZIP, z. B. ppt/media/image3.png — zugleich Erkennung gleicher Bilder. */
  path: string
  mime: string
  crop?: PptxCrop
  /** Drehung in Vierteldrehungen im Uhrzeigersinn. */
  quarterTurns: 0 | 1 | 2 | 3
  /** Gedreht um einen anderen Winkel als 90°-Schritte (wird nicht übernommen). */
  freeRotation: boolean
  flipH: boolean
  flipV: boolean
  box: PptxBox
  /** Stapelreihenfolge auf der Folie (0 = ganz unten); für die Bildtafel. */
  z?: number
}

export interface PptxVideo {
  path: string
  mime: string
  /** Entpackte Größe in Bytes. */
  size: number
  /** Vorschaubild aus PowerPoint. */
  poster?: PptxImage
  box: PptxBox
}

export interface PptxSlide {
  /** Nummer in der Präsentation (1, 2, …). */
  number: number
  hidden: boolean
  /** Text des Titel-Platzhalters ('' = keiner). */
  title: string
  /** Übrige Texte in Leserichtung, je Textfeld bzw. Tabelle ein Eintrag. */
  texts: string[]
  notes: string
  images: PptxImage[]
  videos: PptxVideo[]
  /** Bilder in Formaten, die der Browser nicht zeigt (EMF, WMF, TIFF …). */
  skippedImages: number
  /** Nur verknüpfte (nicht eingebettete) Bilder oder Videos. */
  linkedMedia: number
  audio: number
  /** Eingebettete Videos in nicht abspielbaren Formaten (WMV, AVI …). */
  unsupportedVideos: number
}

export interface PptxDeck {
  slides: PptxSlide[]
  /** Foliengröße (EMU); Vorgabe 16:9, wenn `sldSz` fehlt. */
  slideSize: { w: number; h: number }
  /** Entpackte Größe je ZIP-Eintrag. */
  sizes: Map<string, number>
}

export type PptxReadError =
  /** Alte .ppt-Datei oder kennwortgeschützte .pptx. */
  | 'legacy'
  /** Keine Präsentation (anderes ZIP, anderes Format). */
  | 'notPresentation'
  /** Vorlage (.potx). */
  | 'template'
  /** Beschädigt oder nicht lesbar. */
  | 'damaged'

export type PptxReadResult = { ok: true; deck: PptxDeck } | { ok: false; error: PptxReadError }

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jpe: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
}
const VIDEO_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
}

const extOf = (path: string) => path.slice(path.lastIndexOf('.') + 1).toLowerCase()
export const imageMimeOf = (path: string): string | undefined => IMAGE_MIME[extOf(path)]
export const videoMimeOf = (path: string): string | undefined => VIDEO_MIME[extOf(path)]

// ── XML-Hilfen (nur DOM-Grundfunktionen) ────────────────────────────────────

function kids(el: Element | undefined, name?: string): Element[] {
  if (!el) return []
  const out: Element[] = []
  const nodes = el.childNodes
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i] as Element
    if (n.nodeType === 1 && (!name || n.localName === name)) out.push(n)
  }
  return out
}
const kid = (el: Element | undefined, name: string): Element | undefined => kids(el, name)[0]
/** Pfad aus lokalen Namen, z. B. at(pic, 'blipFill', 'blip'). */
function at(el: Element | undefined, ...names: string[]): Element | undefined {
  let cur = el
  for (const n of names) cur = kid(cur, n)
  return cur
}
function descendants(el: Element | undefined, name: string, out: Element[] = []): Element[] {
  for (const k of kids(el)) {
    if (k.localName === name) out.push(k)
    descendants(k, name, out)
  }
  return out
}
/** Attribut nach lokalem Namen (Präfix egal, z. B. r:embed). */
function attr(el: Element | undefined, local: string): string | null {
  if (!el) return null
  const list = el.attributes
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    if ((a.localName ?? a.name) === local) return a.value
  }
  return null
}
/** Attribut mit Präfix (z. B. r:id neben id) nach lokalem Namen. */
function prefixedAttr(el: Element | undefined, local: string): string | null {
  if (!el) return null
  const list = el.attributes
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    if (a.name.includes(':') && (a.localName ?? a.name) === local) return a.value
  }
  return null
}
const num = (v: string | null, fallback = 0) => {
  const n = v === null ? NaN : Number(v)
  return Number.isFinite(n) ? n : fallback
}

// ── Beziehungen und Pfade ───────────────────────────────────────────────────

interface Rel {
  type: string
  target: string
  external: boolean
}

const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)
const relsPathOf = (part: string) => `${dirOf(part)}_rels/${part.slice(part.lastIndexOf('/') + 1)}.rels`

/** Ziel einer Beziehung relativ zum Teil auflösen („../media/x.png“). */
export function resolvePart(baseDir: string, target: string): string {
  let t = target
  try {
    t = decodeURIComponent(target)
  } catch {
    /* Ziel unverändert */
  }
  if (t.startsWith('/')) return t.slice(1)
  const parts = (baseDir + t).split('/')
  const out: string[] = []
  for (const p of parts) {
    if (p === '..') out.pop()
    else if (p !== '.' && p !== '') out.push(p)
  }
  return out.join('/')
}

// ── Lage und Reihenfolge ────────────────────────────────────────────────────

type Transform = (b: PptxBox) => PptxBox
const identity: Transform = (b) => b

function boxOf(xfrm: Element | undefined, tf: Transform): PptxBox | undefined {
  if (!xfrm) return undefined
  const off = kid(xfrm, 'off')
  const ext = kid(xfrm, 'ext')
  if (!off || !ext) return undefined
  return tf({ x: num(attr(off, 'x')), y: num(attr(off, 'y')), w: num(attr(ext, 'cx')), h: num(attr(ext, 'cy')) })
}

/** Gruppe: Kind-Koordinaten (chOff/chExt) auf die Lage der Gruppe abbilden. */
function groupTransform(xfrm: Element | undefined, outer: Transform): Transform {
  if (!xfrm) return outer
  const off = kid(xfrm, 'off')
  const ext = kid(xfrm, 'ext')
  const chOff = kid(xfrm, 'chOff')
  const chExt = kid(xfrm, 'chExt')
  if (!off || !ext || !chOff || !chExt) return outer
  const sx = num(attr(chExt, 'cx')) ? num(attr(ext, 'cx')) / num(attr(chExt, 'cx')) : 1
  const sy = num(attr(chExt, 'cy')) ? num(attr(ext, 'cy')) / num(attr(chExt, 'cy')) : 1
  const ox = num(attr(off, 'x'))
  const oy = num(attr(off, 'y'))
  const cx = num(attr(chOff, 'x'))
  const cy = num(attr(chOff, 'y'))
  return (b) => outer({ x: ox + (b.x - cx) * sx, y: oy + (b.y - cy) * sy, w: b.w * sx, h: b.h * sy })
}

/**
 * Leserichtung: von oben nach unten, innerhalb einer Zeile von links nach
 * rechts. Elemente gehören zur selben Zeile, wenn ihr oberer Rand über der
 * Mitte des ersten Elements der Zeile liegt. Stabil für gleiche Lage.
 */
export function readingOrder<T extends { box: PptxBox }>(items: readonly T[]): T[] {
  const byY = items.map((it, i) => ({ it, i })).sort((a, b) => a.it.box.y - b.it.box.y || a.i - b.i)
  const rows: { it: T; i: number }[][] = []
  for (const e of byY) {
    const row = rows[rows.length - 1]
    const head = row?.[0]?.it.box
    if (row && head && e.it.box.y < head.y + head.h / 2) row.push(e)
    else rows.push([e])
  }
  return rows.flatMap((r) => r.sort((a, b) => a.it.box.x - b.it.box.x || a.i - b.i).map((e) => e.it))
}

// ── Text ────────────────────────────────────────────────────────────────────

const SKIP_PLACEHOLDERS = new Set(['sldNum', 'dt', 'ftr', 'hdr', 'sldImg'])
const TITLE_PLACEHOLDERS = new Set(['title', 'ctrTitle'])
/** Weiche Zeilenumbrüche (Umschalt+Enter) stehen als vertikaler Tab im Text. */
const clean = (s: string) => s.split('\u000b').join('\n')

function runText(r: Element): string {
  return clean(kid(r, 't')?.textContent ?? '')
}

function paragraphText(p: Element): string {
  let out = ''
  for (const k of kids(p)) {
    if (k.localName === 'r') out += runText(k)
    else if (k.localName === 'br') out += '\n'
    else if (k.localName === 'fld' && attr(k, 'type') !== 'slidenum') out += runText(k)
  }
  return out
}

/** Text eines Textkörpers; Aufzählungen mit „• “, Ebenen eingerückt. */
export function bodyText(txBody: Element | undefined, defaultBullets: boolean): string {
  const lines: string[] = []
  for (const p of kids(txBody, 'p')) {
    const text = paragraphText(p)
    if (!text.trim()) {
      lines.push('')
      continue
    }
    const pPr = kid(p, 'pPr')
    const lvl = Math.max(0, Math.min(8, num(attr(pPr, 'lvl'))))
    const explicit = kid(pPr, 'buChar') || kid(pPr, 'buAutoNum')
    const none = kid(pPr, 'buNone')
    const bullet = !none && (explicit || defaultBullets)
    lines.push(`${'  '.repeat(lvl)}${bullet ? '• ' : ''}${text}`)
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

function tableText(tbl: Element): string {
  return kids(tbl, 'tr')
    .map((tr) =>
      kids(tr, 'tc')
        .map((tc) => bodyText(kid(tc, 'txBody'), false).replace(/\s*\n\s*/g, ' '))
        .join(' | '),
    )
    .filter((row) => row.replace(/[|\s]/g, ''))
    .join('\n')
}

// ── Folie auswerten ─────────────────────────────────────────────────────────

interface Collected {
  titles: string[]
  texts: { text: string; box: PptxBox }[]
  images: PptxImage[]
  videos: PptxVideo[]
  skippedImages: number
  linkedMedia: number
  audio: number
  unsupportedVideos: number
}

interface SlideContext {
  rels: Map<string, Rel>
  sizes: Map<string, number>
}

const NO_BOX: PptxBox = { x: 0, y: 0, w: 0, h: 0 }

function placeholderType(nvPr: Element | undefined): string | null {
  const ph = kid(nvPr, 'ph')
  if (!ph) return null
  return attr(ph, 'type') ?? 'body'
}

function readImage(pic: Element, tf: Transform, ctx: SlideContext, acc: Collected): PptxImage | null {
  const blip = at(pic, 'blipFill', 'blip')
  const embed = attr(blip, 'embed')
  const rel = embed ? ctx.rels.get(embed) : undefined
  if (!rel) {
    if (attr(blip, 'link')) acc.linkedMedia++
    return null
  }
  if (rel.external) {
    acc.linkedMedia++
    return null
  }
  const mime = imageMimeOf(rel.target)
  if (!mime) {
    acc.skippedImages++
    return null
  }
  const src = at(pic, 'blipFill', 'srcRect')
  const frac = (k: string) => Math.max(0, Math.min(0.99, num(attr(src, k)) / 100000))
  const crop = src ? { l: frac('l'), t: frac('t'), r: frac('r'), b: frac('b') } : undefined
  const xfrm = at(pic, 'spPr', 'xfrm')
  const deg = (((num(attr(xfrm, 'rot')) / 60000) % 360) + 360) % 360
  const q = Math.round(deg / 90)
  return {
    path: rel.target,
    mime,
    crop: crop && (crop.l || crop.t || crop.r || crop.b) ? crop : undefined,
    quarterTurns: (q % 4) as 0 | 1 | 2 | 3,
    freeRotation: Math.abs(deg - q * 90) > 0.5,
    flipH: attr(xfrm, 'flipH') === '1',
    flipV: attr(xfrm, 'flipV') === '1',
    box: boxOf(xfrm, tf) ?? NO_BOX,
  }
}

function readPicture(pic: Element, tf: Transform, ctx: SlideContext, acc: Collected) {
  const nvPr = at(pic, 'nvPicPr', 'nvPr')
  if (kid(nvPr, 'audioFile') || kid(nvPr, 'wavAudioFile')) {
    acc.audio++
    return
  }
  const videoFile = kid(nvPr, 'videoFile') ?? kid(nvPr, 'quickTimeFile')
  const media = descendants(nvPr, 'media')[0]
  if (videoFile || media) {
    const mediaRel = media ? ctx.rels.get(attr(media, 'embed') ?? '') : undefined
    const fileRel = ctx.rels.get(attr(videoFile, 'link') ?? attr(videoFile, 'embed') ?? '')
    const rel = mediaRel && !mediaRel.external ? mediaRel : fileRel
    if (!rel || rel.external) {
      acc.linkedMedia++
      return
    }
    const mime = videoMimeOf(rel.target)
    if (!mime) {
      acc.unsupportedVideos++
      return
    }
    const poster = readImage(pic, tf, ctx, { ...acc, skippedImages: 0, linkedMedia: 0 }) ?? undefined
    acc.videos.push({
      path: rel.target,
      mime,
      size: ctx.sizes.get(rel.target) ?? 0,
      poster,
      box: poster?.box ?? boxOf(at(pic, 'spPr', 'xfrm'), tf) ?? NO_BOX,
    })
    return
  }
  const img = readImage(pic, tf, ctx, acc)
  if (img) acc.images.push({ ...img, z: acc.images.length })
}

function walkTree(container: Element, tf: Transform, ctx: SlideContext, acc: Collected) {
  for (const el of kids(container)) {
    switch (el.localName) {
      case 'sp': {
        const type = placeholderType(at(el, 'nvSpPr', 'nvPr'))
        if (type && SKIP_PLACEHOLDERS.has(type)) break
        const txBody = kid(el, 'txBody')
        if (type && TITLE_PLACEHOLDERS.has(type)) {
          const t = bodyText(txBody, false).replace(/\s+/g, ' ').trim()
          if (t) acc.titles.push(t)
          break
        }
        // Inhalts-Platzhalter erben ihre Aufzählungszeichen vom Master.
        const text = bodyText(txBody, type === 'body' || type === 'obj')
        if (text) acc.texts.push({ text, box: boxOf(at(el, 'spPr', 'xfrm'), tf) ?? NO_BOX })
        break
      }
      case 'pic':
        readPicture(el, tf, ctx, acc)
        break
      case 'grpSp':
        walkTree(el, groupTransform(at(el, 'grpSpPr', 'xfrm'), tf), ctx, acc)
        break
      case 'graphicFrame': {
        const tbl = at(el, 'graphic', 'graphicData', 'tbl')
        if (tbl) {
          const text = tableText(tbl)
          if (text) acc.texts.push({ text, box: boxOf(kid(el, 'xfrm'), tf) ?? NO_BOX })
        }
        break
      }
      case 'AlternateContent': {
        const choice = kid(el, 'Choice') ?? kid(el, 'Fallback')
        if (choice) walkTree(choice, tf, ctx, acc)
        break
      }
    }
  }
}

function notesText(doc: Document | undefined): string {
  const tree = doc && at(doc.documentElement, 'cSld', 'spTree')
  if (!tree) return ''
  const out: string[] = []
  for (const sp of descendants(tree, 'sp')) {
    if (placeholderType(at(sp, 'nvSpPr', 'nvPr')) !== 'body') continue
    const text = bodyText(kid(sp, 'txBody'), false)
    if (text) out.push(text)
  }
  return out.join('\n\n')
}

// ── Präsentation ────────────────────────────────────────────────────────────

const decoder = new TextDecoder('utf-8')

/** Standard-Leser im Browser. */
export const browserXml: XmlParse = (text) => new DOMParser().parseFromString(text, 'application/xml')

/** Präsentation lesen; Bilder und Videos bleiben im ZIP (siehe readMedia). */
export async function readPresentation(bytes: Uint8Array, parse: XmlParse = browserXml): Promise<PptxReadResult> {
  const kind = sniffFile(bytes.subarray(0, 8))
  if (kind === 'legacy') return { ok: false, error: 'legacy' }
  if (kind !== 'zip') return { ok: false, error: 'notPresentation' }
  try {
    const sizes = await listEntries(bytes)
    const xml = await readEntries(bytes, (n) => n.endsWith('.xml') || n.endsWith('.rels'))
    const docs = new Map<string, Document>()
    const doc = (path: string): Document | undefined => {
      if (docs.has(path)) return docs.get(path)
      const data = xml[path]
      const d = data ? parse(decoder.decode(data)) : undefined
      if (d) docs.set(path, d)
      return d
    }
    const relsOf = (part: string): Map<string, Rel> => {
      const map = new Map<string, Rel>()
      const d = doc(relsPathOf(part))
      for (const r of kids(d?.documentElement, 'Relationship')) {
        const external = attr(r, 'TargetMode') === 'External'
        const target = attr(r, 'Target') ?? ''
        map.set(attr(r, 'Id') ?? '', {
          type: attr(r, 'Type') ?? '',
          external,
          target: external ? target : resolvePart(dirOf(part), target),
        })
      }
      return map
    }

    // Hauptteil über _rels/.rels (meist ppt/presentation.xml).
    const root = [...relsOf('').values()].find((r) => r.type.endsWith('/officeDocument'))
    const mainPath = root?.target ?? 'ppt/presentation.xml'
    const main = doc(mainPath)
    if (!main || main.documentElement.localName !== 'presentation') return { ok: false, error: 'notPresentation' }
    const types = doc('[Content_Types].xml')
    const override = kids(types?.documentElement, 'Override').find((o) => attr(o, 'PartName') === `/${mainPath}`)
    if ((attr(override, 'ContentType') ?? '').includes('template')) return { ok: false, error: 'template' }

    const mainRels = relsOf(mainPath)
    const slides: PptxSlide[] = []
    for (const sldId of kids(at(main.documentElement, 'sldIdLst'), 'sldId')) {
      const rel = mainRels.get(prefixedAttr(sldId, 'id') ?? '')
      if (!rel || rel.external) continue
      const slideDoc = doc(rel.target)
      const tree = slideDoc && at(slideDoc.documentElement, 'cSld', 'spTree')
      if (!slideDoc || !tree) continue
      const rels = relsOf(rel.target)
      const acc: Collected = {
        titles: [],
        texts: [],
        images: [],
        videos: [],
        skippedImages: 0,
        linkedMedia: 0,
        audio: 0,
        unsupportedVideos: 0,
      }
      walkTree(tree, identity, { rels, sizes }, acc)
      const notesRel = [...rels.values()].find((r) => r.type.endsWith('/notesSlide') && !r.external)
      slides.push({
        number: slides.length + 1,
        hidden: attr(slideDoc.documentElement, 'show') === '0',
        title: acc.titles.join(' '),
        texts: readingOrder(acc.texts).map((t) => t.text),
        notes: notesRel ? notesText(doc(notesRel.target)) : '',
        images: readingOrder(acc.images),
        videos: readingOrder(acc.videos),
        skippedImages: acc.skippedImages,
        linkedMedia: acc.linkedMedia,
        audio: acc.audio,
        unsupportedVideos: acc.unsupportedVideos,
      })
    }
    const sz = at(main.documentElement, 'sldSz')
    const slideSize = { w: num(attr(sz, 'cx'), 12192000) || 12192000, h: num(attr(sz, 'cy'), 6858000) || 6858000 }
    return { ok: true, deck: { slides, sizes, slideSize } }
  } catch {
    return { ok: false, error: 'damaged' }
  }
}

/** Gewählte Mediendateien aus dem ZIP holen (Pfad → Bytes). */
export async function readMedia(bytes: Uint8Array, paths: Iterable<string>): Promise<Map<string, Uint8Array>> {
  const wanted = new Set(paths)
  const data = await readEntries(bytes, (n) => wanted.has(n))
  return new Map(Object.entries(data))
}
