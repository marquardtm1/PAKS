/**
 * Nur für Tests: kleine, synthetische .pptx-Dateien bauen und mit
 * @xmldom/xmldom lesen (Vitest läuft ohne Browser).
 */
import { zipSync, strToU8 } from 'fflate'
import { DOMParser } from '@xmldom/xmldom'
import type { XmlParse } from './read'

export const testXml: XmlParse = (text) =>
  new DOMParser().parseFromString(text, 'application/xml') as unknown as Document

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" ' +
  'xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" ' +
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

export interface TestRel {
  id: string
  type: 'image' | 'video' | 'media' | 'audio' | 'notesSlide' | 'slide' | 'officeDocument' | 'slideLayout' | 'slideMaster' | 'theme'
  target: string
  external?: boolean
}

export interface TestSlide {
  /** Dateiname im ZIP (slideN.xml) — Reihenfolge bestimmt sldIdLst, nicht der Name. */
  file: string
  /** Inhalt von <p:spTree>. */
  tree: string
  hidden?: boolean
  rels?: TestRel[]
  /** Inhalt von <p:spTree> der Notizen. */
  notes?: string
  /** Inhalt von <p:bg> (Hintergrund der Folie). */
  bg?: string
}

/** Master mit Layout und Design (Farbschema) für Hintergrund-Tests. */
export interface TestMaster {
  /** Inhalt von <p:bg> des Masters. */
  bg?: string
  /** Inhalt von <p:bg> des Layouts. */
  layoutBg?: string
  /** Farbschema: Name (dk1, lt1, accent1 …) → RRGGBB. */
  scheme?: Record<string, string>
  /** Attribute der clrMap, z. B. { bg1: 'dk1' }. */
  clrMap?: Record<string, string>
}

export const xfrm = (x: number, y: number, w: number, h: number, extra = '') =>
  `<a:xfrm${extra}><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`

export const title = (text: string) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`

/** Textfeld; `ph` = Platzhalter-Typ (body, sldNum …), sonst freies Textfeld. */
export const textBox = (paras: string[], opts: { ph?: string; at?: [number, number] } = {}) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="3" name="X"/><p:cNvSpPr/><p:nvPr>${opts.ph ? `<p:ph type="${opts.ph}"/>` : ''}</p:nvPr></p:nvSpPr><p:spPr>${opts.at ? xfrm(opts.at[0], opts.at[1], 1000, 1000) : ''}</p:spPr><p:txBody>${paras.map((p) => `<a:p>${p}</a:p>`).join('')}</p:txBody></p:sp>`

export const run = (t: string) => `<a:r><a:t>${t}</a:t></a:r>`

export const pic = (
  rid: string,
  x: number,
  y: number,
  extra: { crop?: string; xfrmAttrs?: string; w?: number; h?: number } = {},
) =>
  `<p:pic><p:nvPicPr><p:cNvPr id="4" name="P"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/>${extra.crop ?? ''}<a:stretch/></p:blipFill><p:spPr>${xfrm(x, y, extra.w ?? 100, extra.h ?? 100, extra.xfrmAttrs ?? '')}</p:spPr></p:pic>`

function relsXml(rels: TestRel[]): string {
  const typeUrl = (t: TestRel['type']) =>
    t === 'media'
      ? 'http://schemas.microsoft.com/office/2007/relationships/media'
      : `${REL}/${t}`
  return `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels
    .map(
      (r) =>
        `<Relationship Id="${r.id}" Type="${typeUrl(r.type)}" Target="${r.target}"${r.external ? ' TargetMode="External"' : ''}/>`,
    )
    .join('')}</Relationships>`
}

