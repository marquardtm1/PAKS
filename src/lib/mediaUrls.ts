/**
 * Object-URLs für gespeicherte Bilder, mit Referenzzählung.
 *
 * Mehrere Komponenten (Kachel, Lightbox, Diashow) zeigen oft dasselbe Bild;
 * sie teilen sich eine URL. Wird ein Bild von niemandem mehr gezeigt, wird die
 * URL nach kurzer Verzögerung freigegeben (die Verzögerung verhindert Flackern
 * und erneutes Laden beim Blättern oder Neu-Rendern).
 */

type Loader = (hash: string) => Promise<Blob | null>

interface Entry {
  refs: number
  promise: Promise<string | null>
  url: string | null
  releaseTimer: ReturnType<typeof setTimeout> | null
}

export const RELEASE_DELAY_MS = 30_000

export class MediaUrlCache {
  private entries = new Map<string, Entry>()

  constructor(
    private readonly load: Loader,
    private readonly releaseDelayMs = RELEASE_DELAY_MS,
  ) {}

  /** URL anfordern (zählt eine Referenz hoch). null = Datei nicht vorhanden. */
  acquire(hash: string): Promise<string | null> {
    const entry = this.entries.get(hash)
    if (entry) {
      entry.refs++
      if (entry.releaseTimer) {
        clearTimeout(entry.releaseTimer)
        entry.releaseTimer = null
      }
      return entry.promise
    }
    const created: Entry = { refs: 1, url: null, releaseTimer: null, promise: Promise.resolve(null) }
    created.promise = this.load(hash)
      .then((blob) => {
        if (!blob) return null
        const url = URL.createObjectURL(blob)
        // Inzwischen verworfen (alle Referenzen weg)? Dann sofort freigeben.
        if (this.entries.get(hash) !== created) {
          URL.revokeObjectURL(url)
          return null
        }
        created.url = url
        return url
      })
      .catch(() => null)
    this.entries.set(hash, created)
    return created.promise
  }

  /** Referenz zurückgeben; die letzte gibt die URL verzögert frei. */
  release(hash: string): void {
    const entry = this.entries.get(hash)
    if (!entry) return
    entry.refs = Math.max(0, entry.refs - 1)
    if (entry.refs > 0 || entry.releaseTimer) return
    entry.releaseTimer = setTimeout(() => {
      if (entry.refs > 0) return
      this.entries.delete(hash)
      if (entry.url) URL.revokeObjectURL(entry.url)
    }, this.releaseDelayMs)
  }

  /** Anzahl gehaltener Einträge (für Tests/Diagnose). */
  get size(): number {
    return this.entries.size
  }
}
