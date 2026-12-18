/**
 * Folien aus dem PDF zuordnen (#44, „Ganze Folie“). PowerPoint lässt beim
 * PDF-Export ausgeblendete Folien normalerweise weg; manche Nutzer
 * exportieren sie mit. Passt die Seitenzahl zu keinem der beiden Fälle oder
 * hat eine Seite ein anderes Format als die Folien (Handzettel,
 * Notizenseiten), wird das PDF gesperrt — mit Grund. Fehlt der Folientitel
 * im Text einer Seite, gibt es nur eine Warnung (Titel als Bild, andere
 * Schrift, Reihenfolge geändert?). Rein (getestet).
 */

export interface MatchSlide {
  number: number
  hidden: boolean
  title: string
}

export interface PdfPageInfo {
  /** Seitengröße in Punkt (gedreht wie angezeigt). */
  width: number
  height: number
  /** Text der Seite (aneinandergereiht). */
  text: string
}

export type PdfMatch =
  | {
      ok: true
      /** Foliennummer → Seitenindex (0-basiert). Ausgeblendete fehlen, wenn das PDF sie nicht enthält. */
      pages: Map<number, number>
      /** Das PDF enthält auch die ausgeblendeten Folien. */
      withHidden: boolean
      /** Folien, deren Titel auf der zugeordneten Seite nicht vorkommt. */
      titleMissing: number[]
    }
  | { ok: false; reason: 'count'; pages: number; visible: number; all: number }
  | { ok: false; reason: 'format'; page: number }
  | { ok: false; reason: 'empty' }

/** Seitenverhältnis darf so weit abweichen (Rundung beim Export). */
const ASPECT_TOLERANCE = 0.02

/** Für den Titelvergleich: nur Buchstaben und Ziffern, klein. */
export function normalizeForMatch(s: string): string {
  return s
    .normalize('NFKC')
    .toLocaleLowerCase('de')
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

export function matchPdf(
  slides: readonly MatchSlide[],
  slideSize: { w: number; h: number },
  pages: readonly PdfPageInfo[],
): PdfMatch {
  if (pages.length === 0) return { ok: false, reason: 'empty' }
  const slideAspect = slideSize.w / slideSize.h
  const bad = pages.findIndex((p) => {
    const aspect = p.width / p.height
    return !(p.width > 0 && p.height > 0) || Math.abs(aspect / slideAspect - 1) > ASPECT_TOLERANCE
  })
  if (bad >= 0) return { ok: false, reason: 'format', page: bad + 1 }

  const visible = slides.filter((s) => !s.hidden)
  let used: readonly MatchSlide[]
  if (pages.length === slides.length) used = slides
  else if (pages.length === visible.length) used = visible
  else return { ok: false, reason: 'count', pages: pages.length, visible: visible.length, all: slides.length }

  const map = new Map<number, number>()
  const titleMissing: number[] = []
  used.forEach((s, i) => {
    map.set(s.number, i)
    const title = normalizeForMatch(s.title)
    if (title && !normalizeForMatch(pages[i].text).includes(title)) titleMissing.push(s.number)
  })
  return { ok: true, pages: map, withHidden: used.length === slides.length && visible.length < slides.length, titleMissing }
}

/** Kleinste und größte lange Kante einer Folie aus dem PDF (Pixel). */
export const PAGE_MIN = 2000
export const PAGE_MAX = 4000

/**
 * Lange Kante des Folienbilds: so groß, dass das schärfste Bild der Folie
 * in voller Auflösung erscheint, mindestens 2000, höchstens 4000 Pixel.
 * `images` = Breite des Bildes in Pixeln (wie importiert) und Breite auf
 * der Folie (EMU).
 */
export function pageLongEdge(
  slideSize: { w: number; h: number },
  images: readonly { pixelWidth: number; boxWidth: number }[],
): number {
  const density = Math.max(0, ...images.filter((i) => i.boxWidth > 0).map((i) => i.pixelWidth / i.boxWidth))
  const wanted = Math.round(density * Math.max(slideSize.w, slideSize.h))
  return Math.min(PAGE_MAX, Math.max(PAGE_MIN, wanted))
}
