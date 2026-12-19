import { describe, expect, it } from 'vitest'
import { normalizeSettings } from '@/lib/persistence/format'
import { DEFAULT_PPTX_EXPORT_SETTINGS, normalizePptxExportSettings, pptxFilename } from './settings'

describe('gemerkte Wahl des PowerPoint-Exports', () => {
  it('Vorgaben: ein Fall je Folie, jede Serie eigene Folie, bearbeitbare Markierungen, dunkel', () => {
    expect(normalizeSettings({})).toMatchObject(DEFAULT_PPTX_EXPORT_SETTINGS)
    expect(DEFAULT_PPTX_EXPORT_SETTINGS).toMatchObject({
      pptxExportLayout: 'single',
      pptxExportSeries: 'each',
      pptxExportMarks: 'shapes',
      pptxExportTheme: 'dark',
    })
  })

  it('ungültige Werte → Vorgabe; Ort nur für bekannte Elemente', () => {
    const s = normalizePptxExportSettings({
      pptxExportLayout: 'x',
      pptxExportSeries: 'grid',
      pptxExportPlacement: { title: 'notes', 'field:f1': 'omit', bogus: 'slide', legend: 'nowhere' },
    })
    expect(s.pptxExportLayout).toBe('single')
    expect(s.pptxExportSeries).toBe('grid')
    expect(s.pptxExportPlacement).toEqual({ title: 'notes', 'field:f1': 'omit' })
  })

  it('Dateiname mit Datum', () => {
    expect(pptxFilename(new Date(2026, 11, 9))).toBe('paks-vortrag-2026-12-09.pptx')
  })
})
