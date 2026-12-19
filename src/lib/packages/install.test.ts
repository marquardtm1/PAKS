import { describe, expect, it } from 'vitest'
import type { Case, FieldDef, PackageMeta, TagGroup } from '@/lib/types'
import { createCase } from '@/lib/case'
import { createEmptySnapshot, type Snapshot } from '@/lib/persistence/format'
import { pruneOrphans, protectPackageCases, restoreForUndo, trackDeletedPackageCases } from '@/lib/integrity'
import { createPackage, type PackageFile } from './packageFile'
import { packageCaseId } from './ids'
import { applyInstall, applyUninstall, planInstall, planUninstall } from './install'

const NOW = 1_000

const meta = (version: string, extra: Partial<PackageMeta> = {}): PackageMeta => ({
  id: 'pk',
  name: 'Paket',
  kind: 'cases',
  version,
  author: 'A',
  description: '',
  license: 'Eigenes Material, alle Rechte vorbehalten',
  createdAt: 0,
  ...extra,
})

const field = (id: string, name: string, extra: Partial<FieldDef> = {}): FieldDef => ({
  id,
  name,
  order: 0,
  multiline: true,
  hidden: false,
  private: false,
  ...extra,
})

const group = (id: string, name: string, values: string[], order = 0): TagGroup => ({
  id,
  name,
  colorHex: '#123456',
  required: false,
  values,
  order,
})

/** Autor-Seite: Fälle mit fester ID → Paketdatei. */
function authorFile(version: string, cases: Case[], extra: Partial<PackageFile> = {}): PackageFile {
  const { file } = createPackage(meta(version), {
    cases,
    fieldDefs: extra.fieldDefs ?? [field('field-description', 'Beschreibung'), field('f-grad', 'Grad', { practiceRole: 'question' })],
    tagGroups: extra.tagGroups ?? [group('ag', 'region', ['Gehirn', 'Spinal'])],
  })
  return file
}

const src = (id: string, title: string, extra: Partial<Case> = {}): Case => ({
  ...createCase({ title, groupValues: { ag: ['Gehirn'] }, freeTags: ['paket'], ...extra }),
  id,
})

/** Nutzer-Seite: eigener Bestand mit vorhandener Kategorie „Region". */
function userSnapshot(): Snapshot {
  return {
    ...createEmptySnapshot(),
    fieldDefs: [field('field-description', 'Mein Text', { hidden: true })],
    tagGroups: [group('mine', 'Region', ['Kopf/Hals'])],
    cases: [createCase({ title: 'Eigener Fall' })],
  }
}

