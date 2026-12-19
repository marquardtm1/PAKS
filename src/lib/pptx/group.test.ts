import { describe, expect, it } from 'vitest'
import type { FieldDef } from '@/lib/types'
import { DESCRIPTION_FIELD_ID, NOTES_FIELD_ID } from '@/lib/fields'
import type { PptxImage, PptxSlide } from './read'
import { frequentImagePaths, groupsFromJoins, initialJoins, isEmptySlide, sameTitle, titleKey } from './group'
import { buildDraft, buildDrafts, defaultFieldChoice, type FieldChoice } from './toCases'
import { looksSensitive } from './sensitive'

const img = (path: string, extra: Partial<PptxImage> = {}): PptxImage => ({
  path,
  mime: 'image/png',
  quarterTurns: 0,
  freeRotation: false,
  flipH: false,
  flipV: false,
  box: { x: 0, y: 0, w: 1, h: 1 },
  ...extra,
})
const slide = (number: number, s: Partial<PptxSlide> = {}): PptxSlide => ({
  number,
  hidden: false,
  title: '',
  texts: [],
  notes: '',
  images: [],
  videos: [],
  skippedImages: 0,
  linkedMedia: 0,
  audio: 0,
  unsupportedVideos: 0,
  ...s,
})
const CHOICE: FieldChoice = {
  textField: DESCRIPTION_FIELD_ID,
  notesField: NOTES_FIELD_ID,
  questionField: 'q',
  answerField: DESCRIPTION_FIELD_ID,
}
const fallback = (n: number[]) => `Datei – Folie ${n.join('–')}`

describe('Folien zusammenfassen (#44)', () => {
  it('leere Folien', () => {
    expect(isEmptySlide(slide(1))).toBe(true)
    expect(isEmptySlide(slide(1, { notes: 'x' }))).toBe(false)
  })

  it('Titelvergleich ohne Fortsetzungs-Zusätze', () => {
    expect(titleKey('Fall 3 (Forts.)')).toBe('fall 3')
    expect(titleKey('Fall 3 – cont.')).toBe('fall 3')
    expect(titleKey('Fall 3 (2)')).toBe('fall 3')
    expect(titleKey('Fall 3 2/3')).toBe('fall 3')
    expect(titleKey('Fall 4')).toBe('fall 4')
  })

  it('gleicher Titel auch mit Zusatz nach dem Doppelpunkt', () => {
    expect(sameTitle('Fall 1: Glioblastom', 'Fall 1 (Forts.)')).toBe(true)
    expect(sameTitle('Fall 1 – Glioblastom', 'Fall 1')).toBe(true)
    expect(sameTitle('Glioblastom: A', 'Glioblastom: B')).toBe(false)
    expect(sameTitle('Fall 1', 'Fall 10')).toBe(false)
    expect(sameTitle('', '')).toBe(false)
  })

  it('Anfangszustand je Art und Gruppen daraus', () => {
    const s = [slide(1, { title: 'Fall 1' }), slide(2, { title: 'Fall 1 (Forts.)' }), slide(3, { title: 'Fall 2' }), slide(4)]
    expect(initialJoins(s, 'single')).toEqual([false, false, false])
    expect(initialJoins(s, 'sameTitle')).toEqual([true, false, false])
    expect(initialJoins(s, 'pairs')).toEqual([true, false, true])
    expect(groupsFromJoins(4, [true, false, true])).toEqual([[0, 1], [2, 3]])
    expect(groupsFromJoins(3, [false, true])).toEqual([[0], [1, 2]])
  })

  it('häufige Bilder (Logo)', () => {
    const logo = img('ppt/media/logo.png')
    const s = [1, 2, 3, 4].map((n) => slide(n, { images: [logo, img(`ppt/media/b${n}.png`)] }))
    expect([...frequentImagePaths(s)]).toEqual(['ppt/media/logo.png'])
    expect(frequentImagePaths(s.slice(0, 2)).size).toBe(0)
  })
})

