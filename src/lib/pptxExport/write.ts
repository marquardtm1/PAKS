/**
 * PowerPoint-Export (#45), letzter Schritt der Kette: Folienplan → .pptx.
 * Die Bibliothek (PptxGenJS, MIT) wird erst hier nachgeladen. Alles bleibt im
 * Browser; nichts geht an einen Server.
 *
 * Bilder kommen aus dem Bild-Speicher (`getMedia`). Neu gezeichnet (burn.ts)
 * wird ein Bild nur, wenn Markierungen eingebrannt werden, es verkleinert
 * werden soll oder PowerPoint das Format nicht sicher kann (z. B. WebP).
 */
import type PptxGenJS from 'pptxgenjs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { Theme } from '@/lib/types'
import { readableOn } from '@/lib/contrast'
import { colorHex } from '@/lib/annotations'
import {
  FOOTER_BOX,
  HEADING_BOX,
  HEADING_BOX_SMALL,
  SLIDE_H,
  SLIDE_W,
  fitBox,
  type Box,
  type ExportPlan,
  type MarksMode,
  type Para,
  type PictureSpec,
  type SlideSpec,
} from './plan'
import { annotationShapes, imagePxPerScreenPx, type ShapeSpec } from './shapes'
import type { RenderOptions } from './burn'

export const FONT_FACE = 'Calibri'

/** Farben der Folie je Design. */
export const PALETTE: Record<Theme, { bg: string; text: string; muted: string }> = {
  dark: { bg: '#000000', text: '#F0F3F6', muted: '#A8B1BB' },
  light: { bg: '#FFFFFF', text: '#1F2328', muted: '#59636E' },
}

/** Bildformate, die PowerPoint überall zeigt. */
const SAFE_IMAGE = new Set(['image/png', 'image/jpeg', 'image/gif'])

export interface WriteOptions {
  theme: Theme
  marks: MarksMode
  /** Bilder auf höchstens so viele Pixel an der langen Kante verkleinern (fehlt = Original). */
  maxLong?: number
  /** Dokument-Titel (Eigenschaften der Datei). */
  title: string
  getMedia: (hash: string) => Promise<Blob | null>
  signal?: AbortSignal
  /** Fortschritt: erledigte Bilder von allen; `packing` = Datei wird erstellt. */
  onProgress?: (p: { done: number; total: number; packing: boolean }) => void
  /** Pixelgröße eines Bildes (Vorgabe: createImageBitmap). */
  measure?: (blob: Blob) => Promise<{ w: number; h: number }>
  /** Bild neu zeichnen (Vorgabe: burn.renderImage). */
  render?: (blob: Blob, options: RenderOptions) => Promise<{ blob: Blob; w: number; h: number }>
}

export interface WriteResult {
  bytes: Uint8Array
  /** Verwiesene Dateien, die im Bild-Speicher fehlten (Bild bleibt leer). */
  missing: string[]
}

const hex6 = (c: string) => c.replace('#', '').toUpperCase()

export function abortError(): Error {
  return new DOMException('Abgebrochen', 'AbortError')
}

/** Blob → data-URL (base64), in Stücken, damit große Videos nicht am Stack scheitern. */
export async function toDataUrl(blob: Blob, mime = blob.type || 'application/octet-stream'): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

async function defaultMeasure(blob: Blob): Promise<{ w: number; h: number }> {
  const bmp = await createImageBitmap(blob)
  const size = { w: bmp.width, h: bmp.height }
  bmp.close()
  return size
}

async function defaultRender(blob: Blob, options: RenderOptions) {
  const { renderImage } = await import('./burn')
  return renderImage(blob, options)
}

/** Zahl der Bilder eines Plans (für den Fortschritt). */
export function countPictures(plan: ExportPlan): number {
  return plan.slides.reduce((n, s) => n + s.pictures.length, 0)
}

interface Prepared {
  data: string
  w: number
  h: number
}