describe('Installieren', () => {
  const file = authorFile('1.0', [src('s1', 'Eins'), src('s2', 'Zwei')])

  it('legt Paket-Fälle mit fester ID und Herkunft an', () => {
    const s = applyInstall(userSnapshot(), file, NOW)
    const c = s.cases.find((x) => x.id === packageCaseId('pk', 's1'))!
    expect(c.origin).toEqual({ kind: 'package', packageId: 'pk', packageVersion: '1.0', sourceId: 's1' })
    expect(s.cases).toHaveLength(3)
    expect(s.packages[0]).toMatchObject({ id: 'pk', version: '1.0', installedAt: NOW, excludedSourceIds: [] })
    expect(s.packages[0].updatedAt).toBeUndefined()
  })

  it('Felder über die ID: vorhandene bleiben wie eingestellt, fehlende kommen dazu (mit Rolle)', () => {
    const s = applyInstall(userSnapshot(), file, NOW)
    expect(s.fieldDefs.find((d) => d.id === 'field-description')).toMatchObject({ name: 'Mein Text', hidden: true })
    expect(s.fieldDefs.find((d) => d.id === 'f-grad')).toMatchObject({ name: 'Grad', practiceRole: 'question', order: 1 })
  })

  it('Kategorien über den Namen: Werte ergänzt, Zuordnungen auf die eigene Gruppe umgeschrieben', () => {
    const plan = planInstall(userSnapshot(), file)
    expect(plan).toMatchObject({ mode: 'install', newGroups: [], newFields: ['Grad'] })
    expect(plan.extendedGroups).toEqual([{ name: 'Region', values: ['Gehirn', 'Spinal'] }])
    const s = applyInstall(userSnapshot(), file, NOW)
    expect(s.tagGroups).toHaveLength(1)
    expect(s.tagGroups[0].values).toEqual(['Kopf/Hals', 'Gehirn', 'Spinal'])
    expect(s.cases[1].groupValues).toEqual({ mine: ['Gehirn'] })
    expect(s.cases[1].freeTags).toEqual(['paket'])
  })

  it('unbekannte Kategorie wird angelegt (ID-Kollision aufgelöst)', () => {
    const user = { ...userSnapshot(), tagGroups: [group('ag', 'Anderes', [])] }
    const s = applyInstall(user, file, NOW)
    expect(s.tagGroups.map((g) => [g.id, g.name])).toEqual([
      ['ag', 'Anderes'],
      ['ag-2', 'region'],
    ])
    expect(s.cases[1].groupValues).toEqual({ 'ag-2': ['Gehirn'] })
  })

  it('Vorlage ohne Fälle bringt nur Felder und Kategorien', () => {
    const { file: tpl } = createPackage(meta('1.0', { kind: 'template' }), {
      cases: [src('s1', 'Eins')],
      fieldDefs: [field('f-x', 'Befund')],
      tagGroups: [group('g', 'Ätiologie', ['entzündlich'])],
    })
    const s = applyInstall(createEmptySnapshot(), tpl, NOW)
    expect(s.cases).toEqual([])
    expect(s.fieldDefs.map((d) => d.name)).toEqual(['Befund'])
    expect(s.tagGroups.map((g) => g.name)).toEqual(['Ätiologie'])
    expect(s.packages).toHaveLength(1)
  })

  it('erkennt das eigene Paket (Dubletten-Warnung)', () => {
    const user = { ...userSnapshot(), authoredPackages: [meta('1.0')] }
    expect(planInstall(user, file).ownPackage).toBe(true)
  })

  it('installierte Fälle sind danach schreibgeschützt, Tags änderbar', () => {
    const s = applyInstall(userSnapshot(), file, NOW)
    const id = packageCaseId('pk', 's1')
    const edited = {
      ...s,
      cases: s.cases.map((c) => (c.id === id ? { ...c, title: 'geändert', freeTags: ['meins'] } : c)),
    }
    const r = protectPackageCases(s, edited)
    const c = r.snapshot.cases.find((x) => x.id === id)!
    expect(c.title).toBe('Eins')
    expect(r.blocked).toBe(1)
    const tagOnly = {
      ...s,
      cases: s.cases.map((x) => (x.id === id ? { ...x, freeTags: ['meins'] } : x)),
    }
    expect(protectPackageCases(s, tagOnly).snapshot.cases.find((x) => x.id === id)!.freeTags).toEqual(['meins'])
  })
})

