/**
 * Paketdatei: dieselbe ZIP-Struktur wie die Sicherung, aber mit eigener
 * Hauptdatei —
 *   paket.json          Metadaten + Fälle + Felder + Kategorien
 *   media/<hash>.<ext>  Bilder/Videos der Fälle (beim Lesen per SHA-256 geprüft)
 *
 * Der Inhalt entsteht AUSSCHLIESSLICH über stripForSharing (createPackage):
 * keine privaten Felder, kein Lernstand, keine eigenen Notizen, nur eigene Fälle.
 * Markierungen gehen vollständig mit — auch `solution` (für „Befund finden").
 *
 * Formatversion: künftige Erweiterungen bleiben additiv (optionale Felder);
 * eine neuere Formatversion, als diese App kennt, wird abgewiesen.
 */
import { strFromU8, strToU8 } from 'fflate'
import type { Case, FieldDef, PackageKind, PackageMeta, TagGroup } from '@/lib/types'
import { OWN_ORIGIN, normalizeCase } from '@/lib/persistence/format'
import { PACKAGE_FILE, SNAPSHOT_FILE } from '@/lib/persistence/folder'
import { readMediaEntries, unzipBytes, zipWithMedia } from '@/lib/persistence/zipMedia'
import { allReferencedHashes, hasStack } from '@/lib/caseMedia'
import { stripForSharing, type ShareableData, type ShareOptions, type ShareResult } from '@/lib/sharing'
import { isValidVersion } from './version'

export const PACKAGE_MAGIC = 'paks.package'
/**
 * Format 2 (#41): Pakete mit Stapeln. Geschrieben wird 2 nur, wenn ein Fall
 * einen Stapel enthält — Pakete ohne Stapel bleiben in älteren PAKS-Versionen
 * installierbar (Format 1).
 */
export const PACKAGE_FORMAT_VERSION = 2
export { PACKAGE_FILE }

export const PACKAGE_KINDS: readonly PackageKind[] = ['cases', 'classification', 'department', 'template']

/** Inhalt von paket.json. */
export interface PackageFile {
  magic: typeof PACKAGE_MAGIC
  formatVersion: number
  meta: PackageMeta
  fieldDefs: FieldDef[]
  tagGroups: TagGroup[]
  cases: Case[]
}

/** Fehlerarten — der Aufrufer übersetzt sie für die Oberfläche. */
export type PackageErrorCode =
  | 'not-zip'
  | 'is-backup'
  | 'no-package'
  | 'newer-format'
  | 'invalid'
  | 'invalid-meta'

export class PackageError extends Error {
  constructor(
    readonly code: PackageErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'PackageError'
  }
}

/** Fehlende/ungültige Pflichtangaben (leer = in Ordnung). */
export type MetaProblem = 'name' | 'version' | 'license' | 'kind'

export function validateMeta(meta: PackageMeta): MetaProblem[] {
  const problems: MetaProblem[] = []
  if (!meta.name.trim()) problems.push('name')
  if (!isValidVersion(meta.version)) problems.push('version')
  if (!meta.license.trim()) problems.push('license')
  if (!PACKAGE_KINDS.includes(meta.kind)) problems.push('kind')
  return problems
}

/**
 * Paketinhalt aus eigenen Daten erzeugen — immer über stripForSharing.
 * Eine Vorlage ('template') enthält nur Felder und Kategorien, keine Fälle.
 */
export function createPackage(
  meta: PackageMeta,
  source: ShareableData,
  options: ShareOptions = {},
): { file: PackageFile; share: ShareResult } {
  if (validateMeta(meta).length > 0) {
    throw new PackageError('invalid-meta', 'Pflichtangaben des Pakets fehlen oder sind ungültig.')
  }
  const share = stripForSharing(
    { ...source, cases: meta.kind === 'template' ? [] : source.cases },
    options,
  )
  const file: PackageFile = {
    magic: PACKAGE_MAGIC,
    formatVersion: share.cases.some(hasStack) ? 2 : 1,
    meta: {
      ...meta,
      name: meta.name.trim(),
      version: meta.version.trim(),
      author: meta.author.trim(),
      description: meta.description.trim(),
      license: meta.license.trim(),
    },
    fieldDefs: share.fieldDefs,
    tagGroups: share.tagGroups,
    cases: share.cases,
  }
  return { file, share }
}