export async function writePptx(plan: ExportPlan, options: WriteOptions): Promise<WriteResult> {
  const { default: Pptx } = await import('pptxgenjs')
  const pptx: PptxGenJS = new Pptx()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.title = options.title
  pptx.author = 'PAKS'
  pptx.company = ''
  pptx.theme = { headFontFace: FONT_FACE, bodyFontFace: FONT_FACE }

  const palette = PALETTE[options.theme]
  const measure = options.measure ?? defaultMeasure
  const render = options.render ?? defaultRender
  const missing = new Set<string>()
  const blobs = new Map<string, Blob | null>()
  const plain = new Map<string, Prepared>()
  const total = countPictures(plan)
  let done = 0

  const check = () => {
    if (options.signal?.aborted) throw abortError()
  }
  const blobOf = async (hash: string): Promise<Blob | null> => {
    if (!blobs.has(hash)) {
      const b = await options.getMedia(hash)
      if (!b) missing.add(hash)
      blobs.set(hash, b)
    }
    return blobs.get(hash) ?? null
  }

  /** Bild für die Folie: Original, verkleinert oder mit eingebrannten Markierungen. */
  const prepareImage = async (pic: PictureSpec, hash: string, mime: string | undefined, area: Box): Promise<Prepared | null> => {
    const blob = await blobOf(hash)
    if (!blob) return null
    const type = mime || blob.type
    const burn = options.marks === 'burned' && pic.annotations.length > 0
    const cached = !burn ? plain.get(hash) : undefined
    if (cached) return cached
    const natural = await measure(blob)
    const tooBig = !!options.maxLong && Math.max(natural.w, natural.h) > options.maxLong
    let prepared: Prepared
    if (burn || tooBig || !SAFE_IMAGE.has(type)) {
      const box = fitBox(area, natural.w, natural.h)
      const keepJpeg = type === 'image/jpeg' && !burn
      const out = await render(blob, {
        annotations: burn ? pic.annotations : [],
        pxPerScreenPx: imagePxPerScreenPx(box, natural.w, natural.h),
        maxLong: options.maxLong,
        mime: keepJpeg ? 'image/jpeg' : 'image/png',
      })
      prepared = { data: await toDataUrl(out.blob), w: out.w, h: out.h }
    } else {
      prepared = { data: await toDataUrl(blob, type), w: natural.w, h: natural.h }
    }
    if (!burn) plain.set(hash, prepared)
    return prepared
  }

  for (const spec of plan.slides) {
    check()
    const slide = pptx.addSlide()
    slide.background = { color: hex6(palette.bg) }
    if (spec.kind === 'title') {
      addTitleSlide(slide, spec, palette)
      continue
    }
    addHeading(slide, spec, palette)
    const multi = spec.pictures.length > 1
    for (const pic of spec.pictures) {
      check()
      // Bei mehreren Bildern mit Unterzeile Platz für sie lassen.
      const area = multi && pic.caption ? { ...pic.area, h: pic.area.h - 0.3 } : pic.area
      if (pic.kind === 'video' && pic.video) {
        const blob = await blobOf(pic.video)
        if (blob) {
          const poster = pic.image ? await prepareImage({ ...pic, annotations: [] }, pic.image, undefined, area) : null
          const box = fitBox(area, poster?.w ?? 16, poster?.h ?? 9)
          slide.addMedia({
            type: 'video',
            data: await toDataUrl(blob, pic.mime),
            extn: pic.mime === 'video/quicktime' ? 'mov' : 'mp4',
            ...(poster ? { cover: poster.data } : {}),
            ...box,
          })
          if (multi && pic.caption) addCaption(slide, pic.caption, box, palette)
        }
      } else if (pic.image) {
        const img = await prepareImage(pic, pic.image, pic.mime, area)
        if (img) {
          const box = fitBox(area, img.w, img.h)
          slide.addImage({ data: img.data, ...box })
          if (options.marks === 'shapes' && pic.annotations.length) {
            for (const s of annotationShapes(pic.annotations, box, img.w, img.h)) addShape(pptx, slide, s)
          }
          if (multi && pic.caption) addCaption(slide, pic.caption, box, palette)
        }
      }
      done++
      options.onProgress?.({ done, total, packing: false })
    }
    if (spec.text) addTextBlock(slide, spec.text, palette)
    if (spec.source) {
      slide.addText(spec.source, {
        ...FOOTER_BOX,
        fontFace: FONT_FACE,
        fontSize: 10,
        color: hex6(palette.muted),
        margin: 0,
        valign: 'bottom',
      })
    }
    if (spec.notes) slide.addNotes(spec.notes)
  }

  check()
  options.onProgress?.({ done, total, packing: true })
  const out = (await pptx.write({ outputType: 'uint8array', compression: false })) as Uint8Array
  check()
  return { bytes: withoutEffects(out), missing: [...missing] }
}