/** Baut eine .pptx; `media` = Pfad im ZIP → Bytes. */
export function makePptx(
  slides: TestSlide[],
  media: Record<string, Uint8Array> = {},
  opts: { template?: boolean; slideSize?: { w: number; h: number }; master?: TestMaster } = {},
): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  const mainType = opts.template
    ? 'application/vnd.openxmlformats-officedocument.presentationml.template.main+xml'
    : 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'
  files['[Content_Types].xml'] = strToU8(
    `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/ppt/presentation.xml" ContentType="${mainType}"/></Types>`,
  )
  files['_rels/.rels'] = strToU8(
    relsXml([{ id: 'rId1', type: 'officeDocument', target: 'ppt/presentation.xml' }]),
  )
  const presRels: TestRel[] = slides.map((s, i) => ({
    id: `rId${i + 10}`,
    type: 'slide',
    target: `slides/${s.file}`,
  }))
  files['ppt/_rels/presentation.xml.rels'] = strToU8(relsXml(presRels))
  files['ppt/presentation.xml'] = strToU8(
    `<?xml version="1.0"?><p:presentation ${NS}><p:sldIdLst>${slides
      .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 10}"/>`)
      .join('')}</p:sldIdLst>${
      opts.slideSize ? `<p:sldSz cx="${opts.slideSize.w}" cy="${opts.slideSize.h}"/>` : ''
    }</p:presentation>`,
  )
  const m = opts.master
  if (m) {
    const bgXml = (inner?: string) => (inner ? `<p:bg>${inner}</p:bg>` : '')
    const clr = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2', ...m.clrMap }
    files['ppt/slideLayouts/slideLayout1.xml'] = strToU8(
      `<?xml version="1.0"?><p:sldLayout ${NS}><p:cSld>${bgXml(m.layoutBg)}<p:spTree/></p:cSld></p:sldLayout>`,
    )
    files['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = strToU8(
      relsXml([{ id: 'rId1', type: 'slideMaster', target: '../slideMasters/slideMaster1.xml' }]),
    )
    files['ppt/slideMasters/slideMaster1.xml'] = strToU8(
      `<?xml version="1.0"?><p:sldMaster ${NS}><p:cSld>${bgXml(m.bg)}<p:spTree/></p:cSld><p:clrMap ${Object.entries(clr)
        .map(([k, v]) => `${k}="${v}"`)
        .join(' ')}/></p:sldMaster>`,
    )
    files['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = strToU8(
      relsXml([{ id: 'rId1', type: 'theme', target: '../theme/theme1.xml' }]),
    )
    files['ppt/theme/theme1.xml'] = strToU8(
      `<?xml version="1.0"?><a:theme ${NS}><a:themeElements><a:clrScheme name="T">${Object.entries(m.scheme ?? {})
        .map(([k, v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`)
        .join('')}</a:clrScheme></a:themeElements></a:theme>`,
    )
  }
  slides.forEach((s, i) => {
    const rels = [...(s.rels ?? [])]
    if (m) rels.push({ id: 'rIdL', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' })
    if (s.notes !== undefined) {
      rels.push({ id: 'rIdN', type: 'notesSlide', target: `../notesSlides/notesSlide${i + 1}.xml` })
      files[`ppt/notesSlides/notesSlide${i + 1}.xml`] = strToU8(
        `<?xml version="1.0"?><p:notes ${NS}><p:cSld><p:spTree>${s.notes}</p:spTree></p:cSld></p:notes>`,
      )
    }
    files[`ppt/slides/${s.file}`] = strToU8(
      `<?xml version="1.0"?><p:sld ${NS}${s.hidden ? ' show="0"' : ''}><p:cSld>${s.bg ? `<p:bg>${s.bg}</p:bg>` : ''}<p:spTree>${s.tree}</p:spTree></p:cSld></p:sld>`,
    )
    files[`ppt/slides/_rels/${s.file}.rels`] = strToU8(relsXml(rels))
  })
  Object.assign(files, media)
  return zipSync(files)
}

/**
 * Minimales PDF für Tests im Browser: je Seite Format (Punkt), Text und
 * Hintergrundfarbe (RGB 0..1). Helvetica ist eine Standardschrift (nicht
 * eingebettet) — reicht für den Text, den pdf.js ausliest.
 */
export function makeTestPdf(pages: { w: number; h: number; text: string; rgb?: [number, number, number] }[]): Uint8Array {
  const objs: string[] = []
  const add = (s: string) => objs.push(s) // Nummer = Länge
  add('<< /Type /Catalog /Pages 2 0 R >>')
  add('') // Pages, später
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const kids: number[] = []
  for (const p of pages) {
    const [r, g, b] = p.rgb ?? [0.2, 0.2, 0.25]
    const esc = p.text.replace(/[\\()]/g, (c) => '\\' + c)
    const stream = `${r} ${g} ${b} rg 0 0 ${p.w} ${p.h} re f 1 1 1 rg BT /F1 ${Math.round(p.h / 12)} Tf 30 ${Math.round(p.h * 0.8)} Td (${esc}) Tj ET`
    add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    const content = objs.length
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w} ${p.h}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${content} 0 R >>`)
    kids.push(objs.length)
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return strToU8(out)
}