/** Dateiname, z. B. paket-normalbefunde-schaedel-1.2.zip */
export function packageFilename(meta: Pick<PackageMeta, 'name' | 'version'>): string {
  const slug =
    meta.name
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'paket'
  return `paket-${slug}-${meta.version}.zip`
}

/** Paket als ZIP schreiben. `missing` = Bilder, die nicht gefunden wurden. */
export function writePackage(
  file: PackageFile,
  getMedia: (hash: string) => Promise<Blob | null>,
): Promise<{ bytes: Uint8Array; missing: string[] }> {
  return zipWithMedia(
    { [PACKAGE_FILE]: strToU8(JSON.stringify(file)) },
    allReferencedHashes(file.cases),
    getMedia,
  )
}

export interface ReadPackage {
  file: PackageFile
  /** Schlüssel → geprüfte Datei. */
  media: Map<string, Blob>
  /** Verwiesene Dateien, die im Paket fehlen oder beschädigt sind. */
  missing: string[]
}

/** Paket-ZIP lesen und prüfen. */
export async function readPackage(bytes: Uint8Array): Promise<ReadPackage> {
  const entries = await unzipBytes(bytes)
  if (!entries) throw new PackageError('not-zip', 'Keine gültige ZIP-Datei.')
  const json = entries[PACKAGE_FILE]
  if (!json) {
    if (entries[SNAPSHOT_FILE]) {
      throw new PackageError('is-backup', 'Das ist eine Sicherung, kein Paket.')
    }
    throw new PackageError('no-package', `${PACKAGE_FILE} fehlt.`)
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(strFromU8(json))
  } catch {
    throw new PackageError('invalid', `${PACKAGE_FILE} ist kein gültiges JSON.`)
  }
  const file = parsePackage(parsed)
  const media = await readMediaEntries(entries)
  const missing = [...allReferencedHashes(file.cases)].filter((h) => !media.has(h))
  return { file, media, missing }
}

/** Geparstes paket.json prüfen und vereinheitlichen. */
export function parsePackage(raw: unknown): PackageFile {
  if (!isRecord(raw) || raw.magic !== PACKAGE_MAGIC) {
    throw new PackageError('no-package', 'Keine PAKS-Paketdatei (Erkennungsmarke fehlt).')
  }
  const formatVersion = typeof raw.formatVersion === 'number' ? raw.formatVersion : 0
  if (formatVersion > PACKAGE_FORMAT_VERSION) {
    throw new PackageError('newer-format', `Paketformat ${formatVersion} ist neuer als diese PAKS-Version.`)
  }
  if (formatVersion < 1) throw new PackageError('invalid', 'Paketformat unbekannt.')

  const m = isRecord(raw.meta) ? raw.meta : {}
  const meta: PackageMeta = {
    id: str(m.id),
    name: str(m.name),
    kind: PACKAGE_KINDS.includes(m.kind as PackageKind) ? (m.kind as PackageKind) : 'cases',
    version: str(m.version),
    author: str(m.author),
    description: str(m.description),
    license: str(m.license),
    createdAt: typeof m.createdAt === 'number' ? m.createdAt : 0,
    ...(m.presentationUse === true ? { presentationUse: true } : {}),
  }
  if (!meta.id || validateMeta(meta).length > 0) {
    throw new PackageError('invalid', 'Paketangaben fehlen oder sind ungültig.')
  }

  const fieldDefs = list(raw.fieldDefs).filter(
    (d): d is Record<string, unknown> => isRecord(d) && !!str(d.id) && typeof d.name === 'string',
  ) as unknown as FieldDef[]
  const tagGroups = list(raw.tagGroups)
    .filter((g): g is Record<string, unknown> => isRecord(g) && !!str(g.id) && typeof g.name === 'string')
    .map((g) => ({
      ...(g as unknown as TagGroup),
      values: list(g.values).filter((v): v is string => typeof v === 'string'),
    }))
  const cases = list(raw.cases)
    .filter((c): c is Record<string, unknown> => isRecord(c) && !!str(c.id))
    .map((c) => ({ ...normalizeCase(c), origin: OWN_ORIGIN }))
  if (new Set(cases.map((c) => c.id)).size !== cases.length) {
    throw new PackageError('invalid', 'Fall-IDs im Paket sind nicht eindeutig.')
  }

  return { magic: PACKAGE_MAGIC, formatVersion, meta, fieldDefs, tagGroups, cases }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
