import { describe, expect, it } from 'vitest'
import type { Case, CaseOrigin } from './types'
import { createCase } from './case'
import { createEmptySnapshot, type Snapshot } from './persistence/format'
import {
  isPackageCase,
  protectPackageCases,
  pruneOrphans,
  restoreForUndo,
  trackDeletedPackageCases,
} from './integrity'
import { deleteGroup, renameValue } from './tagGroupOps'

const PKG: CaseOrigin = { kind: 'package', packageId: 'p', packageVersion: '1.0.0', sourceId: 's1' }

function snap(cases: Case[], extra: Partial<Snapshot> = {}): Snapshot {
  return { ...createEmptySnapshot(), cases, ...extra }
}

const pkgCase = () =>
  createCase({
    title: 'Paket',
    origin: PKG,
    fields: { n: 'Original' },
    groupValues: { g: ['A'] },
    items: [{ id: 'i', kind: 'image', media: 'a'.repeat(64), annotations: [] }],
  })

const edit = (s: Snapshot, id: string, patch: Partial<Case>): Snapshot => ({
  ...s,
  cases: s.cases.map((c) => (c.id === id ? { ...c, ...patch, updated: c.updated + 1 } : c)),
})

describe('Schreibschutz für Paket-Fälle', () => {
  it('erkennt Paket-Fälle', () => {
    expect(isPackageCase(pkgCase())).toBe(true)
    expect(isPackageCase(createCase({ title: 'eigen' }))).toBe(false)
  })

  it('verwirft Inhaltsänderungen (Titel, Felder, Bilder samt Markierungen)', () => {
    const p = pkgCase()
    const prev = snap([p])
    for (const patch of [
      { title: 'geändert' },
      { fields: { n: 'geändert' } },
      { items: [] },
      { items: [{ ...p.items[0], annotations: [{ id: 'x', type: 'circle' as const, color: 'red' as const, x: 0, y: 0, w: 1, h: 1 }] }] },
      { origin: { kind: 'own' as const } },
    ]) {
      const { snapshot, blocked } = protectPackageCases(prev, edit(prev, p.id, patch as Partial<Case>))
      expect(blocked).toBe(1)
      expect(snapshot.cases[0]).toEqual(p)
    }
  })

  it('lässt Tags zu — auch über Kategorie-Operationen', () => {
    const p = pkgCase()
    const prev = snap([p], {
      tagGroups: [{ id: 'g', name: 'G', colorHex: '#000', required: false, values: ['A'], order: 0 }],
    })
    const renamed = protectPackageCases(prev, renameValue(prev, 'g', 'A', 'B'))
    expect(renamed.blocked).toBe(0)
    expect(renamed.snapshot.cases[0].groupValues).toEqual({ g: ['B'] })
    const removed = protectPackageCases(prev, deleteGroup(prev, 'g'))
    expect(removed.snapshot.cases[0].groupValues).toEqual({})
  })

  it('bei gemischter Änderung bleiben nur die Tags übrig', () => {
    const p = pkgCase()
    const prev = snap([p])
    const { snapshot, blocked } = protectPackageCases(
      prev,
      edit(prev, p.id, { title: 'neu', freeTags: ['eigenes'] }),
    )
    expect(blocked).toBe(1)
    expect(snapshot.cases[0].title).toBe('Paket')
    expect(snapshot.cases[0].freeTags).toEqual(['eigenes'])
  })

  it('erlaubt Löschen und Hinzufügen, eigene Fälle bleiben frei änderbar', () => {
    const p = pkgCase()
    const own = createCase({ title: 'eigen' })
    const prev = snap([p, own])
    const deleted = protectPackageCases(prev, { ...prev, cases: [own] })
    expect(deleted.snapshot.cases).toEqual([own])
    const ownEdit = protectPackageCases(prev, edit(prev, own.id, { title: 'neu' }))
    expect(ownEdit.blocked).toBe(0)
    expect(ownEdit.snapshot.cases[1].title).toBe('neu')
  })

  it('gibt bei unveränderten Fällen denselben Stand zurück', () => {
    const prev = snap([pkgCase()])
    const next = { ...prev, tagGroups: [] }
    expect(protectPackageCases(prev, next).snapshot).toBe(next)
  })
})

describe('Lernstand-Bereinigung', () => {
  it('entfernt Lernstände gelöschter Fälle und behält die übrigen', () => {
    const a = createCase({ title: 'a' })
    const s = snap([a], {
      learning: { [a.id]: { reviews: [{ at: 1, result: 3 }] }, weg: { reviews: [] } },
    })
    expect(Object.keys(pruneOrphans(s).learning)).toEqual([a.id])
  })

  it('ändert nichts, wenn alles passt', () => {
    const a = createCase({ title: 'a' })
    const s = snap([a], { learning: { [a.id]: { reviews: [] } } })
    expect(pruneOrphans(s)).toBe(s)
  })
})

