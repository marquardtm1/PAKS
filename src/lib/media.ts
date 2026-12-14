/**
 * Hilfsfunktionen für den inhaltsadressierten Bild-Speicher.
 *
 * Jede Datei (Bild/Video) wird über den SHA-256 ihrer Bytes identifiziert.
 * Dieselbe Datei ergibt immer denselben Schlüssel → automatische Deduplizierung,
 * eine geschriebene Datei ändert sich nie (einfaches, sicheres Schreiben).
 */

/** SHA-256 der Bytes als Hex (64 Zeichen). Web Crypto ist in Chromium und Node da. */
export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const digest = await crypto.subtle.digest('SHA-256', view as BufferSource)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/** Ein gültiger Bild-Schlüssel: 64 Hex-Zeichen (schützt Dateinamen im Ordner). */
export function isMediaHash(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/ogg': 'ogv',
  'video/quicktime': 'mov',
}

/** Dateiendung zum MIME-Typ (für media/<hash>.<ext>); unbekannt → „bin". */
export function extensionForMime(mime: string | undefined): string {
  if (!mime) return 'bin'
  return EXTENSIONS[mime.toLowerCase().split(';')[0].trim()] ?? 'bin'
}

/** MIME-Typ zur Dateiendung (Umkehrung von extensionForMime); unbekannt → ''. */
export function mimeForExtension(ext: string): string {
  const wanted = ext.toLowerCase()
  for (const [mime, e] of Object.entries(EXTENSIONS)) if (e === wanted) return mime
  return ''
}