describe('Aktualisieren', () => {
  const v1 = authorFile('1.0', [src('s1', 'Eins'), src('s2', 'Zwei'), src('s3', 'Drei')])
  const v2 = authorFile('1.1', [
    src('s1', 'Eins (überarbeitet)', { groupValues: { ag: ['Spinal'] } }),
    src('s2', 'Zwei'),
    src('s4', 'Vier'),
  ])
  const id = (s: string) => packageCaseId('pk', s)

  function installedWithUserData(): Snapshot {
    const s = applyInstall(userSnapshot(), v1, NOW)
    return {
      ...s,
      cases: s.cases.map((c) => (c.id === id('s1') ? { ...c, groupValues: { mine: ['Kopf/Hals'] }, freeTags: [] } : c)),
      learning: {
        [id('s1')]: { reviews: [{ at: 1, result: 3 }], due: 5 },
        [id('s3')]: { reviews: [{ at: 1, result: 1 }] },
      },
      personalNotes: { [id('s1')]: { text: 'Merke', updated: 1 }, [id('s3')]: { text: 'weg', updated: 1 } },
    }
  }

  it('Vorschau: neu, geändert, unverändert, entfallen (mit Lernstand/Notiz)', () => {
    const plan = planInstall(installedWithUserData(), v2)
    expect(plan.mode).toBe('update')
    expect(plan.added.map((c) => c.title)).toEqual(['Vier'])
    expect(plan.changed.map((c) => c.title)).toEqual(['Eins (überarbeitet)'])
    expect(plan.unchanged.map((c) => c.title)).toEqual(['Zwei'])
    expect(plan.removed).toEqual([{ id: id('s3'), title: 'Drei', hasLearning: true, hasNote: true }])
  })

  it('Inhalt neu, eigene Tags + Lernstand + eigene Notiz bleiben; Entfallenes ist weg', () => {
    const s = applyInstall(installedWithUserData(), v2, NOW + 1)
    const c1 = s.cases.find((c) => c.id === id('s1'))!
    expect(c1.title).toBe('Eins (überarbeitet)')
    expect(c1.groupValues).toEqual({ mine: ['Kopf/Hals'] }) // nicht die neuen Paket-Tags
    expect(c1.freeTags).toEqual([])
    expect(c1.origin).toMatchObject({ packageVersion: '1.1' })
    expect(s.learning[id('s1')]).toEqual({ reviews: [{ at: 1, result: 3 }], due: 5 })
    expect(s.personalNotes[id('s1')].text).toBe('Merke')
    expect(s.cases.some((c) => c.id === id('s3'))).toBe(false)
    expect(s.learning[id('s3')]).toBeUndefined()
    expect(s.personalNotes[id('s3')]).toBeUndefined()
    expect(s.cases.find((c) => c.id === id('s4'))!.groupValues).toEqual({ mine: ['Gehirn'] })
    expect(s.packages[0]).toMatchObject({ version: '1.1', installedAt: NOW, updatedAt: NOW + 1 })
    expect(s.cases[0].title).toBe('Eigener Fall') // eigene Fälle unberührt
  })

  it('vom Nutzer gelöschte Fälle kommen nicht zurück — außer auf Wunsch', () => {
    const before = installedWithUserData()
    const after = trackDeletedPackageCases(before, {
      ...before,
      cases: before.cases.filter((c) => c.id !== id('s2')),
    })
    const deleted = pruneOrphans(after)
    expect(deleted.packages[0].excludedSourceIds).toEqual(['s2'])

    const plan = planInstall(deleted, v2)
    expect(plan.skipped.map((c) => c.title)).toEqual(['Zwei'])
    const s = applyInstall(deleted, v2, NOW)
    expect(s.cases.some((c) => c.id === id('s2'))).toBe(false)
    expect(s.packages[0].excludedSourceIds).toEqual(['s2'])

    const restored = applyInstall(deleted, v2, NOW, { restoreExcluded: true })
    expect(restored.cases.some((c) => c.id === id('s2'))).toBe(true)
    expect(restored.packages[0].excludedSourceIds).toEqual([])
  })

  it('vermerkte Quellen, die es im Paket nicht mehr gibt, werden vergessen', () => {
    const s0 = installedWithUserData()
    const s = { ...s0, packages: [{ ...s0.packages[0], excludedSourceIds: ['s3', 'weg'] }] }
    expect(applyInstall(s, v2, NOW).packages[0].excludedSourceIds).toEqual([])
  })

  it('„Nutzung in Vorträgen erlaubt“ folgt der installierten Version', () => {
    const allowed = { ...v1, meta: { ...v1.meta, presentationUse: true } }
    const s = applyInstall(userSnapshot(), allowed, NOW)
    expect(s.packages[0].presentationUse).toBe(true)
    const updated = applyInstall(s, v2, NOW + 1)
    expect(updated.packages[0].presentationUse).toBeUndefined()
  })

  it('gleiche Version und Rückstufung werden erkannt', () => {
    const s = applyInstall(userSnapshot(), v2, NOW)
    expect(planInstall(s, v2).mode).toBe('same')
    expect(planInstall(s, v1).mode).toBe('downgrade')
  })

  it('erneutes Installieren derselben Version ändert keine Inhalte', () => {
    const s = applyInstall(userSnapshot(), v1, NOW)
    const again = applyInstall(s, v1, NOW + 5)
    expect(again.cases).toEqual(s.cases)
    expect(planInstall(s, v1).unchanged).toHaveLength(3)
  })
})

