/**
 * Gemeinsame ZIP-Bausteine für Sicherung und Paket: eine JSON-Hauptdatei plus
 * media/<hash>.<ext>. Bilder sind bereits komprimiert → nur gespeichert
 * (level 0). Beim Lesen wird jede Datei gegen ihren Schlüssel (SHA-256)
 * geprüft; beschädigte oder fremde Dateien werden nicht übernommen.
 */
import { unzip, zip, type AsyncZippable, type Unzipped } from 'fflate'
import { MEDIA_DIR } from './folder'
import { extensionForMime, isMediaHash, mimeForExtension, sha256Hex } from '@/lib/media'

/** ZIP aus Hauptdateien (Name → Bytes) und den genannten Medien bauen. */
export async function zipWithMedia(
  main: Record<string, Uint8Array>,
  hashes: Iterable<string>,
  getMedia: (hash: string) => Promise<Blob | null>,
): Promise<{ bytes: Uint8Array; missing: string[] }> {
  const media: AsyncZippable = {}
  const missing: string[] = []
  for (const hash of hashes) {
    const blob = await getMedia(hash)
    if (!blob) {
      missing.push(hash)
      continue
    }
    const bytes = new Uint8Array(await blob.arrayBuffer())
    media[`${hash}.${extensionForMime(blob.type)}`] = [bytes, { level: 0 }]
  }
  const files: AsyncZippable = { [MEDIA_DIR]: media }
  for (const [name, bytes] of Object.entries(main)) files[name] = [bytes, { level: 6 }]
  const bytes = await new Promise<Uint8Array>((resolve, reject) =>
    zip(files, (err, data) => (err ? reject(err) : resolve(data))),
  )
  return { bytes, missing }
}

/** ZIP entpacken; null, wenn es keine gültige ZIP-Datei ist. */
export async function unzipBytes(bytes: Uint8Array): Promise<Unzipped | null> {
  try {
    return await new Promise<Unzipped>((resolve, reject) =>
      unzip(bytes, (err, data) => (err ? reject(err) : resolve(data))),
    )
  } catch {
    return null
  }
}

/** Geprüfte Medien aus media/ (Schlüssel → Datei). */
export async function readMediaEntries(entries: Unzipped): Promise<Map<string, Blob>> {
  const media = new Map<string, Blob>()
  const prefix = `${MEDIA_DIR}/`
  for (const [path, data] of Object.entries(entries)) {
    if (!path.startsWith(prefix)) continue
    const name = path.slice(prefix.length)
    const dot = name.lastIndexOf('.')
    const hash = dot > 0 ? name.slice(0, dot) : name
    if (!isMediaHash(hash)) continue
    if ((await sha256Hex(data)) !== hash) continue // beschädigt
    const ext = dot > 0 ? name.slice(dot + 1) : ''
    media.set(hash, new Blob([data as BlobPart], { type: mimeForExtension(ext) }))
  }
  return media
}
