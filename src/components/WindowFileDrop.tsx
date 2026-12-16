import { useEffect, useRef, useState } from 'react'
import { isExternalFileDrag } from '@/lib/fileDrop'
import { useT } from '@/i18n/useT'

/**
 * Dateien aus dem Explorer/Finder irgendwo ins Fenster ziehen. Sobald ein
 * Datei-Drag von außen das Fenster erreicht, legt sich eine Fläche „Dateien hier
 * ablegen" über die Hauptansicht; das Ablegen gibt die Dateien an `onDropFiles`.
 *
 * - Interne Drags (Kachel ↔ Seitenleiste) tragen keinen Typ „Files" bzw. eigene
 *   MIME-Typen und bleiben unberührt (`isExternalFileDrag`).
 * - `isBlocked()` true (ein Dialog, die Großansicht, Diashow oder Übung ist
 *   offen): keine Fläche — die eigene Ablagefläche des Dialogs greift. Überall
 *   sonst wird das Ablegen gesperrt, damit der Browser die Datei nicht anstelle
 *   der App öffnet.
 */
export function WindowFileDrop({
  isBlocked,
  onDropFiles,
}: {
  isBlocked: () => boolean
  onDropFiles: (files: File[]) => void
}) {
  const t = useT()
  const [active, setActive] = useState(false)
  const blockedRef = useRef(isBlocked)
  blockedRef.current = isBlocked

  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      const dt = e.dataTransfer
      if (!dt || !isExternalFileDrag(Array.from(dt.types))) return
      if (blockedRef.current()) {
        // Eine Ablagefläche im Dialog hat den Drag bereits angenommen → nichts tun.
        if (!e.defaultPrevented) {
          e.preventDefault()
          dt.dropEffect = 'none'
        }
        return
      }
      e.preventDefault()
      dt.dropEffect = 'copy'
      setActive(true)
    }
    // Nie den Browser die Datei öffnen lassen (würde die App verlassen).
    const onDrop = (e: DragEvent) => {
      const dt = e.dataTransfer
      if (dt && isExternalFileDrag(Array.from(dt.types))) e.preventDefault()
    }
    window.addEventListener('dragenter', onDragOver)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onDragOver)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  if (!active) return null
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-8"
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      }}
      // Die Fläche deckt das ganze Fenster und hat keine Ziel-Kinder
      // (pointer-events-none) — ein dragleave heißt also: Fenster verlassen
      // oder Ziehen abgebrochen (Esc).
      onDragLeave={() => setActive(false)}
      onDrop={(e) => {
        e.preventDefault()
        setActive(false)
        onDropFiles(Array.from(e.dataTransfer.files))
      }}
    >
      <div className="border-accent bg-surface/95 text-text pointer-events-none flex h-full w-full flex-col items-center justify-center gap-2 rounded-[var(--radius-modal)] border-4 border-dashed text-center">
        <div className="text-4xl">📥</div>
        <div className="text-lg font-semibold">{t('app.dropFilesHere')}</div>
        <div className="text-text-muted text-[13px]">{t('app.dropFilesHint')}</div>
      </div>
    </div>
  )
}
