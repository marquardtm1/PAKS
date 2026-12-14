import { useRef, useState, type ReactNode, type Ref } from 'react'
import { useT } from '@/i18n/useT'

/**
 * Ablagefläche für eine Mediendatei (Ziehen & Ablegen, Strg+V, Datei-Auswahl).
 *
 * Bewusst KEIN `<label>` um das Datei-Input: Ein Label leitet jeden Klick in
 * die Fläche an das Input weiter und öffnet so den Datei-Dialog. Nutzer klicken
 * aber in die Fläche, um vor Strg+V „auf sie zu zielen" — der Dialog erschien
 * dann verzögert, scheinbar erst beim Speichern. Hier wählt ein Klick die Fläche
 * nur aus (Fokus-Rahmen); der Dialog öffnet sich ausschließlich über den
 * eigenen Knopf „Datei wählen …". Das Einfügen selbst behandelt das Formular
 * global (Dokument-`paste`), unabhängig vom Fokus.
 */
export function MediaDropZone({
  accept,
  onFile,
  error = false,
  className = '',
  zoneRef,
  children,
}: {
  accept: string
  onFile: (file: File | undefined) => void
  error?: boolean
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
        'focus:border-accent focus:border-solid',
        className,
        dragOver ? 'border-accent bg-surface-2' : error ? 'border-danger' : 'border-border',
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
