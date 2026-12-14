/**
 * Bild-Dienst: die eine Stelle, über die die App Bild-/Videodateien ablegt und
 * liest. Kapselt den Browser-Speicher (immer) und — ab dem Ordner-Sync — einen
 * optionalen Spiegel (media/-Ordner), in den neue Dateien zusätzlich geschrieben
 * werden.
 *
 * Inhaltsadressiert: put() liefert den SHA-256 der Bytes; derselbe Inhalt ergibt
 * immer denselben Schlüssel. Eine abgelegte Datei ändert sich nie.
 */
import { IndexedDBMediaStore, type StoredMedia } from './indexeddb'

/** Optionaler zweiter Speicherort für Dateien (z. B. Sync-Ordner). */
export interface MediaMirror {
  put(hash: string, data: Blob): Promise<void>
  get(hash: string): Promise<Blob | null>
}

export class MediaService {
  private mirror: MediaMirror | null = null

  constructor(private readonly cache: IndexedDBMediaStore) {}

  /** Datei ablegen (Browser, ggf. zusätzlich Spiegel); liefert Schlüssel + MIME. */
  async put(data: Blob): Promise<StoredMedia> {
    const stored = await this.cache.put(data)
    if (this.mirror) {
      const blob = data.type ? data : new Blob([data], { type: stored.mime })
      await this.mirror.put(stored.hash, blob)
    }
    return stored
  }

  /**
   * Datei lesen: zuerst aus dem Browser; fehlt sie dort, aus dem Spiegel — und
   * dann gleich in den Browser übernehmen (z. B. nach Verbinden eines Ordners
   * auf einem neuen Rechner).
   */
  async get(hash: string): Promise<Blob | null> {
    const local = await this.cache.get(hash)
    if (local || !this.mirror) return local
    const remote = await this.mirror.get(hash)
    if (remote) await this.cache.put(remote)
    return remote
  }

  attachMirror(mirror: MediaMirror): void {
    this.mirror = mirror
  }

  detachMirror(): void {
    this.mirror = null
  }
}

/** App-weite Instanz. */
export const mediaService = new MediaService(new IndexedDBMediaStore())
