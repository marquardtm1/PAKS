/**
 * Folien-Gruppen → Fall-Entwürfe (#44). Rein, getestet.
 *
 * Ein Entwurf ist noch kein Fall: Bilder sind Verweise ins ZIP (samt
 * Zuschnitt aus PowerPoint), abgelegt wird erst beim Importieren.
 *
 * Folienpaare (Art `pairs`): die erste Folie einer Gruppe ist die Frage, die
 * folgenden sind die Antwort. Titel aus der Antwort (dort steht meist die
 * Diagnose), Text der Frage-Folie ins Frage-Feld, Text der Antwort-Folien ins
 * Antwort-Feld. Bilder der Antwort, die schon auf der Frage sind, entfallen.
 */
import type { FieldDef } from '@/lib/types'
import { DESCRIPTION_FIELD_ID, NOTES_FIELD_ID, orderedFields } from '@/lib/fields'
import { practiceRoleOf } from '@/lib/practice/roles'
import { titleKey, type GroupMode } from './group'
import type { PptxImage, PptxSlide, PptxVideo } from './read'
import { looksSensitive } from './sensitive'

export interface FieldChoice {
  /** Folientext → Feld (null = nicht übernehmen). */
  textField: string | null
  notesField: string | null
  /** Nur bei Folienpaaren: Text der Frage- bzw. Antwort-Folien. */
  questionField: string | null
  answerField: string | null
}

export interface DraftImage {
  /** „Foliennummer:Index“ — stabil für Auswahl und Zuschnitt. */
  key: string
  slide: number
  image: PptxImage
}

export interface DraftVideo {
  key: string
  slide: number
  video: PptxVideo
}

export interface CaseDraft {
  /** „erste-letzte“ Foliennummer. */
  key: string
  slides: number[]
  title: string
  /** Titel kam nicht aus der Präsentation (Ersatz „Datei – Folie N“). */
  titleFallback: boolean
  fields: Record<string, string>
  images: DraftImage[]
  videos: DraftVideo[]
  /** Alle Folien ausgeblendet. */
  hidden: boolean
  /** Weder Bild noch Video. */
  textOnly: boolean
  /** Hinweis „möglicher Patientenbezug“ in Titel, Text oder Notizen. */
  sensitive: boolean
  skippedImages: number
  linkedMedia: number
  audio: number
  unsupportedVideos: number
  freeRotation: number
}

/** Titel auf diese Länge kürzen (Ersatz aus der ersten Textzeile). */
export const MAX_TITLE = 120

/** Vorgaben der Feldzuordnung aus den vorhandenen Feldern. */
export function defaultFieldChoice(defs: readonly FieldDef[]): FieldChoice {
  const ordered = orderedFields([...defs])
  const has = (id: string) => ordered.some((d) => d.id === id)
  const description = has(DESCRIPTION_FIELD_ID) ? DESCRIPTION_FIELD_ID : (ordered[0]?.id ?? null)
  const notes = has(NOTES_FIELD_ID) ? NOTES_FIELD_ID : null
  const question = ordered.find((d) => practiceRoleOf(d) === 'question')?.id ?? description
  const answer =
    ordered.find((d) => practiceRoleOf(d) === 'answer' && d.id !== question && d.id !== notes)?.id ?? description
  return { textField: description, notesField: notes, questionField: question, answerField: answer }
}

const join = (parts: readonly string[]) => parts.map((p) => p.trim()).filter(Boolean).join('\n\n')

/** Bild-Signatur innerhalb eines Falls: gleiches Bild mit gleichem Zuschnitt. */
export const imageSignature = (i: Pick<PptxImage, 'path' | 'crop' | 'quarterTurns' | 'flipH' | 'flipV'>) =>
  `${i.path}|${i.crop ? [i.crop.l, i.crop.t, i.crop.r, i.crop.b].join(',') : ''}|${i.quarterTurns}|${i.flipH}|${i.flipV}`

