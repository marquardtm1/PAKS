/**
 * Zugriff auf die Bildfolge eines Falls (Case.items).
 *
 * Jedes Element ist eine Serie: Einzelbild, Video, Pfad-Video oder Stapel
 * (#41), beliebig gemischt. Ein Bild in der Anzeige ist ein „Frame“: Serie +
 * Schicht (`FrameRef`); bei Einzelbildern ist die Schicht immer 0.
 *
 * Alle Komponenten fragen Art, Vorschaubild und Markierungen nur über diese
 * Helfer ab — so bleibt das Wissen über Serien und Schichten an einer Stelle.
 */
import type { Annotation, AnnotationColor, Case, MediaItem, StackSlice } from '@/lib/types'
import { uid } from '@/lib/id'

/** Art eines Falls aus Sicht der Oberfläche (nach der ersten Serie). */
export type CaseKind = 'image' | 'video' | 'video-ref' | 'stack' | 'text'

/** Position in der Anzeige: Serie (Index in Case.items) und Schicht. */
export interface FrameRef {
  series: number
  slice: number
}

export const FIRST_FRAME: FrameRef = { series: 0, slice: 0 }

/** Erstes Element der Bildfolge (Titel-Serie) oder undefined bei Textfällen. */
export function primaryItem(c: Pick<Case, 'items'>): MediaItem | undefined {
  return c.items[0]
}

export function caseKind(c: Pick<Case, 'items'>): CaseKind {
  return primaryItem(c)?.kind ?? 'text'
}

/** Textfall: keine Bilder, nur Text (z. B. Klassifikation). */
export const isTextCase = (c: Pick<Case, 'items'>): boolean => c.items.length === 0
/** Bild-Fall (Einzelbild oder Stapel, kein Video). */
export const isImageCase = (c: Pick<Case, 'items'>): boolean => {
  const k = caseKind(c)
  return k === 'image' || k === 'stack'
}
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

// ── Stapel ──────────────────────────────────────────────────────────────────

/** Ist die Serie ein Stapel (mit mindestens einer Schicht)? */
export function isStack(item: MediaItem | undefined): item is MediaItem & { slices: StackSlice[] } {
  return item?.kind === 'stack' && Array.isArray(item.slices) && item.slices.length > 0
}

/** Enthält der Fall mindestens einen Stapel? */
export const hasStack = (c: Pick<Case, 'items'>): boolean => c.items.some(isStack)

/** Zahl der Schichten (Einzelbild/Video: 1). */
export function sliceCount(item: MediaItem | undefined): number {
  return isStack(item) ? item.slices.length : 1
}

/** Vorschau-Schicht eines Stapels: gewählt (`cover`) oder die mittlere. */
export function coverSliceIndex(item: MediaItem | undefined): number {
  const n = sliceCount(item)
  const c = item?.cover
  if (typeof c === 'number' && Number.isInteger(c) && c >= 0 && c < n) return c
  return Math.floor((n - 1) / 2)
}

/** Schicht auf den gültigen Bereich der Serie begrenzen. */
export function clampSlice(item: MediaItem | undefined, slice: number): number {
  return Math.min(Math.max(0, Math.round(slice)), sliceCount(item) - 1)
}

/** Bild-Schlüssel eines Frames (Einzelbild bzw. Schicht); Videos: undefined. */
export function frameHash(item: MediaItem | undefined, slice = 0): string | undefined {
  if (!item) return undefined
  if (item.kind === 'image') return item.media
  if (isStack(item)) return item.slices[clampSlice(item, slice)].media
  return undefined
}

/** Markierungen eines Frames. */
export function frameAnnotations(item: MediaItem | undefined, slice = 0): Annotation[] {
  if (!item) return []
  if (isStack(item)) return item.slices[clampSlice(item, slice)].annotations ?? []
  return item.annotations ?? []
}

/** Neue Bildfolge mit ersetzten Markierungen an einem Frame (Rest unverändert). */
export function withFrameAnnotations(
  items: MediaItem[],
  ref: FrameRef,
  annotations: Annotation[],
): MediaItem[] {
  const item = items[ref.series]
  if (!item) return items
  let next: MediaItem
  if (isStack(item)) {
    const i = clampSlice(item, ref.slice)
    next = { ...item, slices: item.slices.map((s, j) => (j === i ? { ...s, annotations } : s)) }
  } else {
    next = { ...item, annotations }
  }
  return items.map((it, j) => (j === ref.series ? next : it))
}

/** Hat irgendein Bild bzw. irgendeine Schicht des Falls Markierungen? */
export function hasAnyAnnotations(c: Pick<Case, 'items'>): boolean {
  return c.items.some((it) =>
    isStack(it) ? it.slices.some((s) => (s.annotations?.length ?? 0) > 0) : (it.annotations?.length ?? 0) > 0,
  )
}

