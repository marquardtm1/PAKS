/**
 * Das Snapshot-Format ist die „source of truth"-Struktur von PAKS.
 *
 * Ein Snapshot ist der vollständige App-Zustand OHNE Bild-Bytes: Fälle (mit
 * Verweisen auf Bilder im Bild-Speicher), Tag-Gruppen, Felder, Lernstand,
 * Pakete, Einstellungen. Alle Persistenz-Wege teilen sich dieses Format:
 *   - Cache: IndexedDB (immer)
 *   - Sync-Ordner: paks.json + media/ (Weg B)
 *   - Sicherung: ZIP mit demselben Aufbau (Weg A)
 *
 * serialize()/deserialize() sind die einzige Stelle, an der die On-Disk-
 * Repräsentation entsteht bzw. validiert wird.
 *
 * Format 2 ist ein bewusster Neuanfang: Format-1-Daten (Bilder als base64 im
 * Fall) werden NICHT migriert, sondern abgewiesen (Datei) bzw. verworfen
 * (Browser-Speicher, siehe discardLegacyStorage).
 */
import type {
  AuthoredPackage,
  Case,
  CaseOrigin,
  FieldDef,
  LearningState,
  PackageInfo,
  PersonalNote,
  Settings,
  TagGroup,
} from '@/lib/types'
import { DEFAULT_LOCALE, translate, type Locale } from '@/i18n/translate'
import { DESCRIPTION_FIELD_ID, NOTES_FIELD_ID } from '@/lib/fields'
import { boxConfigOf, migrateLearning, validBoxDays } from '@/lib/practice/leitner'
import { DEFAULT_SLIDESHOW_SETTINGS, normalizeSlideshowSettings } from '@/lib/slideshow/settings'
import { DEFAULT_PPTX_EXPORT_SETTINGS, normalizePptxExportSettings } from '@/lib/pptxExport/settings'

/**
 * Version des On-Disk-Formats. Künftige Erweiterungen bleiben additiv
 * (optionale Felder) und brauchen KEINE neue Version.
 */
/**
 * Format 3 (#41): Stapel (`MediaItem.kind 'stack'` mit Schichten). Format 2
 * wird unverändert gelesen (additiv). Ältere PAKS-Versionen weisen Format 3
 * ab — sonst würden sie die Schicht-Dateien beim Aufräumen als unbenutzt löschen.
 */
export const CURRENT_SCHEMA_VERSION = 3
/** Ältestes Format, das ohne Übertragung gelesen wird. */
const MIN_READABLE_SCHEMA_VERSION = 2

/** Erkennungsmarke in der Datei, um fremde JSONs früh abzuweisen. */
export const SNAPSHOT_MAGIC = 'paks.snapshot'

export interface Snapshot {
  /** Konstante Marke zur Format-Erkennung. */
  magic: typeof SNAPSHOT_MAGIC
  schemaVersion: number
  /** ISO-Zeitstempel des letzten Schreibens (informativ). */
  savedAt: string
  cases: Case[]
  tagGroups: TagGroup[]
  /** Definition der strukturierten Textfelder. */
  fieldDefs: FieldDef[]
  /** Lernstand pro Fall: caseId → LearningState. */
  learning: Record<string, LearningState>
  /** Installierte Pakete. */
  packages: PackageInfo[]
  /** Selbst erstellte Pakete (für neue Versionen mit gleicher Paket-ID). */
  authoredPackages: AuthoredPackage[]
  /** Eigene Notizen zu Paket-Fällen: caseId → Notiz (#35). */
  personalNotes: Record<string, PersonalNote>
  settings: Settings
}

/** Default-Breite der Seitenleiste in px. */
export const DEFAULT_SIDEBAR_WIDTH = 220

