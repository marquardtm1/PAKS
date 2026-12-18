/**
 * Auswahl im PowerPoint-Import (#44). Rein, getestet.
 *
 * Der Nutzer überschreibt nur Vorgaben: Fälle (nach Entwurfs-Schlüssel
 * „erste-letzte Folie“) und Bilder (nach „Folie:Index“). Werden Folien neu
 * gruppiert, gelten für neue Schlüssel wieder die Vorgaben.
 */
import type { CaseDraft } from './toCases'

export type TextOnlyMode = 'case' | 'skip'

/** Vorgabe: ausgewählt, außer nur ausgeblendete Folien oder Textfall bei „weglassen“. */
export function draftDefault(d: CaseDraft, textOnly: TextOnlyMode): boolean {
  return !d.hidden && !(d.textOnly && textOnly === 'skip')
}

/** Kann der Entwurf überhaupt importiert werden? (Textfall bei „weglassen“ nicht.) */
export function draftAllowed(d: CaseDraft, textOnly: TextOnlyMode): boolean {
  return !(d.textOnly && textOnly === 'skip')
}

export function isDraftSelected(d: CaseDraft, overrides: Record<string, boolean>, textOnly: TextOnlyMode): boolean {
  if (!draftAllowed(d, textOnly)) return false
  return overrides[d.key] ?? draftDefault(d, textOnly)
}

/** Bild oder Video übernehmen? Vorgabe: ja, außer ein Bild kommt auf vielen Folien vor (Logo). */
export function isImageOn(key: string, path: string, overrides: Record<string, boolean>, frequent: ReadonlySet<string>): boolean {
  return overrides[key] ?? !frequent.has(path)
}

export interface ImportSummary {
  cases: number
  images: number
  videos: number
  /** Ausgewählte Fälle mit Hinweis „möglicher Patientenbezug“. */
  sensitive: number
}

export function importSummary(
  drafts: readonly CaseDraft[],
  caseOverrides: Record<string, boolean>,
  imageOverrides: Record<string, boolean>,
  frequent: ReadonlySet<string>,
  textOnly: TextOnlyMode,
): ImportSummary {
  const sum: ImportSummary = { cases: 0, images: 0, videos: 0, sensitive: 0 }
  for (const d of drafts) {
    if (!isDraftSelected(d, caseOverrides, textOnly)) continue
    sum.cases++
    sum.images += d.images.filter((i) => isImageOn(i.key, i.image.path, imageOverrides, frequent)).length
    sum.videos += d.videos.filter((v) => isImageOn(v.key, v.video.path, imageOverrides, frequent)).length
    if (d.sensitive) sum.sensitive++
  }
  return sum
}
