import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'
import { normalizeLocale, translate } from './translate'

describe('translate', () => {
  it('liefert den Text der gewählten Sprache', () => {
    expect(translate('de', 'common.save')).toBe('Speichern')
    expect(translate('en', 'common.save')).toBe('Save')
  })

  it('fällt bei Platzhalter (null) auf Deutsch zurück', () => {
    const key = 'common.save'
    const original = en[key]
    en[key] = null
    try {
      expect(translate('en', key)).toBe(de[key])
    } finally {
      en[key] = original
    }
  })

  it('ersetzt Platzhalter und lässt unbekannte stehen', () => {
    const key = 'common.save'
    const original = en[key]
    en[key] = '{count} of {total} saved, {missing}'
    try {
      expect(translate('en', key, { count: 2, total: 5 })).toBe(
        '2 of 5 saved, {missing}',
      )
    } finally {
      en[key] = original
    }
  })
})

describe('Kataloge', () => {
  it('en kennt genau die Schlüssel aus de', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort())
  })
})

describe('normalizeLocale', () => {
  it('bildet Unbekanntes auf Deutsch ab', () => {
    expect(normalizeLocale('en')).toBe('en')
    expect(normalizeLocale('fr')).toBe('de')
    expect(normalizeLocale(undefined)).toBe('de')
  })
})
