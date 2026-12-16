import { describe, expect, it } from 'vitest'
import type { Case, PackageInfo } from './types'
import { createCase } from './case'
import { createEmptySnapshot, type Snapshot } from './persistence/format'
import { isEmptySideOnly, onlyOnSide } from './snapshotDiff'

const own = (id: string, updated = 1): Case => ({ ...createCase({ title: id }), id, updated })
const pkgCase = (id: string, packageId: string): Case => ({
  ...createCase({ title: id }),
  id,
  origin: { kind: 'package', packageId, packageVersion: '1.0', sourceId: id },
})
const pkg = (id: string, name: string, version: string): PackageInfo => ({
  id,
  name,
  version,
  kind: 'cases',
  author: '',
  description: '',
  license: '',
  createdAt: 0,
  installedAt: 0,
  excludedSourceIds: [],
})
const snap = (patch: Partial<Snapshot>): Snapshot => ({ ...createEmptySnapshot(), ...patch })

describe('onlyOnSide', () => {
  it('gleiche Stände → nichts nur auf einer Seite', () => {
    const a = snap({ cases: [own('a')] })
    expect(isEmptySideOnly(onlyOnSide(a, a))).toBe(true)
  })

  it('zählt eigene Fälle nur hier und hier später bearbeitete', () => {
    const browser = snap({ cases: [own('a', 5), own('b'), own('c')] })
    const folder = snap({ cases: [own('a', 2), own('x')] })
    expect(onlyOnSide(browser, folder)).toMatchObject({ ownCases: 2, ownCasesNewer: 1 })
    expect(onlyOnSide(folder, browser)).toMatchObject({ ownCases: 1, ownCasesNewer: 0 })
  })

  it('Pakete nur hier (mit Fallzahl) oder in anderer Version; Paket-Fälle zählen nicht als eigene', () => {
    const browser = snap({
      packages: [pkg('p1', 'Normalbefunde', '1.0'), pkg('p2', 'Tumoren', '1.2')],
      cases: [pkgCase('pkg:p1:1', 'p1'), pkgCase('pkg:p1:2', 'p1'), pkgCase('pkg:p2:1', 'p2')],
    })
    const folder = snap({ packages: [pkg('p2', 'Tumoren', '1.1')] })
    const only = onlyOnSide(browser, folder)
    expect(only.ownCases).toBe(0)
    expect(only.packages).toEqual([
      { name: 'Normalbefunde', version: '1.0', caseCount: 2, otherVersion: undefined },
      { name: 'Tumoren', version: '1.2', caseCount: 1, otherVersion: '1.1' },
    ])
    expect(onlyOnSide(folder, browser).packages).toEqual([
      { name: 'Tumoren', version: '1.1', caseCount: 0, otherVersion: '1.2' },
    ])
  })

  it('zählt Übungsergebnisse, die nur hier verzeichnet sind', () => {
    const browser = snap({
      learning: {
        a: { reviews: [{ at: 1, result: 3 }, { at: 2, result: 4 }] },
        b: { reviews: [{ at: 5, result: 1 }] },
      },
    })
    const folder = snap({ learning: { a: { reviews: [{ at: 1, result: 3 }] } } })
    expect(onlyOnSide(browser, folder).reviews).toBe(2)
    expect(onlyOnSide(folder, browser).reviews).toBe(0)
  })
})