/** Folien, Layouts und Master: dort bekommen alle Formen ausdrücklich keine Effekte. */
const EFFECT_PARTS = /^ppt\/(slides|slideLayouts|slideMasters)\/[^/]+\.xml$/

/**
 * Gibt jeder Form (p:sp, p:pic, p:cxnSp …) ausdrücklich eine leere
 * Effektliste. Ohne sie könnte ein Design über den Formstil (p:style,
 * effectRef) einen Schatten nachreichen; das Office-Design hat einen
 * Schatten als Effektstil 3 (Nutzertest 2026-12-19: Formen wirkten in
 * PowerPoint schattiert). Vorhandene Effektlisten bleiben unverändert,
 * die Schriftkontur des Texts (a:ln im Lauf) ist davon nicht berührt.
 */
export function withoutEffects(bytes: Uint8Array): Uint8Array {
  const files = unzipSync(bytes)
  for (const name of Object.keys(files)) {
    if (!EFFECT_PARTS.test(name)) continue
    files[name] = strToU8(addEmptyEffects(strFromU8(files[name])))
  }
  // Ungepackt wie zuvor (Bilder und Videos sind schon gepackt).
  return zipSync(files, { level: 0 })
}

/** Setzt `<a:effectLst/>` in jedes `p:spPr` ohne Effekte, an die vom Schema verlangte Stelle. */
export function addEmptyEffects(xml: string): string {
  return xml
    .replace(/<p:spPr\s*\/>/g, '<p:spPr><a:effectLst/></p:spPr>')
    .replace(/<p:spPr(\s[^>]*)?>([\s\S]*?)<\/p:spPr>/g, (whole, attrs: string | undefined, inner: string) => {
      if (/<a:effect(Lst|Dag)\b/.test(inner)) return whole
      // Reihenfolge in spPr: … ln, effectLst, scene3d, sp3d, extLst
      const at = inner.search(/<a:(scene3d|sp3d|extLst)\b/)
      const body = at < 0 ? inner + '<a:effectLst/>' : inner.slice(0, at) + '<a:effectLst/>' + inner.slice(at)
      return `<p:spPr${attrs ?? ''}>${body}</p:spPr>`
    })
}

function addTitleSlide(slide: PptxGenJS.Slide, spec: SlideSpec, palette: (typeof PALETTE)[Theme]) {
  slide.addText(spec.heading, {
    x: 0.8,
    y: SLIDE_H / 2 - 1.2,
    w: SLIDE_W - 1.6,
    h: 1.4,
    fontFace: FONT_FACE,
    fontSize: 40,
    bold: true,
    color: hex6(palette.text),
    align: 'center',
    valign: 'bottom',
  })
  if (spec.subheading) {
    slide.addText(spec.subheading, {
      x: 0.8,
      y: SLIDE_H / 2 + 0.3,
      w: SLIDE_W - 1.6,
      h: 0.6,
      fontFace: FONT_FACE,
      fontSize: 20,
      color: hex6(palette.muted),
      align: 'center',
      valign: 'top',
    })
  }
}

function addHeading(slide: PptxGenJS.Slide, spec: SlideSpec, palette: (typeof PALETTE)[Theme]) {
  const box = spec.compact ? HEADING_BOX_SMALL : HEADING_BOX
  const size = spec.compact ? 18 : 28
  const runs: PptxGenJS.TextProps[] = [{ text: spec.heading, options: { bold: true, fontSize: size } }]
  if (spec.subheading) {
    runs.push({ text: `   ${spec.subheading}`, options: { fontSize: Math.round(size * 0.6), color: hex6(palette.muted) } })
  }
  slide.addText(runs, {
    ...box,
    fontFace: FONT_FACE,
    color: hex6(palette.text),
    valign: 'middle',
    margin: 0,
    fit: 'shrink',
  })
}

function addCaption(slide: PptxGenJS.Slide, text: string, box: Box, palette: (typeof PALETTE)[Theme]) {
  slide.addText(text, {
    x: box.x,
    y: box.y + box.h + 0.03,
    w: box.w,
    h: 0.25,
    fontFace: FONT_FACE,
    fontSize: 11,
    color: hex6(palette.muted),
    align: 'center',
    margin: 0,
  })
}

