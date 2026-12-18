import { describe, expect, it } from 'vitest'
import { nextToolbarLevel, TOOLBAR_MAX_LEVEL, toolbarLayout } from './toolbarLayout'

describe('Symbolleiste je Stufe', () => {
  it('Stufe 0: alles sichtbar, nichts im Überlauf', () => {
    expect(toolbarLayout(0)).toEqual({
      showSubtitle: true,
      groupLabels: true,
      feedbackInline: true,
      storageLabel: true,
      overflow: false,
    })
  })

  it('Stufen in fester Reihenfolge; der Speicherstand verliert sein Wort erst spät', () => {
    expect(toolbarLayout(1)).toMatchObject({ showSubtitle: false, groupLabels: true })
    expect(toolbarLayout(2)).toMatchObject({ groupLabels: false, feedbackInline: true, storageLabel: true })
    expect(toolbarLayout(3)).toMatchObject({ feedbackInline: false, storageLabel: true })
    expect(toolbarLayout(4)).toMatchObject({ storageLabel: false, overflow: false })
    expect(toolbarLayout(5)).toMatchObject({ overflow: true })
  })

  it('höhere Stufe: nichts taucht wieder auf', () => {
    let prev = toolbarLayout(0)
    for (let level = 1; level <= TOOLBAR_MAX_LEVEL; level++) {
      const cur = toolbarLayout(level)
      for (const key of ['showSubtitle', 'groupLabels', 'feedbackInline', 'storageLabel'] as const) {
        if (!prev[key]) expect(cur[key]).toBe(false)
      }
      if (prev.overflow) expect(cur.overflow).toBe(true)
      prev = cur
    }
  })

  it('Messung: passt → Stufe bleibt; passt nicht → eine weiter, nie über die letzte', () => {
    expect(nextToolbarLevel(0, 900, 1000)).toBe(0)
    expect(nextToolbarLevel(0, 1000, 1000)).toBe(0)
    expect(nextToolbarLevel(0, 1001, 1000)).toBe(1)
    expect(nextToolbarLevel(TOOLBAR_MAX_LEVEL, 2000, 300)).toBe(TOOLBAR_MAX_LEVEL)
  })
})