describe('Deinstallieren', () => {
  it('entfernt Fälle samt Lernstand und Notiz; Felder, Kategorien und eigene Fälle bleiben', () => {
    const file = authorFile('1.0', [src('s1', 'Eins'), src('s2', 'Zwei')])
    const installed = applyInstall(userSnapshot(), file, NOW)
    const s: Snapshot = {
      ...installed,
      learning: { [packageCaseId('pk', 's1')]: { reviews: [{ at: 1, result: 3 }] } },
      personalNotes: { [packageCaseId('pk', 's2')]: { text: 'x', updated: 1 } },
    }
    expect(planUninstall(s, 'pk')).toEqual({ cases: 2, withLearning: 1, withNotes: 1 })
    const out = applyUninstall(s, 'pk')
    expect(out.cases.map((c) => c.title)).toEqual(['Eigener Fall'])
    expect(out.packages).toEqual([])
    expect(out.learning).toEqual({})
    expect(out.personalNotes).toEqual({})
    expect(out.fieldDefs).toEqual(installed.fieldDefs)
    expect(out.tagGroups).toEqual(installed.tagGroups)
    // Deinstallieren vermerkt nichts (Paket ist weg)
    expect(trackDeletedPackageCases(s, out)).toBe(out)
  })
})

describe('Lösungsmarkierungen wandern mit', () => {
  it('bleiben nach Installation erhalten', () => {
    const withSolution = src('s1', 'Befund', {
      items: [
        {
          id: 'i',
          kind: 'image',
          media: 'a'.repeat(64),
          mime: 'image/png',
          annotations: [{ id: 'a', type: 'circle', color: 'red', x: 0.2, y: 0.2, w: 0.1, h: 0.1, solution: true }],
        },
      ],
    })
    const s = applyInstall(userSnapshot(), authorFile('1.0', [withSolution]), NOW)
    const c = s.cases.find((x) => x.id === packageCaseId('pk', 's1'))!
    expect(c.items[0].annotations?.[0]).toMatchObject({ solution: true })
  })
})

describe('Rückgängig einer Paket-Operation (nicht als fremder Stand)', () => {
  const file = authorFile('1.0', [src('s1', 'Eins')])
  const review = { reviews: [{ at: 2, result: 3 }], due: 9 } as unknown as Snapshot['learning'][string]

  it('Installieren rückgängig: inzwischen Geübtes und erstellte Pakete bleiben', () => {
    const before = userSnapshot()
    const own = before.cases[0].id
    const pkgId = packageCaseId('pk', 's1')
    const installed = applyInstall(before, file, NOW)
    // Danach geübt (ohne Rückgängig-Schritt) und ein Paket erstellt.
    const current: Snapshot = {
      ...installed,
      learning: { [own]: review, [pkgId]: review },
      authoredPackages: [meta('1.0', { id: 'mine' })],
    }
    const undone = restoreForUndo(before, current, false)
    expect(undone.cases.some((c) => c.id === pkgId)).toBe(false)
    expect(undone.learning).toEqual({ [own]: review })
    expect(undone.authoredPackages).toEqual([meta('1.0', { id: 'mine' })])
  })

  it('Deinstallieren rückgängig: Paket-Fälle kommen mit ihrem Lernstand zurück', () => {
    const pkgId = packageCaseId('pk', 's1')
    const installed: Snapshot = { ...applyInstall(userSnapshot(), file, NOW), learning: { [pkgId]: review } }
    const removed = applyUninstall(installed, 'pk')
    const undone = restoreForUndo(installed, removed, false)
    expect(undone.cases.some((c) => c.id === pkgId)).toBe(true)
    expect(undone.learning[pkgId]).toEqual(review)
  })
})
