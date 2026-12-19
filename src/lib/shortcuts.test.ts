import { describe, expect, it } from 'vitest'
import { shortcutFor, type KeyLike } from './shortcuts'

const k = (key: string, mods: Partial<KeyLike> = {}): KeyLike => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
})

describe('Tastenkürzel', () => {
  it('Einzeltasten', () => {
    expect(shortcutFor(k('n'))).toBe('addCase')
    expect(shortcutFor(k('i'))).toBe('import')
    expect(shortcutFor(k('u'))).toBe('practice')
    expect(shortcutFor(k('d'))).toBe('slideshow')
    expect(shortcutFor(k('f'))).toBe('search')
  })

  it('/ für die Suche, auch mit Umschalt (Umschalt+7 auf DE/CH)', () => {
    expect(shortcutFor(k('/'))).toBe('search')
    expect(shortcutFor(k('/', { shiftKey: true }))).toBe('search')
  })

  it('Strg+S und Cmd+S speichern die Sicherung', () => {
    expect(shortcutFor(k('s', { ctrlKey: true }))).toBe('saveBackup')
    expect(shortcutFor(k('s', { metaKey: true }))).toBe('saveBackup')
    expect(shortcutFor(k('S', { ctrlKey: true }))).toBe('saveBackup')
  })

  it('keine Einzeltaste mit Strg, Alt, Cmd oder Umschalt', () => {
    expect(shortcutFor(k('n', { ctrlKey: true }))).toBeNull()
    expect(shortcutFor(k('n', { altKey: true }))).toBeNull()
    expect(shortcutFor(k('n', { metaKey: true }))).toBeNull()
    expect(shortcutFor(k('N', { shiftKey: true }))).toBeNull()
    expect(shortcutFor(k('s', { ctrlKey: true, shiftKey: true }))).toBeNull()
    expect(shortcutFor(k('s', { ctrlKey: true, altKey: true }))).toBeNull()
  })

  it('andere Tasten: nichts', () => {
    expect(shortcutFor(k('s'))).toBeNull()
    expect(shortcutFor(k('Delete'))).toBeNull()
    expect(shortcutFor(k('a', { ctrlKey: true }))).toBeNull()
  })
})