describe('Fall-Entwürfe (#44)', () => {
  it('eine Folie: Titel, Text, Notizen, Bilder', () => {
    const d = buildDraft(
      [slide(4, { title: 'Glioblastom', texts: ['• Rand-KM', 'T2 hyper'], notes: 'Merke', images: [img('a.png'), img('b.png')] })],
      'single',
      CHOICE,
      fallback,
    )
    expect(d).toMatchObject({ key: '4-4', title: 'Glioblastom', titleFallback: false, textOnly: false, sensitive: false })
    expect(d.fields).toEqual({ [DESCRIPTION_FIELD_ID]: '• Rand-KM\n\nT2 hyper', [NOTES_FIELD_ID]: 'Merke' })
    expect(d.images.map((i) => i.key)).toEqual(['4:0', '4:1'])
  })

  it('ohne Titel: erste Textzeile, sonst Ersatztitel', () => {
    const d = buildDraft([slide(2, { texts: ['• Meningeom\nduraständig'] })], 'single', CHOICE, fallback)
    expect(d.title).toBe('Meningeom')
    expect(d.fields[DESCRIPTION_FIELD_ID]).toBe('duraständig')
    expect(d.textOnly).toBe(true)
    const e = buildDraft([slide(5, { images: [img('a.png')] })], 'single', CHOICE, fallback)
    expect(e).toMatchObject({ title: 'Datei – Folie 5', titleFallback: true })
    expect(e.fields).toEqual({})
  })

  it('mehrere Folien: gleiche Bilder einmal, abweichende Titel als Zeile', () => {
    const d = buildDraft(
      [
        slide(1, { title: 'Fall 3', texts: ['CT'], images: [img('a.png'), img('b.png', { crop: { l: 0.1, t: 0, r: 0, b: 0 } })] }),
        slide(2, { title: 'Fall 3 (Forts.)', texts: ['MRT'], images: [img('a.png'), img('b.png')] }),
      ],
      'sameTitle',
      CHOICE,
      fallback,
    )
    expect(d.key).toBe('1-2')
    expect(d.images.map((i) => i.key)).toEqual(['1:0', '1:1', '2:1'])
    expect(d.fields[DESCRIPTION_FIELD_ID]).toBe('CT\n\nMRT')
  })

  it('Folienpaare: Titel aus der Antwort, Frage- und Antwortfeld, doppelte Bilder weg', () => {
    const d = buildDraft(
      [
        slide(7, { title: 'Fall 12', texts: ['45 J., Kopfschmerz'], images: [img('x.png')], notes: 'Frage-Notiz' }),
        slide(8, { title: 'SAB', texts: ['Blut basal'], images: [img('x.png'), img('y.png')] }),
      ],
      'pairs',
      CHOICE,
      fallback,
    )
    expect(d.title).toBe('SAB')
    expect(d.fields).toEqual({
      q: 'Fall 12\n\n45 J., Kopfschmerz',
      [DESCRIPTION_FIELD_ID]: 'Blut basal',
      [NOTES_FIELD_ID]: 'Frage-Notiz',
    })
    expect(d.images.map((i) => i.key)).toEqual(['7:0', '8:1'])
  })

  it('Folienpaare: einzelne Folie wie bei „Je Folie ein Fall“; gleiche Felder werden zusammengefügt', () => {
    const one = buildDraft([slide(9, { title: 'A', texts: ['t'] })], 'pairs', CHOICE, fallback)
    expect(one.fields).toEqual({ [DESCRIPTION_FIELD_ID]: 't' })
    const same = { ...CHOICE, questionField: DESCRIPTION_FIELD_ID }
    const d = buildDraft([slide(1, { texts: ['Frage'] }), slide(2, { title: 'B', texts: ['Antwort'] })], 'pairs', same, fallback)
    expect(d.fields[DESCRIPTION_FIELD_ID]).toBe('Frage\n\nAntwort')
  })

  it('Feld „nicht übernehmen“ und Zähler', () => {
    const d = buildDraft(
      [slide(1, { title: 'A', texts: ['x'], notes: 'n', hidden: true, skippedImages: 2, images: [img('a.png', { freeRotation: true })] })],
      'single',
      { ...CHOICE, textField: null, notesField: null },
      fallback,
    )
    expect(d.fields).toEqual({})
    expect(d).toMatchObject({ hidden: true, skippedImages: 2, freeRotation: 1 })
  })

  it('buildDrafts über Gruppen', () => {
    const s = [slide(1, { title: 'A' }), slide(2, { title: 'B' }), slide(3, { title: 'C' })]
    expect(buildDrafts(s, [[0], [1, 2]], 'single', CHOICE, fallback).map((d) => d.key)).toEqual(['1-1', '2-3'])
  })

  it('Vorgaben der Feldzuordnung', () => {
    const def = (id: string, order: number, extra: Partial<FieldDef> = {}): FieldDef => ({
      id,
      name: id,
      order,
      multiline: true,
      hidden: false,
      private: false,
      ...extra,
    })
    const defs = [def(DESCRIPTION_FIELD_ID, 0), def(NOTES_FIELD_ID, 1), def('klinik', 2, { practiceRole: 'question' })]
    expect(defaultFieldChoice(defs)).toEqual({
      textField: DESCRIPTION_FIELD_ID,
      notesField: NOTES_FIELD_ID,
      questionField: 'klinik',
      answerField: DESCRIPTION_FIELD_ID,
    })
    expect(defaultFieldChoice([def(DESCRIPTION_FIELD_ID, 0), def(NOTES_FIELD_ID, 1)]).questionField).toBe(DESCRIPTION_FIELD_ID)
  })
})

describe('Hinweis möglicher Patientenbezug (#44)', () => {
  it('Datum allein nicht, Kennwörter und lange Nummern schon', () => {
    expect(looksSensitive('MRT vom 12.03.2021')).toBe(false)
    expect(looksSensitive('Müller, geb. 12.03.1956')).toBe(true)
    expect(looksSensitive('Geb.-Datum: 1.1.1950')).toBe(true)
    expect(looksSensitive('DOB 1950')).toBe(true)
    expect(looksSensitive('Pat. weiblich')).toBe(true)
    expect(looksSensitive('Name: X')).toBe(true)
    expect(looksSensitive('Fall-Nr. 1234567')).toBe(true)
    expect(looksSensitive('Serie 12345')).toBe(false)
    expect(looksSensitive('Patientin, 45 J.')).toBe(false)
    expect(looksSensitive('Debob')).toBe(false)
  })
})