export const DEFAULT_SETTINGS: Settings = {
  disclaimerAccepted: false,
  startupNoticeDismissed: false,
  welcomeAdded: false,
  theme: 'light',
  locale: DEFAULT_LOCALE,
  sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
  filenameSplitEnabled: false,
  pptxBoardBackground: 'black',
  filenameSeparator: '-',
  notesExpandedByDefault: true,
  sortKey: 'date',
  sortDir: 'desc',
  searchCaseSensitive: false,
  ...DEFAULT_SLIDESHOW_SETTINGS,
  ...DEFAULT_PPTX_EXPORT_SETTINGS,
  practiceBoxDays: [1, 2, 4, 8, 16],
  practiceOnFail: 'first',
  practiceOrder: 'mixed',
  practiceSessionSize: 20,
  practiceNewPerSession: 10,
  practiceRepeat: 'once',
  practiceRepeatTimes: 3,
  stackScroll: true,
  practiceTitleRoleMedia: 'answer',
  practiceTitleRoleText: 'question',
  inboxEnabled: true,
}

/** Herkunft „eigener Fall" — Default für alles, was der Nutzer selbst anlegt. */
export const OWN_ORIGIN: CaseOrigin = { kind: 'own' }

/** Leerer, gültiger Snapshot — Startpunkt vor dem ersten Laden/Seed. */
export function createEmptySnapshot(): Snapshot {
  return {
    magic: SNAPSHOT_MAGIC,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
    cases: [],
    tagGroups: [],
    fieldDefs: [],
    learning: {},
    packages: [],
    authoredPackages: [],
    personalNotes: {},
    settings: { ...DEFAULT_SETTINGS },
  }
}

/** Fehler beim Lesen/Parsen eines Stands (paks.json) — von der UI abfangbar. */
export type SnapshotFormatErrorCode = 'invalid-json' | 'not-paks' | 'newer' | 'older'

export class SnapshotFormatError extends Error {
  constructor(
    readonly code: SnapshotFormatErrorCode,
    message: string,
    /** Formatversion der Datei (bei 'newer'/'older'). */
    readonly version?: number,
  ) {
    super(message)
    this.name = 'SnapshotFormatError'
  }
}

/** Fehlertext für die Oberfläche (die Message oben ist intern). */
export function snapshotFormatErrorText(locale: Locale, error: SnapshotFormatError): string {
  const key = (
    {
      'invalid-json': 'format.error.invalidJson',
      'not-paks': 'format.error.notPaks',
      newer: 'format.error.newer',
      older: 'format.error.older',
    } as const
  )[error.code]
  return translate(locale, key, { version: error.version ?? '?' })
}

/**
 * Snapshot → JSON-String (für Datei/Cache). Frischer savedAt-Zeitstempel, außer
 * der Aufrufer gibt ihn vor (der Sync-Ordner merkt sich, welchen Stand er schrieb).
 */
export function serialize(snapshot: Snapshot, savedAt = new Date().toISOString()): string {
  const out: Snapshot = {
    ...snapshot,
    magic: SNAPSHOT_MAGIC,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    savedAt,
  }
  return JSON.stringify(out)
}

/**
 * JSON-String → validierter Snapshot.
 * Wirft SnapshotFormatError bei fremden/kaputten Daten oder anderer Formatversion.
 */
export function deserialize(raw: string): Snapshot {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new SnapshotFormatError('invalid-json', 'Datei ist kein gültiges JSON.')
  }
  return fromParsed(parsed)
}

/** Wie deserialize(), aber für bereits geparste Objekte (z. B. aus IndexedDB). */
export function fromParsed(parsed: unknown): Snapshot {
  if (!isRecord(parsed) || parsed.magic !== SNAPSHOT_MAGIC) {
    throw new SnapshotFormatError('not-paks', 'Keine PAKS-Datei (Erkennungsmarke fehlt).')
  }
  const version =
    typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 0
  if (version > CURRENT_SCHEMA_VERSION) {
    throw new SnapshotFormatError(
      'newer',
      `Datei stammt aus einer neueren PAKS-Version (Format ${version}). Bitte App aktualisieren.`,
      version,
    )
  }
  if (version < MIN_READABLE_SCHEMA_VERSION) {
    throw new SnapshotFormatError(
      'older',
      `Datei stammt aus einer älteren PAKS-Version (Format ${version}) und kann nicht mehr geladen werden.`,
      version,
    )
  }
  return { ...normalize(parsed), schemaVersion: CURRENT_SCHEMA_VERSION }
}