const SHAPE_SYMBOL: Record<NonNullable<Para['shape']>, string> = { arrow: '→', circle: '○', rect: '□', text: 'T' }

/** Absätze als Textläufe; Farben auf dem Folien-Hintergrund lesbar gemacht. */
export function paraRuns(paras: Para[], fontPt: number, palette: (typeof PALETTE)[Theme]): PptxGenJS.TextProps[] {
  const runs: PptxGenJS.TextProps[] = []
  const readable = (c: string) => hex6(readableOn(c, palette.bg))
  const labelPt = Math.max(12, Math.round(fontPt * 0.7))
  paras.forEach((p, i) => {
    const last = i === paras.length - 1
    const para = { breakLine: !last, paraSpaceBefore: p.spaceBefore && i > 0 ? Math.round(fontPt * 0.5) : 0 }
    if (p.role === 'legend' && p.annotationColor) {
      const c = readable(colorHex(p.annotationColor))
      const mark = `${p.shape ? SHAPE_SYMBOL[p.shape] : '•'}${p.index ? ` ${p.index}` : ''}  `
      runs.push({ text: mark, options: { color: c, bold: true, fontSize: fontPt, paraSpaceBefore: para.paraSpaceBefore } })
      runs.push({ text: p.text, options: { color: c, fontSize: fontPt, breakLine: para.breakLine } })
      return
    }
    const options: PptxGenJS.TextPropsOptions = { ...para, fontSize: fontPt }
    if (p.role === 'label') Object.assign(options, { fontSize: labelPt, bold: true, color: hex6(palette.muted) })
    else if (p.role === 'tag') Object.assign(options, { color: p.color ? readable(p.color) : hex6(palette.muted) })
    else if (p.role === 'more') Object.assign(options, { italic: true, fontSize: labelPt, color: hex6(palette.muted) })
    else if (p.role === 'private') Object.assign(options, { italic: true })
    runs.push({ text: p.text, options })
  })
  return runs
}

function addTextBlock(
  slide: PptxGenJS.Slide,
  text: NonNullable<SlideSpec['text']>,
  palette: (typeof PALETTE)[Theme],
) {
  slide.addText(paraRuns(text.paras, text.fontPt, palette), {
    ...text.box,
    fontFace: FONT_FACE,
    color: hex6(palette.text),
    valign: 'top',
    margin: 0,
    lineSpacingMultiple: 1.05,
  })
}

function addShape(pptx: PptxGenJS, slide: PptxGenJS.Slide, s: ShapeSpec) {
  if (s.kind === 'line' || s.kind === 'rect' || s.kind === 'ellipse') {
    const line: PptxGenJS.ShapeLineProps = { color: hex6(s.color), width: s.widthPt }
    if (s.kind === 'line') {
      slide.addShape(pptx.ShapeType.line, {
        x: s.x,
        y: s.y,
        w: s.w,
        h: s.h,
        flipH: s.flipH,
        flipV: s.flipV,
        line: { ...line, endArrowType: 'triangle' },
      })
    } else {
      slide.addShape(s.kind === 'rect' ? pptx.ShapeType.rect : pptx.ShapeType.ellipse, {
        x: s.x,
        y: s.y,
        w: s.w,
        h: s.h,
        fill: { color: 'FFFFFF', transparency: 100 },
        line,
      })
    }
  } else if (s.kind === 'text') {
    slide.addText(s.text, {
      x: s.x,
      y: s.y,
      w: s.w,
      h: s.h,
      fontFace: FONT_FACE,
      fontSize: s.fontPt,
      bold: true,
      color: hex6(s.color),
      outline: { color: hex6(s.outlineColor), size: s.outlinePt },
      margin: 0,
      valign: 'top',
      wrap: false,
    })
  } else if (s.kind === 'badge') {
    slide.addText(String(s.n), {
      shape: pptx.ShapeType.ellipse,
      x: s.x,
      y: s.y,
      w: s.d,
      h: s.d,
      fill: { color: hex6(s.fill) },
      line: { color: hex6(s.edge), width: Math.max(0.25, s.d * 72 * 0.08) },
      fontFace: FONT_FACE,
      fontSize: s.fontPt,
      bold: true,
      color: hex6(s.ink),
      align: 'center',
      valign: 'middle',
      margin: 0,
    })
  }
}
