/**
 * Zugriff auf die Bildfolge eines Falls (Case.items).
 *
 * Die Oberfläche arbeitet vorerst mit dem ERSTEN Element der Folge (Titelbild);
 * blätterbare Stapel folgen später. Alle Komponenten fragen Art, Titelbild und
 * Annotationen nur über diese Helfer ab — so bleibt der spätere Ausbau auf
 * mehrere Bilder an einer Stelle.
 */
import type { Annotation, Case, MediaItem } from '@/lib/types'
import { uid } from '@/lib/id'

/** Art eines Falls aus Sicht der Oberfläche. */
export type CaseKind = 'image' | 'video' | 'video-ref' | 'text'

/** Erstes Element der Bildfolge (Titelbild) oder undefined bei Textfällen. */
export function primaryItem(c: Pick<Case, 'items'>): MediaItem | undefined {
  return c.items[0]
}

export function caseKind(c: Pick<Case, 'items'>): CaseKind {
  return primaryItem(c)?.kind ?? 'text'
}

/** Textfall: keine Bilder, nur Text (z. B. Klassifikation). */
export const isTextCase = (c: Pick<Case, 'items'>): boolean => c.items.length === 0
/** Bild-Fall (kein Video). */
export const isImageCase = (c: Pick<Case, 'items'>): boolean => caseKind(c) === 'image'
/** Video-Fall: eingebettet ODER referenziert. */
export const isVideoCase = (c: Pick<Case, 'items'>): boolean => {
  const k = caseKind(c)
  return k === 'video' || k === 'video-ref'
}
/** Eingebettet: Videodaten liegen in PAKS → integrierter Player. */
export const isEmbeddedVideo = (c: Pick<Case, 'items'>): boolean => caseKind(c) === 'video'
/** Referenziert: nur Pfad, Video bleibt extern. */
export const isReferencedVideo = (c: Pick<Case, 'items'>): boolean =>
  caseKind(c) === 'video-ref'

/**
 * Schlüssel des Bildes, das als Vorschau dient: beim Bild das Bild selbst, bei
 * Videos das Vorschaubild. undefined = kein Vorschaubild.
 */
export function coverHash(c: Pick<Case, 'items'>): string | undefined {
  const item = primaryItem(c)
  if (!item) return undefined
  return item.kind === 'image' ? item.media : item.poster
}

/** Externer Videopfad (nur referenzierte Videos). */
export function videoPathOf(c: Pick<Case, 'items'>): string | undefined {
  const item = primaryItem(c)
  return item?.kind === 'video-ref' ? item.path : undefined
}

/** Annotationen des Titelbilds. */
export function primaryAnnotations(c: Pick<Case, 'items'>): Annotation[] {
  return primaryItem(c)?.annotations ?? []
}

/** Neue Bildfolge mit ersetzten Annotationen am Titelbild (Rest unverändert). */
export function withPrimaryAnnotations(
  c: Pick<Case, 'items'>,
  annotations: Annotation[],
): MediaItem[] {
  const [first, ...rest] = c.items
  if (!first) return c.items
  return [{ ...first, annotations }, ...rest]
}

/** Alle Bild-Schlüssel, auf die ein Fall verweist (Bilder, Videos, Vorschaubilder). */
export function referencedHashes(c: Pick<Case, 'items'>): string[] {
  const out: string[] = []
  for (const item of c.items) {
    if (item.media) out.push(item.media)
    if (item.poster) out.push(item.poster)
  }
  return out
}

/** Alle Bild-Schlüssel, auf die irgendein Fall verweist. */
export function allReferencedHashes(cases: Pick<Case, 'items'>[]): Set<string> {
  const out = new Set<string>()
  for (const c of cases) for (const hash of referencedHashes(c)) out.add(hash)
  return out
}

/** Eingaben für ein neues Folgen-Element. */
export type NewItem =
  | { kind: 'image'; media: string; mime: string }
  | { kind: 'video'; media: string; mime: string; poster?: string }
  | { kind: 'video-ref'; path: string; poster?: string }

/**
 * Baut ein Folgen-Element. Übernimmt die ID und Annotationen eines bisherigen
 * Elements, wenn es dasselbe Bild zeigt (Bearbeiten ohne Bildwechsel behält
 * die Markierungen; ein neues Bild beginnt ohne).
 */
export function buildItem(input: NewItem, previous?: MediaItem): MediaItem {
  const same =
    previous &&
    previous.kind === input.kind &&
    (input.kind === 'video-ref'
      ? previous.path === input.path
      : previous.media === input.media)
  const item: MediaItem = { id: same ? previous.id : uid(), ...input }
  if (same && previous.annotations?.length) item.annotations = previous.annotations
  return item
}