/**
 * Ergänzt fehlende Teile mit Defaults (tolerant gegenüber additiven
 * Erweiterungen und Handbearbeitung), ohne vorhandene Werte zu verändern.
 */
function normalize(data: Record<string, unknown>): Snapshot {
  const base = createEmptySnapshot()
  const settings = normalizeSettings(data.settings)
  return {
    ...base,
    cases: Array.isArray(data.cases)
      ? (data.cases as unknown[]).filter(isRecord).map(normalizeCase)
      : [],
    tagGroups: Array.isArray(data.tagGroups)
      ? (data.tagGroups as TagGroup[])
      : [],
    fieldDefs: Array.isArray(data.fieldDefs)
      ? (data.fieldDefs as FieldDef[])
      : [],
    // Früherer SM-2-Stand → Fächer des Karteikastens (einmalig, leitner.ts).
    learning: isRecord(data.learning)
      ? migrateLearning(data.learning as Record<string, LearningState>, boxConfigOf(settings))
      : {},
    packages: Array.isArray(data.packages)
      ? (data.packages as unknown[]).filter(isRecord).map(normalizePackage)
      : [],
    authoredPackages: Array.isArray(data.authoredPackages)
      ? (data.authoredPackages as AuthoredPackage[])
      : [],
    personalNotes: isRecord(data.personalNotes)
      ? (data.personalNotes as Record<string, PersonalNote>)
      : {},
    settings,
    savedAt:
      typeof data.savedAt === 'string' ? data.savedAt : base.savedAt,
  }
}

function isPracticeRepeat(raw: unknown): raw is Settings['practiceRepeat'] {
  return raw === 'none' || raw === 'once' || raw === 'times' || raw === 'until'
}

/** Zahl im Bereich, sonst die Vorgabe. */
function intIn(raw: unknown, min: number, max: number, fallback: number): number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= min && raw <= max ? raw : fallback
}

/**
 * Einstellungen mit Vorgaben ergänzen; die Werte des Karteikastens werden
 * geprüft (ungültig → Vorgabe), da sie die Planung bestimmen.
 */
export function normalizeSettings(raw: unknown): Settings {
  if (!isRecord(raw)) return { ...DEFAULT_SETTINGS }
  // `stackWheel` (früher, Vorgabe aus) fällt weg: „Stapel durchblättern“ ist
  // jetzt `stackScroll` mit Vorgabe an, auch für bestehende Einstellungen.
  // Frühere Diashow-Wahl (Infos verborgen, Aufdeck-Drill) geht in
  // slideshowReveal/-RevealAt auf (normalizeSlideshowSettings), die alten Schlüssel fallen weg.
  const {
    stackWheel: _legacyStackWheel,
    slideshowMetaHidden: _legacyMetaHidden,
    slideshowAutoDrill: _legacyAutoDrill,
    ...rest
  } = raw
  void _legacyStackWheel
  void _legacyMetaHidden
  void _legacyAutoDrill
  const s = { ...DEFAULT_SETTINGS, ...(rest as Partial<Settings>) }
  // Früher „neue Fälle pro Tag“: als Vorgabe für „neue Karten pro Sitzung“ übernehmen.
  const newPerSession = raw.practiceNewPerSession ?? raw.practiceNewPerDay
  return {
    ...s,
    practiceBoxDays: validBoxDays(raw.practiceBoxDays) ?? [...DEFAULT_SETTINGS.practiceBoxDays],
    practiceOnFail: raw.practiceOnFail === 'back' ? 'back' : 'first',
    pptxBoardBackground: raw.pptxBoardBackground === 'slide' ? 'slide' : 'black',
    practiceOrder:
      raw.practiceOrder === 'sorted' || raw.practiceOrder === 'box' ? raw.practiceOrder : 'mixed',
    practiceSessionSize: intIn(raw.practiceSessionSize, 1, 999, DEFAULT_SETTINGS.practiceSessionSize),
    practiceNewPerSession: intIn(newPerSession, 0, 999, DEFAULT_SETTINGS.practiceNewPerSession),
    practiceRepeat: isPracticeRepeat(raw.practiceRepeat) ? raw.practiceRepeat : DEFAULT_SETTINGS.practiceRepeat,
    practiceRepeatTimes: intIn(raw.practiceRepeatTimes, 2, 9, DEFAULT_SETTINGS.practiceRepeatTimes),
    ...normalizeSlideshowSettings(raw),
    ...normalizePptxExportSettings(raw),
  }
}

