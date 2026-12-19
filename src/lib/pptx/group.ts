/**
 * Folien zu Fällen zusammenfassen (#44). Rein, getestet.
 *
 * Eine Gruppe = aufeinanderfolgende Folien = ein Fall. Die Gruppen ergeben
 * sich aus „verbinden“-Schaltern zwischen je zwei Folien (`joins[i]` verbindet
 * Folie i mit Folie i + 1). Die drei Arten liefern nur den Anfangszustand;
 * danach kann der Nutzer jeden Schalter einzeln umlegen.
 */
import type { PptxSlide } from './read'

export type GroupMode = 'single' | 'sameTitle' | 'pairs'

/** Folie ohne jeden Inhalt (weder Titel, Text, Notizen noch Bild/Video). */
export function isEmptySlide(s: PptxSlide): boolean {
  return !s.title && s.texts.length === 0 && !s.notes && s.images.length === 0 && s.videos.length === 0
}

/**
 * Titel für den Vergleich „gleicher Titel“: Groß-/Kleinschreibung egal,
 * Fortsetzungs-Zusätze entfernt („(Forts.)“, „(2)“, „2/3“, „cont.“). Leere
 * Titel verbinden nie.
 */
export function titleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[\s\-–—:]*\((forts\.?|fortsetzung|cont\.?|cont'd|continued|\d+(\s*\/\s*\d+)?)\)\s*$/u, '')
    .replace(/[\s\-–—:]+(forts\.?|fortsetzung|cont\.?|cont'd|continued)\s*$/u, '')
    .replace(/\s+\d+\s*\/\s*\d+\s*$/u, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Teil vor dem ersten „:“, „ – “ oder „ - “ (sonst der ganze Schlüssel). */
const headOf = (key: string) => key.split(/:|\s[–—-]\s/u)[0].trim()

/**
 * Gleicher Titel? Gleiche Schlüssel, oder ein Titel ohne Zusatz entspricht dem
 * Teil vor dem Doppelpunkt des anderen („Fall 1“ und „Fall 1: Glioblastom“).
 * Zwei Titel mit verschiedenen Zusätzen („Glioblastom: A“, „Glioblastom: B“)
 * gelten nicht als gleich.
 */
export function sameTitle(a: string, b: string): boolean {
  const ka = titleKey(a)
  const kb = titleKey(b)
  if (!ka || !kb) return false
  return ka === kb || ka === headOf(kb) || kb === headOf(ka)
}

/** Anfangszustand der Schalter je Art (Länge n − 1). */
export function initialJoins(slides: readonly PptxSlide[], mode: GroupMode): boolean[] {
  const joins: boolean[] = []
  for (let i = 0; i < slides.length - 1; i++) {
    if (mode === 'pairs') joins.push(i % 2 === 0)
    else if (mode === 'sameTitle') joins.push(sameTitle(slides[i].title, slides[i + 1].title))
    else joins.push(false)
  }
  return joins
}

/** Gruppen (Indizes in `slides`) aus den Schaltern. */
export function groupsFromJoins(count: number, joins: readonly boolean[]): number[][] {
  const groups: number[][] = []
  for (let i = 0; i < count; i++) {
    if (i > 0 && joins[i - 1]) groups[groups.length - 1].push(i)
    else groups.push([i])
  }
  return groups
}

/**
 * Bilder, die auf vielen Folien vorkommen (mindestens 3 und mehr als die
 * Hälfte): meist ein Logo. Erkannt am Pfad im ZIP — PowerPoint legt gleiche
 * Bilder nur einmal ab.
 */
export function frequentImagePaths(slides: readonly PptxSlide[]): Set<string> {
  const count = new Map<string, number>()
  for (const s of slides) {
    for (const p of new Set(s.images.map((i) => i.path))) count.set(p, (count.get(p) ?? 0) + 1)
  }
  const out = new Set<string>()
  for (const [p, n] of count) if (n >= 3 && n > slides.length / 2) out.add(p)
  return out
}
