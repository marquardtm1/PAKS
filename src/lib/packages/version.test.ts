import { describe, expect, it } from 'vitest'
import { compareVersions, isValidVersion, nextMinorVersion, parseVersion } from './version'
import { packageCaseId } from './ids'

describe('Paketversion Haupt.Neben', () => {
  it('liest gültige Versionen', () => {
    expect(parseVersion('1.0')).toEqual([1, 0])
    expect(parseVersion(' 2.15 ')).toEqual([2, 15])
  })

  it('weist ungültige ab', () => {
    for (const v of ['1', '1.0.0', 'v1.0', '01.2', '1.02', '', 'a.b', '-1.0']) {
      expect(isValidVersion(v)).toBe(false)
    }
  })

  it('vergleicht numerisch je Teil', () => {
    expect(compareVersions('1.10', '1.9')).toBeGreaterThan(0)
    expect(compareVersions('2.0', '1.99')).toBeGreaterThan(0)
    expect(compareVersions('1.2', '1.2')).toBe(0)
    expect(compareVersions('0.9', '1.0')).toBeLessThan(0)
    expect(compareVersions('kaputt', '1.0')).toBeLessThan(0)
  })

  it('schlägt die nächste Nebenversion vor', () => {
    expect(nextMinorVersion('1.9')).toBe('1.10')
    expect(nextMinorVersion('kaputt')).toBe('1.0')
  })
})

describe('Feste Fall-IDs', () => {
  it('gleiche Quelle → gleiche ID, verschiedene Pakete → verschieden', () => {
    expect(packageCaseId('p', 's')).toBe(packageCaseId('p', 's'))
    expect(packageCaseId('p', 's')).not.toBe(packageCaseId('q', 's'))
  })
})