/** Schichten mit Markierungen (für die Marken am Schieberegler). */
export function annotatedSlices(item: MediaItem | undefined): number[] {
  if (!isStack(item)) return []
  const out: number[] = []
  item.slices.forEach((s, i) => {
    if ((s.annotations?.length ?? 0) > 0) out.push(i)
  })
  return out
}

/** Marke am Regler: Schicht mit Markierungen und deren Farben (je Farbe einmal, in Reihenfolge). */
export interface SliceMark {
  slice: number
  colors: AnnotationColor[]
}

/** Schichten mit Markierungen samt Farben — für die Marken am Regler. */
export function sliceMarks(item: MediaItem | undefined): SliceMark[] {
  if (!isStack(item)) return []
  const out: SliceMark[] = []
  item.slices.forEach((s, i) => {
    const anns = s.annotations ?? []
    if (anns.length === 0) return
    out.push({ slice: i, colors: [...new Set(anns.map((a) => a.color))] })
  })
  return out
}

// ── Vorschau ────────────────────────────────────────────────────────────────

/** Vorschaubild einer Serie: Bild, Vorschau-Schicht bzw. Video-Vorschaubild. */
export function itemCoverHash(item: MediaItem | undefined): string | undefined {
  if (!item) return undefined
  if (item.kind === 'image') return item.media
  if (isStack(item)) return item.slices[coverSliceIndex(item)].media
  return item.poster
}

/**
 * Schlüssel des Bildes, das als Vorschau des Falls dient (erste Serie).
 * undefined = kein Vorschaubild.
 */
export function coverHash(c: Pick<Case, 'items'>): string | undefined {
  return itemCoverHash(primaryItem(c))
}

/** Externer Videopfad (nur referenzierte Videos). */
export function videoPathOf(c: Pick<Case, 'items'>): string | undefined {
  const item = primaryItem(c)
  return item?.kind === 'video-ref' ? item.path : undefined
}

/** Annotationen des ersten Frames (Titelbild). */
export function primaryAnnotations(c: Pick<Case, 'items'>): Annotation[] {
  return frameAnnotations(primaryItem(c), 0)
}

/** Neue Bildfolge mit ersetzten Annotationen am ersten Frame (Rest unverändert). */
export function withPrimaryAnnotations(
  c: Pick<Case, 'items'>,
  annotations: Annotation[],
): MediaItem[] {
  return withFrameAnnotations(c.items, FIRST_FRAME, annotations)
}

/** Alle Bild-Schlüssel, auf die ein Fall verweist (Bilder, Videos, Vorschaubilder, Schichten). */
export function referencedHashes(c: Pick<Case, 'items'>): string[] {
  const out: string[] = []
  for (const item of c.items) {
    if (item.media) out.push(item.media)
    if (item.poster) out.push(item.poster)
    if (item.kind === 'stack' && Array.isArray(item.slices)) {
      for (const s of item.slices) if (s.media) out.push(s.media)
    }
  }
  return out
}

/** Alle Bild-Schlüssel, auf die irgendein Fall verweist. */
export function allReferencedHashes(cases: Pick<Case, 'items'>[]): Set<string> {
  const out = new Set<string>()
  for (const c of cases) for (const hash of referencedHashes(c)) out.add(hash)
  return out
}

/**
 * Schlüssel für die Duplikatsuche: Bild/Video = Datei-Hash, Stapel = Folge der
 * Schicht-Hashes (gleich nur bei identischen Schichten in gleicher Reihenfolge).
 */
export function duplicateKey(c: Pick<Case, 'items'>): string | undefined {
  const item = primaryItem(c)
  if (!item) return undefined
  if (isStack(item)) return `stack:${item.slices.map((s) => s.media).join(',')}`
  return item.media
}

/** Kurzangabe für Kacheln: Schichtzahl des ersten Stapels, Zahl der Serien. */
export function stackBadge(c: Pick<Case, 'items'>): { slices: number; series: number } | null {
  const first = c.items.find(isStack)
  if (!first) return null
  return { slices: first.slices.length, series: c.items.length }
}

// ── Neue Elemente ───────────────────────────────────────────────────────────

/** Eingaben für ein neues Folgen-Element. */
export type NewItem =
  | { kind: 'image'; media: string; mime: string }
  | { kind: 'video'; media: string; mime: string; poster?: string }
  | { kind: 'video-ref'; path: string; poster?: string }

/** Eingabe für eine neue Schicht. */
export interface NewSlice {
  media: string
  mime: string
}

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
  if (same && previous.label) item.label = previous.label
  return item
}

/** Baut einen Stapel aus Schichten (in der gegebenen Reihenfolge). */
export function buildStack(slices: readonly NewSlice[], label?: string): MediaItem {
  const item: MediaItem = {
    id: uid(),
    kind: 'stack',
    slices: slices.map((s) => ({ id: uid(), media: s.media, mime: s.mime })),
  }
  const name = label?.trim()
  if (name) item.label = name
  return item
}