describe('Globales Rückgängig behält den Lernstand', () => {
  const a = createCase({ title: 'a' })
  const b = createCase({ title: 'b' })
  const old = { reviews: [{ at: 1, result: 1 as const }] }
  const fresh = { reviews: [{ at: 1, result: 1 as const }, { at: 2, result: 3 as const }] }

  it('Lernfortschritt nach der rückgängig gemachten Änderung bleibt erhalten', () => {
    const before = snap([a, b], { learning: { [a.id]: old } })
    const current = snap([{ ...a, title: 'geändert' }, b], {
      learning: { [a.id]: fresh, [b.id]: { reviews: [] } },
      settings: { ...before.settings, theme: 'dark' },
    })
    const r = restoreForUndo(before, current, false)
    expect(r.cases[0].title).toBe('a')
    expect(r.learning).toEqual({ [a.id]: fresh, [b.id]: { reviews: [] } })
    expect(r.settings.theme).toBe('dark')
  })

  it('ein wiederhergestellter Fall bekommt seinen Lernstand zurück; entfernte Fälle verlieren ihn', () => {
    const withB = snap([a, b], { learning: { [b.id]: old } })
    const withoutB = snap([a], { learning: { [a.id]: fresh } })
    expect(restoreForUndo(withB, withoutB, false).learning).toEqual({ [a.id]: fresh, [b.id]: old })
    expect(restoreForUndo(withoutB, withB, false).learning).toEqual({ [a.id]: fresh })
  })

  it('ganzer Stand (Sicherung laden) wird exakt zurückgenommen', () => {
    const before = snap([a], { learning: { [a.id]: old } })
    const current = snap([a], { learning: { [a.id]: fresh } })
    expect(restoreForUndo(before, current, true).learning).toEqual({ [a.id]: old })
  })
})

describe('Eigene Notizen ohne Fall', () => {
  it('werden wie der Lernstand entfernt', () => {
    const a = createCase({ title: 'a' })
    const s = snap([a], {
      personalNotes: { [a.id]: { text: 'bleibt', updated: 1 }, weg: { text: 'x', updated: 1 } },
    })
    expect(pruneOrphans(s).personalNotes).toEqual({ [a.id]: { text: 'bleibt', updated: 1 } })
  })

  it('globales Rückgängig nimmt eine Notizänderung zurück', () => {
    const a = createCase({ title: 'a' })
    const before = snap([a], { personalNotes: { [a.id]: { text: 'alt', updated: 1 } } })
    const current = snap([a], { personalNotes: { [a.id]: { text: 'neu', updated: 2 } } })
    expect(restoreForUndo(before, current, false).personalNotes[a.id].text).toBe('alt')
  })
})

describe('Gelöschte Paket-Fälle merken', () => {
  const info = {
    id: 'p',
    name: 'P',
    kind: 'cases' as const,
    version: '1.0',
    author: '',
    description: '',
    license: '',
    createdAt: 0,
    installedAt: 0,
    excludedSourceIds: [],
  }
  const c1 = { ...createCase({ title: '1', origin: PKG }), id: 'pkg:p:s1' }
  const c2 = {
    ...createCase({ title: '2', origin: { ...PKG, sourceId: 's2' } }),
    id: 'pkg:p:s2',
  }
  const own = createCase({ title: 'eigen' })

  it('vermerkt die Quell-ID im Paket', () => {
    const prev = snap([c1, c2, own], { packages: [info] })
    const next = trackDeletedPackageCases(prev, { ...prev, cases: [c2] })
    expect(next.packages[0].excludedSourceIds).toEqual(['s1'])
  })

  it('ändert nichts ohne gelöschte Paket-Fälle oder bei schon vermerkter Quelle', () => {
    const prev = snap([c1, own], { packages: [{ ...info, excludedSourceIds: ['s1'] }] })
    const ownGone = { ...prev, cases: [c1] }
    expect(trackDeletedPackageCases(prev, ownGone)).toBe(ownGone)
    const again = { ...prev, cases: [own] }
    expect(trackDeletedPackageCases(prev, again)).toBe(again)
  })

  it('lässt deinstallierte Pakete in Ruhe', () => {
    const prev = snap([c1, own], { packages: [info] })
    const next = { ...prev, cases: [own], packages: [] }
    expect(trackDeletedPackageCases(prev, next)).toBe(next)
  })
})

describe('Globales Rückgängig behält selbst erstellte Pakete', () => {
  it('dreht die Liste nicht zurück (sonst neue Paket-ID bei der nächsten Version)', () => {
    const a = createCase({ title: 'a' })
    const meta = {
      id: 'p',
      name: 'P',
      kind: 'cases' as const,
      version: '1.0',
      author: '',
      description: '',
      license: 'x',
      createdAt: 1,
    }
    const before = snap([a])
    const current = snap([{ ...a, title: 'b' }], { authoredPackages: [meta] })
    expect(restoreForUndo(before, current, false).authoredPackages).toEqual([meta])
  })
})
