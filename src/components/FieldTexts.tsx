import { NOTES_FIELD_ID, PERSONAL_NOTE_ID, type FieldEntry } from '@/lib/fields'

/**
 * Texte der ausgefüllten, sichtbaren Felder eines Falls (Großansicht/Diashow).
 * Bei mehr als einem Feld steht über jedem Text der Feldname; das Notizfeld
 * behält seine goldgelbe Hervorhebung.
 */
export function FieldTextList({
  entries,
  textClassName,
  alwaysShowNames = false,
}: {
  entries: FieldEntry[]
  textClassName: string
  /** Feldnamen auch bei nur einem Feld zeigen (Seitenpanel). */
  alwaysShowNames?: boolean
}) {
  // Die eigene Notiz trägt immer ihren Namen (sonst nicht vom Paket-Text unterscheidbar).
  const showNames =
    alwaysShowNames || entries.length > 1 || entries.some((e) => e.def.id === PERSONAL_NOTE_ID)
  return (
    <div className="flex flex-col gap-3">
      {entries.map(({ def, text }) => (
        <div key={def.id}>
          {showNames && (
            <div
              className={[
                'mb-0.5 text-[11px] font-semibold tracking-[0.06em] uppercase',
                def.id === NOTES_FIELD_ID || def.id === PERSONAL_NOTE_ID ? 'text-note' : 'text-text-muted',
              ].join(' ')}
            >
              {def.name}
            </div>
          )}
          <div className={`whitespace-pre-wrap ${textClassName}`}>{text}</div>
        </div>
      ))}
    </div>
  )
}

/**
 * Aufklappbarer Textbereich unter dem Bild. Die Kopfzeile nennt die
 * ausgefüllten Felder („Beschreibung · Notizen"), damit man ohne Aufklappen
 * sieht, was darin steht.
 */
export function FieldsPanel({
  entries,
  open,
  onToggle,
  maxHeightClass,
}: {
  entries: FieldEntry[]
  open: boolean
  onToggle: () => void
  maxHeightClass: string
}) {
  if (entries.length === 0) return null
  return (
    <div className="border-border/50 border-t">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="text-text-muted hover:text-text flex w-full items-center gap-2 py-2.5 text-left text-[13px] font-semibold tracking-[0.04em] uppercase transition-colors"
      >
        <span className="text-xs">{open ? '▾' : '▸'}</span>
        📝 {entries.map((e) => e.def.name).join(' · ')}
      </button>
      {open && (
        <div data-scrollable className={`${maxHeightClass} overflow-y-auto pb-3`}>
          <FieldTextList
            entries={entries}
            textClassName="text-[16px] leading-relaxed text-white"
          />
        </div>
      )}
    </div>
  )
}