/** Erste Zeile eines Texts als Titel (ohne Aufzählungszeichen); Rest bleibt Text. */
function splitFirstLine(text: string): { line: string; rest: string } {
  const [first, ...rest] = text.split('\n')
  return { line: first.replace(/^\s*•\s*/, '').trim(), rest: rest.join('\n').trim() }
}

function addField(fields: Record<string, string>, id: string | null, text: string) {
  if (!id || !text.trim()) return
  fields[id] = join([fields[id] ?? '', text])
}

export function buildDraft(
  slides: readonly PptxSlide[],
  mode: GroupMode,
  choice: FieldChoice,
  fallbackTitle: (numbers: number[]) => string,
): CaseDraft {
  const numbers = slides.map((s) => s.number)
  const pairs = mode === 'pairs' && slides.length > 1
  const question = pairs ? slides[0] : undefined
  const answers = pairs ? slides.slice(1) : slides

  // Titel: bei Paaren aus der Antwort, sonst der erste vorhandene.
  let title = (pairs ? answers.find((s) => s.title)?.title : undefined) ?? slides.find((s) => s.title)?.title ?? ''
  let titleFallback = false
  // Texte je Folie; Titel weiterer Folien, die vom Falltitel abweichen (ohne
  // Fortsetzungs-Zusatz verglichen), als erste Zeile.
  const caseKey = titleKey(title)
  const slideText = (s: PptxSlide) =>
    join([s.title && titleKey(s.title) !== caseKey ? s.title : '', ...s.texts])
  let questionText = question ? slideText(question) : ''
  let mainText = join(answers.map(slideText))
  if (!title) {
    const source = mainText || questionText
    if (source) {
      const { line, rest } = splitFirstLine(source)
      title = line.length > MAX_TITLE ? `${line.slice(0, MAX_TITLE - 1)}…` : line
      if (mainText) mainText = rest
      else questionText = rest
    }
  }
  if (!title) {
    title = fallbackTitle(numbers)
    titleFallback = true
  }

  const fields: Record<string, string> = {}
  if (pairs) {
    addField(fields, choice.questionField, questionText)
    addField(fields, choice.answerField, mainText)
  } else addField(fields, choice.textField, mainText)
  addField(fields, choice.notesField, join(slides.map((s) => s.notes)))

  const seen = new Set<string>()
  const images: DraftImage[] = []
  for (const s of slides) {
    s.images.forEach((image, i) => {
      const sig = imageSignature(image)
      if (seen.has(sig)) return
      seen.add(sig)
      images.push({ key: `${s.number}:${i}`, slide: s.number, image })
    })
  }
  const seenVideos = new Set<string>()
  const videos: DraftVideo[] = []
  for (const s of slides) {
    s.videos.forEach((video, i) => {
      if (seenVideos.has(video.path)) return
      seenVideos.add(video.path)
      videos.push({ key: `${s.number}:v${i}`, slide: s.number, video })
    })
  }

  const allText = [title, questionText, mainText, ...slides.map((s) => s.notes)].join('\n')
  const sum = (f: (s: PptxSlide) => number) => slides.reduce((n, s) => n + f(s), 0)
  return {
    key: `${numbers[0]}-${numbers[numbers.length - 1]}`,
    slides: numbers,
    title,
    titleFallback,
    fields,
    images,
    videos,
    hidden: slides.every((s) => s.hidden),
    textOnly: images.length === 0 && videos.length === 0,
    sensitive: looksSensitive(allText),
    skippedImages: sum((s) => s.skippedImages),
    linkedMedia: sum((s) => s.linkedMedia),
    audio: sum((s) => s.audio),
    unsupportedVideos: sum((s) => s.unsupportedVideos),
    freeRotation: sum((s) => s.images.filter((i) => i.freeRotation).length),
  }
}

/** Alle Gruppen → Entwürfe (Gruppen als Indizes in `slides`). */
export function buildDrafts(
  slides: readonly PptxSlide[],
  groups: readonly number[][],
  mode: GroupMode,
  choice: FieldChoice,
  fallbackTitle: (numbers: number[]) => string,
): CaseDraft[] {
  return groups.map((g) => buildDraft(g.map((i) => slides[i]), mode, choice, fallbackTitle))
}
