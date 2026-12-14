/**
 * Erststart-Daten (Format 2): Standardfelder, Standard-Kategorien und ein
 * Willkommens-Textfall. Alle Texte — insbesondere radiologische Begriffe —
 * kommen aus der Sprachdatei, nicht aus dem Code.
 *
 * Alles hier ist danach ganz normaler, editierbarer Nutzerbestand.
 */
import type { Case, FieldDef, TagGroup } from '@/lib/types'
import { createEmptySnapshot, type Snapshot } from '@/lib/persistence/format'
import { DESCRIPTION_FIELD_ID, NOTES_FIELD_ID } from '@/lib/fields'
import { DEFAULT_LOCALE, translate, type Locale } from '@/i18n/translate'

/** Stabile IDs für die Default-Kategorien. */
export const REGION_GROUP_ID = 'group-region'
export const ETIOLOGY_GROUP_ID = 'group-etiology'

/** Stabile ID des mitgelieferten Willkommens-Textfalls. */
export const WELCOME_NOTE_ID = 'demo-welcome'

/**
 * Stabile IDs der mitgelieferten Seed-Fälle. Bewusst fest (nicht `uid()`), damit
 * sich der unveränderte Erststart-Seed vom echten Bestand unterscheiden lässt
 * (siehe `hasOwnData`, Start-Dialog Fall A vs. B).
 */
export const DEMO_CASE_IDS = [WELCOME_NOTE_ID] as const
const DEMO_ID_SET = new Set<string>(DEMO_CASE_IDS)

/**
 * Hat der Nutzer eigene Daten (über den reinen Seed hinaus)? True, sobald
 * mindestens ein Fall existiert, der KEIN mitgelieferter Seed-Fall ist.
 */
export function hasOwnData(cases: { id: string }[]): boolean {
  return cases.some((c) => !DEMO_ID_SET.has(c.id))
}

/** Standardfelder „Beschreibung" (einzeilig-kurz) und „Notizen" (mehrzeilig). */
export function defaultFieldDefs(locale: Locale = DEFAULT_LOCALE): FieldDef[] {
  return [
    {
      id: DESCRIPTION_FIELD_ID,
      name: translate(locale, 'seed.field.description'),
      order: 0,
      multiline: true,
      rows: 2,
      placeholder: translate(locale, 'seed.field.description.placeholder'),
      hidden: false,
      private: false,
    },
    {
      id: NOTES_FIELD_ID,
      name: translate(locale, 'seed.field.notes'),
      order: 1,
      multiline: true,
      rows: 4,
      placeholder: translate(locale, 'seed.field.notes.placeholder'),
      hidden: false,
      private: false,
    },
  ]
}

export function defaultTagGroups(locale: Locale = DEFAULT_LOCALE): TagGroup[] {
  const values = (key: Parameters<typeof translate>[1]) =>
    translate(locale, key).split('|')
  return [
    {
      id: REGION_GROUP_ID,
      name: translate(locale, 'seed.group.region'),
      colorHex: '#2ea043',
      required: false,
      order: 0,
      values: values('seed.group.region.values'),
    },
    {
      id: ETIOLOGY_GROUP_ID,
      name: translate(locale, 'seed.group.etiology'),
      colorHex: '#a371f7',
      required: false,
      order: 1,
      values: values('seed.group.etiology.values'),
    },
  ]
}

/** Ein Willkommens-/Anleitungs-Textfall (ohne Bild). */
function demoCases(locale: Locale): Case[] {
  const now = Date.now()
  const description = translate(locale, 'seed.welcome.description')
  const notes = translate(locale, 'seed.welcome.notes')
  return [
    {
      id: WELCOME_NOTE_ID,
      title: translate(locale, 'seed.welcome.title'),
      fields: { [DESCRIPTION_FIELD_ID]: description, [NOTES_FIELD_ID]: notes },
      items: [],
      origin: { kind: 'own' },
      groupValues: {},
      freeTags: [],
      created: now,
      updated: now,
    },
  ]
}

/** Vollständiger Erststart-Snapshot. */
export function createSeedSnapshot(locale: Locale = DEFAULT_LOCALE): Snapshot {
  return {
    ...createEmptySnapshot(),
    fieldDefs: defaultFieldDefs(locale),
    tagGroups: defaultTagGroups(locale),
    cases: demoCases(locale),
  }
}
