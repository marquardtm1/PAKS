import { describe, expect, it } from 'vitest'
import { cleanFilename, splitFilename } from './image'

describe('cleanFilename', () => {
  it('entfernt die Endung und ersetzt Trenner durch Leerzeichen', () => {
    expect(cleanFilename('mca_infarkt-links.png')).toBe('mca infarkt links')
  })
})

describe('splitFilename', () => {
  const on = { enabled: true, separator: '-' }

  it('verhält sich ausgeschaltet wie cleanFilename', () => {
    expect(splitFilename('a-b.jpg', { enabled: false, separator: '-' })).toEqual({
      title: 'a b',
      notes: '',
    })
  })

  it('teilt in Titel und mehrzeilige Notizen', () => {
    expect(splitFilename('Titel - Zeile 1 - Zeile 2.png', on)).toEqual({
      title: 'Titel',
      notes: 'Zeile 1\nZeile 2',
    })
  })

  it('nutzt ohne Trennzeichen den ganzen Namen als Titel', () => {
    expect(splitFilename('Nur Titel.png', on)).toEqual({ title: 'Nur Titel', notes: '' })
  })
})
