/**
 * Zugriff auf das ZIP einer Präsentation (#44). Eine .pptx-Datei ist ein ZIP
 * mit XML-Teilen und Mediendateien. Gelesen wird gezielt: erst nur die XML-
 * Teile, Bilder für die Vorschau, Videos erst beim Importieren.
 */
import { unzip, type Unzipped } from 'fflate'

/** Art der Datei nach den ersten Bytes. */
export type FileSniff = 'zip' | 'legacy' | 'other'

/**
 * ZIP beginnt mit „PK\x03\x04“. Alte .ppt-Dateien und kennwortgeschützte
 * .pptx sind OLE-Container (D0 CF 11 E0 A1 B1 1A E1).
 */
export function sniffFile(head: Uint8Array): FileSniff {
  if (head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) return 'zip'
  const ole = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
  if (head.length >= 8 && ole.every((b, i) => head[i] === b)) return 'legacy'
  return 'other'
}

/** Namen aller Einträge mit ihrer entpackten Größe (ohne etwas zu entpacken). */
export function listEntries(bytes: Uint8Array): Promise<Map<string, number>> {
  const sizes = new Map<string, number>()
  return new Promise((resolve, reject) =>
    unzip(
      bytes,
      {
        filter: (f) => {
          sizes.set(f.name, f.originalSize)
          return false
        },
      },
      (err) => (err ? reject(err) : resolve(sizes)),
    ),
  )
}

/** Nur die gewählten Einträge entpacken. */
export function readEntries(bytes: Uint8Array, wanted: (name: string) => boolean): Promise<Unzipped> {
  return new Promise((resolve, reject) =>
    unzip(bytes, { filter: (f) => wanted(f.name) }, (err, data) => (err ? reject(err) : resolve(data))),
  )
}
