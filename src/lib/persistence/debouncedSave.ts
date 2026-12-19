// =============================================================================
// Verzögertes Speichern + sofortiges Speichern beim Verlassen der Seite
// =============================================================================
// Schnell aufeinanderfolgende Änderungen werden zu einem Schreibvorgang
// zusammengefasst (Verzögerung). Verlässt der Nutzer die Seite (Tab schließen,
// wechseln, App in den Hintergrund), wird Ausstehendes sofort geschrieben —
// sonst ginge die letzte Änderung innerhalb der Verzögerung verloren.

export interface DebouncedSaver<T> {
  /** Neuen Stand vormerken; geschrieben wird nach der Verzögerung. */
  schedule(value: T): void
  /** Vorgemerkten Stand sofort schreiben. Liefert, ob etwas ausstand. */
  flush(): boolean
  /** Vormerkung verwerfen, ohne zu schreiben. */
  cancel(): void
  readonly hasPending: boolean
}

export function createDebouncedSaver<T>(
  save: (value: T) => unknown,
  delayMs: number,
): DebouncedSaver<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: { value: T } | null = null

  const clear = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }
  const flush = (): boolean => {
    clear()
    if (!pending) return false
    const { value } = pending
    pending = null
    void save(value)
    return true
  }
  return {
    schedule(value) {
      pending = { value }
      clear()
      timer = setTimeout(flush, delayMs)
    },
    flush,
    cancel() {
      clear()
      pending = null
    },
    get hasPending() {
      return pending !== null
    },
  }
}

interface LeaveTargets {
  doc: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>
  win: Pick<Window, 'addEventListener' | 'removeEventListener'>
}

/**
 * Ruft `flush` auf, sobald die Seite verborgen wird (visibilitychange →
 * hidden: Tab-Wechsel, Minimieren, Schließen auf Mobilgeräten) oder entladen
 * wird (pagehide: Schließen, Neuladen, Wegnavigieren). Liefert die Abmeldung.
 */
export function flushOnLeave(flush: () => void, targets?: LeaveTargets): () => void {
  const doc = targets?.doc ?? document
  const win = targets?.win ?? window
  const onVisibility = () => {
    if (doc.visibilityState === 'hidden') flush()
  }
  const onPageHide = () => flush()
  doc.addEventListener('visibilitychange', onVisibility)
  win.addEventListener('pagehide', onPageHide)
  return () => {
    doc.removeEventListener('visibilitychange', onVisibility)
    win.removeEventListener('pagehide', onPageHide)
  }
}
