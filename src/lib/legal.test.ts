import { describe, expect, it } from 'vitest'
import { contactUrl, feedbackUrl, legalBaseUrl, legalUrl } from './legal'

describe('Rechtslinks und Feedback', () => {
  it('Basis mit Standard und ohne Schrägstrich am Ende', () => {
    expect(legalBaseUrl('')).toBe('https://neuroradiology-resources.com')
    expect(legalBaseUrl(' https://example.org// ')).toBe('https://example.org')
  })

  it('Dokument- und Kontaktadressen', () => {
    expect(legalUrl('datenschutz', 'https://x.ch')).toBe('https://x.ch/datenschutzerklaerung/')
    expect(contactUrl('https://x.ch')).toBe('https://x.ch/kontakt/')
  })

  it('Feedback nur mit gültiger http(s)-Adresse', () => {
    expect(feedbackUrl('')).toBeNull()
    expect(feedbackUrl(undefined)).toBeNull()
    expect(feedbackUrl('javascript:alert(1)')).toBeNull()
    expect(feedbackUrl('kein link')).toBeNull()
    expect(feedbackUrl('https://tally.so/r/abc')).toBe('https://tally.so/r/abc')
  })
})
