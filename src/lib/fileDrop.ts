/**
 * Dateien aus dem Explorer/Finder in die Hauptansicht ziehen.
 *
 * Ein Datei-Drag von außen trägt den Typ „Files". Interne Drags (Kachel →
 * Seitenleiste, Wert → Kachel) tragen eigene MIME-Typen (`dnd.ts`) und werden
 * hier ausdrücklich ausgeschlossen — auch falls der Browser beim Ziehen eines
 * Bilds aus der Seite zusätzlich „Files" meldet.
 */
import { CASE_DND_MIME, TAG_DND_MIME } from './dnd'
import { isLegacyPresentationName, isPresentationName } from './pptx/limits'

/** true, wenn der Drag Dateien von außerhalb der App trägt. */
export function isExternalFileDrag(types: readonly string[]): boolean {
  return (
    types.includes('Files') && !types.includes(CASE_DND_MIME) && !types.includes(TAG_DND_MIME)
  )
}

/** Was mit den abgelegten Dateien geschieht. */
export type FileDropPlan =
  /** Genau eine Bild- oder Videodatei → Fall-Formular. */
  | { kind: 'form'; file: File; register: 'case' | 'video'; rejected: number }
  /** Mehrere Bilder → Import-Dialog (der nur Bilder kennt; Videos bleiben liegen). */
  | { kind: 'import'; files: File[]; skippedVideos: number; rejected: number }
  /** Genau eine PowerPoint-Präsentation (allein) → PowerPoint-Import (#44). */
  | { kind: 'presentation'; file: File }
  /** Alte .ppt-Datei → Hinweis „als .pptx speichern“. */
  | { kind: 'legacyPresentation' }
  /** Mehrere Präsentationen oder Präsentation neben anderen Dateien → einzeln ablegen. */
  | { kind: 'presentationsOneByOne' }
  /** Keine verwendbare Datei (nur andere Typen, oder mehrere Videos ohne Bild). */
  | { kind: 'reject'; videosOnly: boolean }

const isImage = (f: File) => f.type.startsWith('image/')
const isVideo = (f: File) => f.type.startsWith('video/')

/**
 * Abgelegte Dateien einordnen. Andere Dateitypen werden gezählt und abgelehnt;
 * verwendbar sind Bilder und Videos. Eine verwendbare Datei → Formular, mehrere
 * → Import-Dialog. Der Import kennt nur Bilder: mehrere Videos ohne Bild werden
 * abgelehnt (Videos einzeln ablegen), Videos neben Bildern bleiben liegen.
 */
export function planFileDrop(files: readonly File[]): FileDropPlan {
  const presentations = files.filter((f) => isPresentationName(f.name))
  const legacy = files.filter((f) => isLegacyPresentationName(f.name))
  if (presentations.length + legacy.length > 0) {
    if (files.length > 1) return { kind: 'presentationsOneByOne' }
    return presentations.length ? { kind: 'presentation', file: presentations[0] } : { kind: 'legacyPresentation' }
  }
  const images = files.filter(isImage)
  const videos = files.filter(isVideo)
  const rejected = files.length - images.length - videos.length
  const usable = images.length + videos.length
  if (usable === 1) {
    const file = images[0] ?? videos[0]
    return { kind: 'form', file, register: isVideo(file) ? 'video' : 'case', rejected }
  }
  if (images.length === 0) return { kind: 'reject', videosOnly: videos.length > 0 }
  return { kind: 'import', files: images, skippedVideos: videos.length, rejected }
}
