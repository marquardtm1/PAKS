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

/**
 * Wie viele Fälle auf dem Gerät liegen, die nicht mitgeliefert sind (eigene
 * und Paket-Fälle) — für Anmeldebildschirm und „Daten löschen“.
 */
export function storedCaseCount(cases: { id: string }[]): number {
  return cases.filter((c) => !DEMO_ID_SET.has(c.id)).length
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

/**
 * Stand eines neuen Browsers (vor der ersten Anmeldung): Standardfelder und
 * -kategorien, aber noch KEINE Willkommens-Notiz — die kommt erst nach der
 * ersten Anmeldung (welcomeStep, Entscheidung 2026-12-19).
 */
export function createStartSnapshot(locale: Locale = DEFAULT_LOCALE): Snapshot {
  return {
    ...createEmptySnapshot(),
    fieldDefs: defaultFieldDefs(locale),
    tagGroups: defaultTagGroups(locale),
  }
}

/** Erststart-Snapshot mit Willkommens-Notiz (Tests, Vorlagen). */
export function createSeedSnapshot(locale: Locale = DEFAULT_LOCALE): Snapshot {
  return withWelcomeNote(createStartSnapshot(locale), locale)
}

/**
 * Was nach der Anmeldung mit der Willkommens-Notiz geschieht:
 *  - 'none': schon erledigt (settings.welcomeAdded),
 *  - 'wait': ein gemerkter Sync-Ordner ist noch nicht verbunden — dessen Stand
 *    abwarten, sonst erzeugte die Notiz einen Konflikt mit dem Ordner,
 *  - 'add':  Stand ohne Fälle → Notiz anlegen und merken,
 *  - 'mark': es gibt schon Fälle → nur merken (keine Notiz mehr).
 * Gemerkt wird im Stand (geht mit Sicherung und Sync-Ordner mit): auf einem
 * zweiten Gerät mit demselben Ordner kommt die Notiz nicht wieder.
 */
export type WelcomeStep = 'none' | 'wait' | 'add' | 'mark'

export function welcomeStep(
  snapshot: Pick<Snapshot, 'cases' | 'settings'>,
  folderPending: boolean,
): WelcomeStep {
  if (snapshot.settings.welcomeAdded) return 'none'
  if (folderPending) return 'wait'
  return snapshot.cases.length === 0 ? 'add' : 'mark'
}

/** Stand mit Willkommens-Notiz (vorne) und gesetztem Merkzeichen. */
export function withWelcomeNote(snapshot: Snapshot, locale: Locale = DEFAULT_LOCALE): Snapshot {
  return {
    ...snapshot,
    cases: [...demoCases(locale), ...snapshot.cases],
    settings: { ...snapshot.settings, welcomeAdded: true },
  }
}
