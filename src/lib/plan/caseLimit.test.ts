import { describe, expect, it } from 'vitest'
import type { Case } from '@/lib/types'
import { createCase } from '@/lib/case'
import { createEmptySnapshot, type Snapshot } from '@/lib/persistence/format'
import { WELCOME_NOTE_ID } from '@/lib/seed'
import { enforceCaseLimit } from './caseLimit'

function snap(cases: Case[]): Snapshot {
  return { ...createEmptySnapshot(), cases }
}
const own = (n: number) => Array.from({ length: n }, (_, i) => createCase({ title: `F${i}` }))
const pkg = () =>
  createCase({
    title: 'P',
    origin: { kind: 'package', packageId: 'p', packageVersion: '1.0', sourceId: 's' },
  })
const add = (s: Snapshot, ...cs: Case[]): Snapshot => ({ ...s, cases: [...cs, ...s.cases] })
const edit = (s: Snapshot, id: string, patch: Partial<Case>): Snapshot => ({
  ...s,
  cases: s.cases.map((c) => (c.id === id ? { ...c, ...patch, updated: c.updated + 1 } : c)),
})

describe('Fall-Grenze', () => {
  it('ohne Grenze: alles erlaubt', () => {
    const prev = snap(own(60))
    const next = add(prev, ...own(5))
    expect(enforceCaseLimit(prev, next, null)).toEqual({ snapshot: next, blocked: null })
  })

  it('bis zur Grenze anlegen, darüber nicht — ganze Änderung verworfen', () => {
    const prev = snap(own(48))
    const zwei = add(prev, ...own(2))
    expect(enforceCaseLimit(prev, zwei, 50).blocked).toBeNull()
    const drei = add(prev, ...own(3))
    const r = enforceCaseLimit(prev, drei, 50)
    expect(r.blocked).toBe('add')
    expect(r.snapshot).toBe(prev)
  })

  it('Paket-Fälle und der Willkommens-Fall zählen nicht', () => {
    const prev = snap(own(50))
    expect(enforceCaseLimit(prev, add(prev, pkg()), 50).blocked).toBeNull()
    const welcome = { ...createCase({ title: 'W' }), id: WELCOME_NOTE_ID }
    expect(enforceCaseLimit(prev, add(prev, welcome), 50).blocked).toBeNull()
  })

  it('an der Grenze: Bearbeiten erlaubt', () => {
    const prev = snap(own(50))
    const id = prev.cases[0].id
    const next = edit(prev, id, { title: 'neu' })
    expect(enforceCaseLimit(prev, next, 50)).toEqual({ snapshot: next, blocked: null })
  })

  it('über der Grenze: Inhalt gesperrt, Tags erlaubt', () => {
    const prev = snap(own(51))
    const id = prev.cases[0].id
    const titel = enforceCaseLimit(prev, edit(prev, id, { title: 'neu' }), 50)
    expect(titel.blocked).toBe('edit')
    expect(titel.snapshot.cases[0].title).toBe(prev.cases[0].title)

    const tags = edit(prev, id, { freeTags: ['x'], groupValues: { g: ['A'] } })
    expect(enforceCaseLimit(prev, tags, 50)).toEqual({ snapshot: tags, blocked: null })
  })

  it('über der Grenze: Inhalt ändern + löschen in einem Schritt wird ganz verworfen', () => {
    const prev = snap(own(52))
    const [keep, drop] = prev.cases
    const merged = edit({ ...prev, cases: prev.cases.filter((c) => c !== drop) }, keep.id, {
      title: 'zusammengeführt',
    })
    const r = enforceCaseLimit(prev, merged, 50)
    expect(r.blocked).toBe('edit')
    expect(r.snapshot).toBe(prev)
  })

  it('über der Grenze: Löschen erlaubt, danach wieder bearbeitbar', () => {
    const prev = snap(own(52))
    const weniger = { ...prev, cases: prev.cases.slice(2) }
    expect(enforceCaseLimit(prev, weniger, 50).blocked).toBeNull()
    const id = weniger.cases[0].id
    expect(enforceCaseLimit(weniger, edit(weniger, id, { title: 'neu' }), 50).blocked).toBeNull()
  })

  it('über der Grenze: Ersetzen (gleiche Zahl) erhöht nichts, bleibt aber ohne neuen Inhalt möglich', () => {
    const prev = snap(own(51))
    const tausch = { ...prev, cases: [...prev.cases.slice(1), ...own(1)] }
    expect(enforceCaseLimit(prev, tausch, 50).blocked).toBeNull()
  })

  it('Lernstand, Einstellungen und eigene Notizen bleiben frei', () => {
    const prev = snap(own(51))
    const next: Snapshot = {
      ...prev,
      personalNotes: { [prev.cases[0].id]: { text: 'n', updated: 1 } },
      settings: { ...prev.settings, theme: 'dark' },
    }
    expect(enforceCaseLimit(prev, next, 50)).toEqual({ snapshot: next, blocked: null })
  })
})

describe('Ohne Konto (Grenze 0)', () => {
  it('kein eigener Fall anlegbar; Paket-Fälle und Willkommens-Fall bleiben ohne Wirkung', () => {
    const prev = snap([])
    expect(enforceCaseLimit(prev, add(prev, ...own(1)), 0)).toEqual({ snapshot: prev, blocked: 'add' })
    expect(enforceCaseLimit(prev, add(prev, pkg()), 0).blocked).toBeNull()
  })

  it('Willkommens-Notiz bleibt bearbeitbar, auch mit vorhandenen eigenen Fällen', () => {
    const welcome = { ...createCase({ title: 'W' }), id: WELCOME_NOTE_ID }
    const leer = snap([welcome])
    expect(enforceCaseLimit(leer, edit(leer, WELCOME_NOTE_ID, { title: 'neu' }), 0).blocked).toBeNull()
    const mitFaellen = snap([welcome, ...own(2)])
    expect(
      enforceCaseLimit(mitFaellen, edit(mitFaellen, WELCOME_NOTE_ID, { title: 'neu' }), 0).blocked,
    ).toBeNull()
  })

  it('vorhandene eigene Fälle (z. B. aus einer Sicherung): nur lesen, Löschen und Tags erlaubt', () => {
    const prev = snap(own(3))
    const id = prev.cases[0].id
    expect(enforceCaseLimit(prev, edit(prev, id, { title: 'neu' }), 0).blocked).toBe('edit')
    const tags = edit(prev, id, { freeTags: ['x'] })
    expect(enforceCaseLimit(prev, tags, 0).blocked).toBeNull()
    const weniger = { ...prev, cases: prev.cases.slice(1) }
    expect(enforceCaseLimit(prev, weniger, 0).blocked).toBeNull()
  })
})
