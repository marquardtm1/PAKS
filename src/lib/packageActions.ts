/**
 * Paket-Abläufe mit Browser-Seiteneffekten (Download, Rückfragen) — die reine
 * Logik liegt in lib/packages/.
 */
import type { Locale } from '@/i18n/translate'
import { translate } from '@/i18n/translate'
import { downloadBytes } from '@/lib/persistence/backup'
import { mediaService } from '@/lib/persistence/mediaService'
import { PackageError, packageFilename, writePackage, type PackageFile } from '@/lib/packages/packageFile'

/** Neue, weltweit eindeutige Paket-ID (bleibt über alle Versionen gleich). */
export function newPackageId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}

/** Fehler eines Paket-Ablaufs als Text für die Oberfläche. */
export function packageErrorText(locale: Locale, error: unknown): string {
  if (error instanceof PackageError) {
    const key = (
      {
        'not-zip': 'package.error.notZip',
        'is-backup': 'package.error.isBackup',
        'no-package': 'package.error.noPackage',
        'newer-format': 'package.error.newerFormat',
        invalid: 'package.error.invalid',
        'invalid-meta': 'package.error.invalidMeta',
      } as const
    )[error.code]
    return translate(locale, key)
  }
  return error instanceof Error ? error.message : String(error)
}

/**
 * Paket als ZIP herunterladen. Fehlen Bilder, wird nachgefragt.
 * true = gespeichert, false = abgebrochen. Wirft bei Fehlern.
 */
export async function downloadPackage(file: PackageFile, locale: Locale): Promise<boolean> {
  const built = await writePackage(file, (hash) => mediaService.get(hash))
  if (
    built.missing.length > 0 &&
    !window.confirm(translate(locale, 'package.create.missing', { count: built.missing.length }))
  ) {
    return false
  }
  downloadBytes(built.bytes, packageFilename(file.meta), 'application/zip')
  return true
}
