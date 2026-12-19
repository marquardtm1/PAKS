import { describe, expect, it } from 'vitest'
import { accessState } from './gate'

describe('accessState', () => {
  it('ohne Hub immer die App (kein Konto nötig)', () => {
    expect(accessState({ hubConfigured: false, hasAccount: false, ready: false })).toBe('app')
  })

  it('angemeldet: sofort die App, auch bevor der Hub antwortet (offline, Karenz)', () => {
    expect(accessState({ hubConfigured: true, hasAccount: true, ready: false })).toBe('app')
    expect(accessState({ hubConfigured: true, hasAccount: true, ready: true })).toBe('app')
  })

  it('nie angemeldet: erst Ladezustand, dann Anmeldebildschirm', () => {
    expect(accessState({ hubConfigured: true, hasAccount: false, ready: false })).toBe('checking')
    expect(accessState({ hubConfigured: true, hasAccount: false, ready: true })).toBe('signIn')
  })
})
