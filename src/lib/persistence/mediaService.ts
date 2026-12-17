/**
 * Bild-Dienst: die eine Stelle, über die die App Bild-/Videodateien ablegt und
 * liest. Kapselt den Browser-Speicher (immer) und — bei verbundenem Sync-Ordner —
 * einen Spiegel (media/-Ordner), in den neue Dateien zusätzlich geschrieben werden.
 *
 * Inhaltsadressiert: put() liefert den SHA-256 der Bytes; derselbe Inhalt ergibt
 * immer denselben Schlüssel. Eine abgelegte Datei ändert sich nie.
 */
import { IndexedDBMediaStore, type StoredMedia } from './indexeddb'

/** Zweiter Speicherort für Dateien (Sync-Ordner). */
export interface MediaMirror {
  has(hash: string): boolean
  hashes(): string[]
  put(hash: string, data: Blob): Promise<void>
  get(hash: string): Promise<Blob | null>
  delete(hash: string): Promise<void>
}

/** Ergebnis einer Bereinigung: Anzahl entfernter Dateien je Speicherort. */
export interface CleanupResult {
  browser: number
  folder: number
}

export class MediaService {
  private mirror: MediaMirror | null = null
  /**
   * In dieser Sitzung abgelegte Schlüssel. Die Bereinigung lässt sie immer
   * stehen: Ein gerade ins Formular eingefügtes Bild ist noch keinem Fall
   * zugeordnet, darf aber nicht verschwinden.
   */
  private readonly sessionHashes = new Set<string>()
  /** Schreibfehler im Spiegel (z. B. Stick abgezogen). Der Browser hat die Datei. */
  onMirrorError: ((error: unknown) => void) | null = null

  constructor(private readonly cache: IndexedDBMediaStore) {}

  /** Datei ablegen (Browser, ggf. zusätzlich Spiegel); liefert Schlüssel + MIME. */
  async put(data: Blob): Promise<StoredMedia> {
    const stored = await this.cache.put(data)
    this.sessionHashes.add(stored.hash)
    if (this.mirror) {
      const blob = data.type ? data : new Blob([data], { type: stored.mime })
      try {
        await this.mirror.put(stored.hash, blob)
      } catch (error) {
        // Nicht verloren: liegt im Browser; pushTo() holt es beim Wiederverbinden nach.
        this.onMirrorError?.(error)
      }
    }
    return stored
  }

  /**
   * Datei lesen: zuerst aus dem Browser; fehlt sie dort, aus dem Spiegel — und
   * dann gleich in den Browser übernehmen (z. B. Ordner auf neuem Rechner).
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

  /** Der aktuell verbundene Spiegel (oder null). */
  get attachedMirror(): MediaMirror | null {
    return this.mirror
  }

  /**
   * Kopiert alle genannten Dateien, die dem Spiegel fehlen, aus dem Browser
   * dorthin. Fehler werden durchgereicht (der Aufrufer meldet sie).
   * Liefert die Anzahl kopierter Dateien.
   */
  async pushTo(mirror: MediaMirror, hashes: Iterable<string>): Promise<number> {
    let copied = 0
    for (const hash of new Set(hashes)) {
      if (mirror.has(hash)) continue
      const blob = await this.cache.get(hash)
      if (!blob) continue // fehlt auch im Browser — nichts zu kopieren
      await mirror.put(hash, blob)
      copied++
    }
    return copied
  }

  /**
   * Übernimmt alle genannten Dateien, die dem Browser fehlen, aus dem Spiegel
   * (damit der Browser auch nach dem Beenden der Synchronisierung vollständig
   * ist). Liefert die Anzahl übernommener Dateien.
   */
  async pullFrom(mirror: MediaMirror, hashes: Iterable<string>): Promise<number> {
    let copied = 0
    for (const hash of new Set(hashes)) {
      if (await this.cache.has(hash)) continue
      const blob = await mirror.get(hash)
      if (!blob) continue
      await this.cache.put(blob)
      copied++
    }
    return copied
  }

  /**
   * Eine Datei endgültig entfernen — im Browser und im verbundenen Spiegel
   * (zugeschnittenes Original, #41). Der Aufrufer stellt sicher, dass weder ein
   * Fall noch ein Schritt des Rückgängig-Verlaufs auf sie verweist. Ein nicht
   * erreichbarer Spiegel (Stick weg) wird gemeldet; die Datei bleibt dort liegen
   * und fällt beim nächsten Aufräumen weg.
   */
  async remove(hash: string): Promise<void> {
    this.sessionHashes.delete(hash)
    await this.cache.delete(hash)
    const mirror = this.mirror
    if (mirror?.has(hash)) {
      try {
        await mirror.delete(hash)
      } catch (error) {
        this.onMirrorError?.(error)
      }
    }
  }

  /**
   * Entfernt Dateien, auf die kein Fall mehr verweist — im Browser und im
   * verbundenen Spiegel. NUR aufrufen, wenn kein Rückgängig-Verlauf besteht
   * (sonst könnte Rückgängig einen Fall ohne Bild zurückholen); in dieser
   * Sitzung abgelegte Dateien bleiben immer stehen.
   */
  async removeUnreferenced(referenced: ReadonlySet<string>): Promise<CleanupResult> {
    const keep = (hash: string) => referenced.has(hash) || this.sessionHashes.has(hash)
    const result: CleanupResult = { browser: 0, folder: 0 }
    for (const hash of await this.cache.listHashes()) {
      if (keep(hash)) continue
      await this.cache.delete(hash)
      result.browser++
    }
    const mirror = this.mirror
    if (mirror) {
      for (const hash of mirror.hashes()) {
        if (keep(hash)) continue
        await mirror.delete(hash)
        result.folder++
      }
    }
    return result
  }
}

/** App-weite Instanz. */
export const mediaService = new MediaService(new IndexedDBMediaStore())
