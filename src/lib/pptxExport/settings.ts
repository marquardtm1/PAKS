/**
 * PowerPoint-Export (#45): gemerkte Wahl im Export-Dialog (Teil der
 * Einstellungen). Der Umfang wird nicht gemerkt; private Felder und eigene
 * Notiz sind bewusst nie vorbelegt.
 */
import type { ElementKey, MarksMode, Placement, SeriesMode, SlideLayout, StackMode } from './plan'

export interface PptxExportSettings {
  pptxExportLayout: SlideLayout
  pptxExportSeries: SeriesMode
  pptxExportStacks: StackMode
  pptxExportMarks: MarksMode
  pptxExportVideos: boolean
  pptxExportTheme: 'dark' | 'light'
  /** Bilder auf höchstens SHRINK_LONG_PX verkleinern. */
  pptxExportShrink: boolean
  pptxExportTitleSlide: boolean
  /** Ort je Element (fehlt = Vorgabe aus defaultPlacement). */
  pptxExportPlacement: Partial<Record<ElementKey, Placement>>
}

/** Lange Kante beim Verkleinern. */
export const SHRINK_LONG_PX = 2560

export const DEFAULT_PPTX_EXPORT_SETTINGS: PptxExportSettings = {
  pptxExportLayout: 'single',
  pptxExportSeries: 'each',
  pptxExportStacks: 'cover',
  pptxExportMarks: 'shapes',
  pptxExportVideos: true,
  pptxExportTheme: 'dark',
  pptxExportShrink: false,
  pptxExportTitleSlide: false,
  pptxExportPlacement: {},
}

const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback

const PLACEMENTS: readonly Placement[] = ['slide', 'notes', 'omit']

export function normalizePptxExportSettings(raw: Record<string, unknown>): PptxExportSettings {
  const d = DEFAULT_PPTX_EXPORT_SETTINGS
  const placement: Partial<Record<ElementKey, Placement>> = {}
  const rawPlacement = raw.pptxExportPlacement
  if (typeof rawPlacement === 'object' && rawPlacement !== null && !Array.isArray(rawPlacement)) {
    for (const [k, v] of Object.entries(rawPlacement)) {
      const keyOk = ['title', 'categories', 'freeTags', 'legend', 'private'].includes(k) || k.startsWith('field:')
      if (keyOk && PLACEMENTS.includes(v as Placement)) placement[k as ElementKey] = v as Placement
    }
  }
  return {
    pptxExportLayout: oneOf(raw.pptxExportLayout, ['single', 'quiz', 'image'], d.pptxExportLayout),
    pptxExportSeries: oneOf(raw.pptxExportSeries, ['each', 'first', 'grid'], d.pptxExportSeries),
    pptxExportStacks: oneOf(raw.pptxExportStacks, ['cover', 'annotated'], d.pptxExportStacks),
    pptxExportMarks: oneOf(raw.pptxExportMarks, ['shapes', 'burned', 'none'], d.pptxExportMarks),
    pptxExportVideos: typeof raw.pptxExportVideos === 'boolean' ? raw.pptxExportVideos : d.pptxExportVideos,
    pptxExportTheme: oneOf(raw.pptxExportTheme, ['dark', 'light'], d.pptxExportTheme),
    pptxExportShrink: raw.pptxExportShrink === true,
    pptxExportTitleSlide: raw.pptxExportTitleSlide === true,
    pptxExportPlacement: placement,
  }
}

/** Dateiname, z. B. paks-vortrag-2026-12-19.pptx */
export function pptxFilename(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `paks-vortrag-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.pptx`
}
