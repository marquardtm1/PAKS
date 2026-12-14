import { useRef, useState, type ReactNode, type Ref } from 'react'
import { useT } from '@/i18n/useT'

/**
 * Ablagefläche für eine Mediendatei (Ziehen & Ablegen, Strg+V, Datei-Auswahl).
 *
 * Bewusst KEIN `<label>` um das Datei-Input: Ein Label leitet jeden Klick in
 * die Fläche an das Input weiter und öffnet so den Datei-Dialog. Nutzer klicken
 * aber in die Fläche, um vor Strg+V „auf sie zu zielen" — der Dialog erschien
 * dann verzögert, scheinbar erst beim Speichern. Hier wählt ein Klick die Fläche
 * nur aus (Rahmen); der Dialog öffnet sich ausschließlich über den eigenen
 * Knopf „Datei wählen …".
 *
 * Die Auswahl ist ein expliziter Zustand des Formulars (`selected`), nicht der
 * Browser-Fokus: Wechselt man zum Kopieren in den Explorer, verliert das
 * Fenster den Fokus — die Auswahl muss das überstehen, damit Strg+V danach in
 * DIESER Fläche landet. Das Einfügen leitet das Formular entsprechend weiter.
 */
export function MediaDropZone({
  accept,
  onFile,
  error = false,
  selected = false,
  onSelect,
  notice,
  className = '',
  zoneRef,
  children,
}: {
  accept: string
  onFile: (file: File | undefined) => void
  error?: boolean
  /** Fläche ist Ziel für Strg+V (vom Formular verwaltet). */
  selected?: boolean
  onSelect?: () => void
  /** Kurzer Hinweis in der Fläche, z. B. „nimmt nur Videos an". */
  notice?: string | null
  className?: string
  zoneRef?: Ref<HTMLDivElement>
  children: ReactNode
}) {
  const t = useT()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)

  return (
    <div
      ref={zoneRef}
      tabIndex={0}
      data-drop-zone=""
      onFocus={onSelect}
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        onFile(e.dataTransfer.files[0])
      }}
      className={[
        'rounded-[var(--radius-card)] border-2 border-dashed px-6 py-4 text-center transition-colors outline-none',
        className,
        dragOver
          ? 'border-accent bg-surface-2'
          : selected
            ? 'border-accent border-solid'
            : error
              ? 'border-danger'
              : 'border-border',
      ].join(' ')}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          onFile(e.target.files?.[0])
          // Gleiche Datei erneut wählbar machen.
          e.target.value = ''
        }}
      />
      {children}
      {notice && <div className="text-danger mt-1.5 text-[11px]">{notice}</div>}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          inputRef.current?.click()
        }}
        className="bg-surface-2 border-border text-text hover:border-accent mt-2 inline-flex shrink-0 items-center rounded-[var(--radius-card)] border px-3 py-1 text-[12px] transition-colors"
      >
        {t('caseForm.chooseFile')}
      </button>
    </div>
  )
}
