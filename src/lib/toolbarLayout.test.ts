import { describe, expect, it } from 'vitest'
import { nextToolbarLevel, TOOLBAR_MAX_LEVEL, toolbarLayout } from './toolbarLayout'

const SHOWN = ['showSubtitle', 'secondaryLabels', 'groupLabels', 'feedbackInline', 'storageLabel', 'showBeta'] as const
const MOVED = ['overflow', 'learnInOverflow', 'casesInOverflow'] as const

describe('Symbolleiste je Stufe', () => {
  it('Stufe 0: alles sichtbar, nichts im Überlauf', () => {
    expect(toolbarLayout(0)).toEqual({
      showSubtitle: true,
      secondaryLabels: true,
      groupLabels: true,
      feedbackInline: true,
      storageLabel: true,
      overflow: false,
      learnInOverflow: false,
      casesInOverflow: false,
      showBeta: true,
    })
  })

  it('Stufen in der freigegebenen Reihenfolge', () => {
    expect(toolbarLayout(1)).toMatchObject({ showSubtitle: false, secondaryLabels: true })
    expect(toolbarLayout(2)).toMatchObject({ secondaryLabels: false, groupLabels: true })
    expect(toolbarLayout(3)).toMatchObject({ groupLabels: false, feedbackInline: true })
    expect(toolbarLayout(4)).toMatchObject({ feedbackInline: false, storageLabel: true })
    expect(toolbarLayout(5)).toMatchObject({ storageLabel: false, overflow: false })
    expect(toolbarLayout(6)).toMatchObject({ overflow: true, learnInOverflow: false })
    expect(toolbarLayout(7)).toMatchObject({ learnInOverflow: true, casesInOverflow: false })
    expect(toolbarLayout(8)).toMatchObject({ casesInOverflow: true, showBeta: true })
    expect(toolbarLayout(9)).toMatchObject({ showBeta: false })
  })

  it('höhere Stufe: nichts taucht wieder auf', () => {
    let prev = toolbarLayout(0)
    for (let level = 1; level <= TOOLBAR_MAX_LEVEL; level++) {
      const cur = toolbarLayout(level)
      for (const key of SHOWN) if (!prev[key]) expect(cur[key]).toBe(false)
      for (const key of MOVED) if (prev[key]) expect(cur[key]).toBe(true)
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
