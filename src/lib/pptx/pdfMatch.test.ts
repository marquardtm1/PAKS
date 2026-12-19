import { describe, expect, it } from 'vitest'
import { matchPdf, normalizeForMatch, pageLongEdge, PAGE_MAX, PAGE_MIN, type MatchSlide, type PdfPageInfo } from './pdfMatch'

const SIZE = { w: 12192000, h: 6858000 } // 16:9
const slide = (number: number, title = '', hidden = false): MatchSlide => ({ number, title, hidden })
const page = (text = '', width = 960, height = 540): PdfPageInfo => ({ width, height, text })

describe('Folien aus dem PDF zuordnen (#44)', () => {
  const slides = [slide(1, 'Glioblastom'), slide(2, 'Versteckt', true), slide(3, 'SAB')]

  it('ohne ausgeblendete Folien: Seiten der sichtbaren Folien', () => {
    const r = matchPdf(slides, SIZE, [page('Glioblastom MRT'), page('S A B basal')])
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect([...r.pages]).toEqual([
      [1, 0],
      [3, 1],
    ])
    expect(r.withHidden).toBe(false)
    expect(r.titleMissing).toEqual([])
  })

  it('mit ausgeblendeten Folien: eins zu eins', () => {
    const r = matchPdf(slides, SIZE, [page('Glioblastom'), page('Versteckt'), page('SAB')])
    expect(r.ok && [...r.pages.values()]).toEqual([0, 1, 2])
    expect(r.ok && r.withHidden).toBe(true)
  })

  it('Seitenzahl passt nicht: gesperrt mit beiden Zahlen', () => {
    expect(matchPdf(slides, SIZE, [page()])).toEqual({ ok: false, reason: 'count', pages: 1, visible: 2, all: 3 })
  })

  it('anderes Format (Notizenseiten, Handzettel): gesperrt', () => {
    expect(matchPdf(slides, SIZE, [page('', 960, 540), page('', 595, 842)])).toEqual({ ok: false, reason: 'format', page: 2 })
    expect(matchPdf(slides, { w: 9144000, h: 6858000 }, [page(), page()])).toEqual({ ok: false, reason: 'format', page: 1 })
    expect(matchPdf(slides, SIZE, [])).toEqual({ ok: false, reason: 'empty' })
  })

  it('Titel fehlt im Text der Seite: Warnung je Folie', () => {
    const r = matchPdf(slides, SIZE, [page('Glioblastom'), page('etwas anderes')])
    expect(r.ok && r.titleMissing).toEqual([3])
  })

  it('Titelvergleich ohne Leerzeichen, Satzzeichen und Groß-/Kleinschreibung', () => {
    expect(normalizeForMatch('Fall 1: Glio–blastom (Forts.)')).toBe('fall1glioblastomforts')
    const r = matchPdf([slide(1, 'Fall 1: Glioblastom')], SIZE, [page('FALL 1 Glio blastom')])
    expect(r.ok && r.titleMissing).toEqual([])
  })
})

describe('Auflösung des Folienbilds', () => {
  it('schärfstes Bild in voller Auflösung, zwischen 2000 und 4000', () => {
    // Bild 512 px auf einem Viertel der Folienbreite → 2048 px
    expect(pageLongEdge(SIZE, [{ pixelWidth: 512, boxWidth: SIZE.w / 4 }])).toBe(2048)
    expect(pageLongEdge(SIZE, [])).toBe(PAGE_MIN)
    expect(pageLongEdge(SIZE, [{ pixelWidth: 4000, boxWidth: SIZE.w / 4 }])).toBe(PAGE_MAX)
  })
})
