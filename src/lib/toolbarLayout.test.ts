import { describe, expect, it } from 'vitest'
import { TOOLBAR_BREAKPOINTS, toolbarLayout } from './toolbarLayout'

describe('Symbolleiste je Breite', () => {
  it('breit: alles sichtbar, nichts im Überlauf', () => {
    expect(toolbarLayout(1600)).toEqual({
      showSubtitle: true,
      groupLabels: true,
      feedbackInline: true,
      overflow: false,
    })
  })

  it('Stufen in fester Reihenfolge', () => {
    const b = TOOLBAR_BREAKPOINTS
    expect(toolbarLayout(b.subtitle - 1)).toMatchObject({ showSubtitle: false, groupLabels: true })
    expect(toolbarLayout(b.groupLabels - 1)).toMatchObject({ groupLabels: false, feedbackInline: true })
    expect(toolbarLayout(b.feedbackInline - 1)).toMatchObject({ feedbackInline: false, overflow: false })
    expect(toolbarLayout(b.inline - 1)).toMatchObject({ overflow: true })
  })

  it('genau an der Grenze gilt noch die breitere Stufe', () => {
    expect(toolbarLayout(TOOLBAR_BREAKPOINTS.subtitle).showSubtitle).toBe(true)
    expect(toolbarLayout(TOOLBAR_BREAKPOINTS.inline).overflow).toBe(false)
  })

  it('schmaler werdend taucht nichts wieder auf', () => {
    let prev = toolbarLayout(2000)
    for (let w = 2000; w >= 200; w -= 10) {
      const cur = toolbarLayout(w)
      for (const key of ['showSubtitle', 'groupLabels', 'feedbackInline'] as const) {
        if (!prev[key]) expect(cur[key]).toBe(false)
      }
      if (prev.overflow) expect(cur.overflow).toBe(true)
      prev = cur
    }
  })
})
