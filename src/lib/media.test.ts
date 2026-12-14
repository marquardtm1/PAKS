import { describe, expect, it } from 'vitest'
import { extensionForMime, isMediaHash, sha256Hex } from './media'

describe('sha256Hex', () => {
  it('entspricht dem Standard-Testvektor', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })
})

describe('isMediaHash', () => {
  it('akzeptiert nur 64 Hex-Zeichen', () => {
    expect(isMediaHash('a'.repeat(64))).toBe(true)
    expect(isMediaHash('../etc/passwd')).toBe(false)
    expect(isMediaHash('A'.repeat(64))).toBe(false)
  })
})

describe('extensionForMime', () => {
  it('bildet MIME-Typen auf Endungen ab', () => {
    expect(extensionForMime('image/jpeg')).toBe('jpg')
    expect(extensionForMime('image/jpg')).toBe('jpg')
    expect(extensionForMime('video/mp4; codecs=avc1')).toBe('mp4')
    expect(extensionForMime('application/x-unbekannt')).toBe('bin')
    expect(extensionForMime(undefined)).toBe('bin')
  })
})
