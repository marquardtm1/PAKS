import { describe, expect, it } from 'vitest'
import type { FieldDef } from './types'
import { createCase } from './case'
import { stripForSharing } from './sharing'

const def = (id: string, extra: Partial<FieldDef> = {}): FieldDef => ({
  id,
  name: id,
  order: 0,
  multiline: true,
  hidden: false,
  private: false,
  ...extra,
})

describe('stripForSharing', () => {
  const fieldDefs = [def('public'), def('secret', { private: true }), def('hidden', { hidden: true })]
  const c = createCase({
    title: 'T',
    fields: { public: 'darf raus', secret: 'Patientenbezug', hidden: 'ausgeblendet', orphan: 'unbekannt' },
  })

  it('entfernt private Felder samt Werten und verwaiste Werte', () => {
    const out = stripForSharing({ cases: [c], fieldDefs })
    expect(out.fieldDefs.map((d) => d.id)).toEqual(['public', 'hidden'])
    expect(out.cases[0].fields).toEqual({ public: 'darf raus', hidden: 'ausgeblendet' })
    expect(JSON.stringify(out)).not.toContain('Patientenbezug')
  })

  it('verändert die Eingabe nicht', () => {
    const before = JSON.stringify({ c, fieldDefs })
    stripForSharing({ cases: [c], fieldDefs })
    expect(JSON.stringify({ c, fieldDefs })).toBe(before)
  })

  it('übernimmt alles andere am Fall unverändert', () => {
    const out = stripForSharing({ cases: [c], fieldDefs })
    const { fields: _f, ...rest } = out.cases[0]
    const { fields: _g, ...orig } = c
    expect(rest).toEqual(orig)
  })
})
