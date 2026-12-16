/**
 * Nur für Tests: ein Ordner im Arbeitsspeicher, der die genutzten Teile von
 * FileSystemDirectoryHandle/FileSystemFileHandle nachbildet (Node kennt die
 * File System Access API nicht). Schreiben ist wie im Browser „alles oder
 * nichts": erst close() übernimmt den Inhalt.
 */

function notFound(): DOMException {
  return new DOMException('not found', 'NotFoundError')
}

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  mp4: 'video/mp4',
  json: 'application/json',
  pdf: 'application/pdf',
}

/** Streng steigende Änderungszeiten (Date.now() kann sich in Tests wiederholen). */
let modifiedClock = 1_700_000_000_000
function nextModified(): number {
  modifiedClock += 1000
  return modifiedClock
}

export class MemoryFileHandle {
  readonly kind = 'file'
  data: Blob = new Blob([])
  /** Änderungszeit wie im Dateisystem: steigt bei jedem abgeschlossenen Schreiben. */
  lastModified = nextModified()
  /** Lesefehler nachbilden (z. B. Cloud-Datei nur online verfügbar). */
  failRead = false

  constructor(readonly name: string) {}

  async getFile(): Promise<File> {
    if (this.failRead) throw new DOMException('not readable', 'NotReadableError')
    const ext = this.name.split('.').pop() ?? ''
    return new File([this.data], this.name, {
      type: MIME_BY_EXT[ext] ?? '',
      lastModified: this.lastModified,
    })
  }

  async createWritable() {
    let pending: Blob | null = null
    return {
      write: async (chunk: Blob | string) => {
        pending = new Blob([chunk])
      },
      close: async () => {
        if (pending) {
          this.data = pending
          this.lastModified = nextModified()
        }
      },
      abort: async () => {
        pending = null
      },
    }
  }
}

export class MemoryDirectoryHandle {
  readonly kind = 'directory'
  readonly children = new Map<string, MemoryFileHandle | MemoryDirectoryHandle>()

  constructor(readonly name: string) {}

  async getFileHandle(name: string, opts?: { create?: boolean }): Promise<MemoryFileHandle> {
    const existing = this.children.get(name)
    if (existing instanceof MemoryFileHandle) return existing
    if (!opts?.create) throw notFound()
    const created = new MemoryFileHandle(name)
    this.children.set(name, created)
    return created
  }

  async getDirectoryHandle(
    name: string,
    opts?: { create?: boolean },
  ): Promise<MemoryDirectoryHandle> {
    const existing = this.children.get(name)
    if (existing instanceof MemoryDirectoryHandle) return existing
    if (!opts?.create) throw notFound()
    const created = new MemoryDirectoryHandle(name)
    this.children.set(name, created)
    return created
  }

  async removeEntry(name: string): Promise<void> {
    if (!this.children.delete(name)) throw notFound()
  }

  async *entries(): AsyncIterableIterator<[string, MemoryFileHandle | MemoryDirectoryHandle]> {
    for (const entry of this.children) yield entry
  }

  /** Als echter Handle-Typ für die zu testenden Klassen. */
  asHandle(): FileSystemDirectoryHandle {
    return this as unknown as FileSystemDirectoryHandle
  }
}