export function normalizeCase(raw: Record<string, unknown>): Case {
  // Übergang innerhalb von v2 (nur Entwicklungsstände vor Schritt 4): Fälle
  // trugen Beschreibung/Notizen noch als eigene Felder. Sie wandern in die
  // Standardfelder, sofern dort noch nichts steht; die alten Schlüssel fallen weg.
  const { description, notes, ...rest } = raw
  const fields: Record<string, string> = isRecord(raw.fields)
    ? { ...(raw.fields as Record<string, string>) }
    : {}
  if (typeof description === 'string' && description.trim() && !fields[DESCRIPTION_FIELD_ID]) {
    fields[DESCRIPTION_FIELD_ID] = description
  }
  if (typeof notes === 'string' && notes.trim() && !fields[NOTES_FIELD_ID]) {
    fields[NOTES_FIELD_ID] = notes
  }
  const c = rest as unknown as Case
  return {
    ...c,
    fields,
    items: Array.isArray(raw.items) ? normalizeItems(raw.items as Case['items']) : [],
    origin: isRecord(raw.origin) ? (raw.origin as CaseOrigin) : OWN_ORIGIN,
    groupValues: isRecord(raw.groupValues)
      ? (raw.groupValues as Record<string, string[]>)
      : {},
    freeTags: Array.isArray(raw.freeTags) ? (raw.freeTags as string[]) : [],
  }
}

/** Stapel ohne gültige Schichten fallen weg (sonst bricht die Anzeige). */
function normalizeItems(items: Case['items']): Case['items'] {
  return items.filter(
    (it) =>
      isRecord(it) &&
      (it.kind !== 'stack' ||
        (Array.isArray(it.slices) &&
          it.slices.length > 0 &&
          it.slices.every((sl) => isRecord(sl) && typeof sl.media === 'string'))),
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Installiertes Paket: fehlende Angaben ergänzen (ältere Stände kannten nur id/name/version). */
function normalizePackage(raw: Record<string, unknown>): PackageInfo {
  const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback)
  const num = (v: unknown, fallback: number) => (typeof v === 'number' ? v : fallback)
  const installedAt = num(raw.installedAt, 0)
  return {
    id: str(raw.id),
    name: str(raw.name),
    kind: (['cases', 'classification', 'department', 'template'] as const).includes(
      raw.kind as PackageInfo['kind'],
    )
      ? (raw.kind as PackageInfo['kind'])
      : 'cases',
    version: str(raw.version, '1.0'),
    author: str(raw.author),
    description: str(raw.description),
    license: str(raw.license),
    createdAt: num(raw.createdAt, installedAt),
    ...(raw.presentationUse === true ? { presentationUse: true } : {}),
    installedAt,
    ...(typeof raw.updatedAt === 'number' ? { updatedAt: raw.updatedAt } : {}),
    excludedSourceIds: Array.isArray(raw.excludedSourceIds)
      ? (raw.excludedSourceIds as unknown[]).filter((x): x is string => typeof x === 'string')
      : [],
  }
}
