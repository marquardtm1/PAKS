import { LEGACY_EXTENSIONS, PPTX_EXTENSIONS, isLegacyPresentationName, isPresentationName } from '@/lib/pptx/limits'
import { useEffect, useRef, useState } from 'react'
import type { Settings, TagGroup } from '@/lib/types'
import { uid } from '@/lib/id'
import { cleanFilename, splitFilename } from '@/lib/image'
import { buildItem } from '@/lib/caseMedia'
import { NOTES_FIELD_ID, cleanFieldValues } from '@/lib/fields'
import { mediaService } from '@/lib/persistence/mediaService'
import { useT } from '@/i18n/useT'
import { Modal, ModalButton } from './Modal'
import { EditableText } from './EditableText'
import type { NewCaseInput } from './CaseFormModal'
import { useReadableText } from '@/hooks/useReadableText'

interface BatchItem {
  id: string
  title: string
  /** Aus dem Dateinamen abgeleitete Notizen (bei aktivierter Aufteilung). */
  notes: string
  filename: string
  /** Original-Dateiname (mit Endung) — Quelle fürs erneute Aufteilen, wenn der
   *  Nutzer die Aufteilungs-Option nach dem Laden ändert. */
  rawName: string
  /** Titel vom Nutzer manuell editiert → beim Umschalten der Option nicht
   *  überschreiben (manuelle Eingabe schlägt Auto-Aufteilung). */
  edited?: boolean
  /** Originaldatei — erst beim Importieren abgelegt (bei „als Stapel“ nie). */
  file: File
  /** Vorschau (Object-URL, nur im Speicher). */
  url: string
  /** Echtes Datei-Datum (file.lastModified) für die Datums-Sortierung. */
  fileModified?: number
}

const labelClass =
  'text-text-muted mb-1.5 block text-xs font-semibold uppercase tracking-[0.06em]'
const inputClass =
  'bg-bg border-border text-text focus:border-accent w-full rounded-[var(--radius-card)] border px-2.5 py-2 text-[13px] outline-none transition-colors'

/**
 * Batch-Import des eigenen Bestands: mehrere Bilder auf einmal auswählen
 * (Mehrfach-Upload / Drag&Drop), Dateiname wird Titel (einzeln editierbar),
 * unerwünschte vor dem Import entfernen, optional Tag-Gruppen-Werte für den
 * ganzen Batch vorbelegen. Alle ausgewählten werden gesammelt als Fälle angelegt.
 * Die Dateien gehen erst beim Importieren in den Bild-Speicher; mit „Alle als
 * Stapel“ wechselt der Dialog zum Stapel-Import (#41), der nur Ausschnitte ablegt.
 */
export function BatchImportModal({
  tagGroups,
  settings,
  updateSettings,
  initialFiles,
  remaining = null,
  onImport,
  onAsStack,
  onPresentation,
  onClose,
}: {
  tagGroups: TagGroup[]
  settings: Settings
  /** Aufteilungs-Wahl persistieren (gemerkt für den nächsten Import). */
  updateSettings: (patch: Partial<Settings>) => void
  /** Bereits gewählte Dateien (aus dem Fenster abgelegt), beim Öffnen übernommen. */
  initialFiles?: readonly File[]
  /** Noch freie eigene Fälle im Tarif; null = unbegrenzt. */
  remaining?: number | null
  onImport: (cases: NewCaseInput[]) => void
  /** „Alle als Stapel in einem Fall“: zum Stapel-Import mit diesen Dateien wechseln. */
  onAsStack?: (files: File[]) => void
  /** Eine PowerPoint-Präsentation (auch alte .ppt) gewählt: zum PowerPoint-Import wechseln (#44). */
  onPresentation?: (file: File) => void
  onClose: () => void
}) {
  const [items, setItems] = useState<BatchItem[]>([])
  const [groupValues, setGroupValues] = useState<Record<string, string[]>>({})
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const t = useT()
  const readable = useReadableText()

  async function addFiles(fileList: FileList | readonly File[] | null | undefined) {
    if (!fileList) return
    const presentation = Array.from(fileList).find((f) => isPresentationName(f.name) || isLegacyPresentationName(f.name))
    if (presentation && onPresentation) {
      onPresentation(presentation)
      return
    }
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'))
    if (!files.length) return
    const newItems = files.map((f) => {
      const { title, notes } = splitFilename(f.name, {
        enabled: settings.filenameSplitEnabled,
        separator: settings.filenameSeparator,
      })
      return {
        id: uid(),
        title,
        notes,
        filename: cleanFilename(f.name),
        rawName: f.name,
        file: f,
        url: URL.createObjectURL(f),
        fileModified: f.lastModified || undefined,
      }
    })
    setItems((prev) => [...prev, ...newItems])
  }

  // Vorschau-URLs beim Schließen freigeben.
  const itemsRef = useRef(items)
  itemsRef.current = items
  useEffect(() => () => itemsRef.current.forEach((it) => URL.revokeObjectURL(it.url)), [])
  const removeItem = (id: string) =>
    setItems((prev) => {
      const gone = prev.find((x) => x.id === id)
      if (gone) URL.revokeObjectURL(gone.url)
      return prev.filter((x) => x.id !== id)
    })

  // Vorab übergebene Dateien genau einmal übernehmen (StrictMode-sicher).
  const initialTaken = useRef(false)
  useEffect(() => {
    if (!initialFiles?.length || initialTaken.current) return
    initialTaken.current = true
    void addFiles(initialFiles)
    // Nur beim Öffnen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Aufteilungs-Wahl ändern: persistieren (für den nächsten Import gemerkt) UND
  // bereits geladene, noch NICHT manuell editierte Einträge sofort neu aufteilen,
  // damit die Vorschau-Kacheln die Wahl widerspiegeln (manuelle Titel bleiben).
  function changeSplit(enabled: boolean, separator: string) {
    updateSettings({ filenameSplitEnabled: enabled, filenameSeparator: separator })
    setItems((prev) =>
      prev.map((it) =>
        it.edited
          ? it
          : { ...it, ...splitFilename(it.rawName, { enabled, separator }) },
      ),
    )
  }

  function addGroupValue(groupId: string, value: string) {
    if (!value) return
    setGroupValues((prev) => {
      const current = prev[groupId] ?? []
      if (current.includes(value)) return prev
      return { ...prev, [groupId]: [...current, value] }
    })
  }

  function removeGroupValue(groupId: string, value: string) {
    setGroupValues((prev) => ({
      ...prev,
      [groupId]: (prev[groupId] ?? []).filter((v) => v !== value),
    }))
  }

  const tooMany = remaining !== null && items.length > remaining

  async function doImport() {
    if (!items.length || tooMany || busy) return
    setBusy(true)
    // Erst jetzt im Bild-Speicher ablegen (inhaltsadressiert).
    const stored = await Promise.all(items.map((it) => mediaService.put(it.file)))
    const cleanedGroups: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(groupValues)) {
      if (v.length) cleanedGroups[k] = v
    }
    const cases: NewCaseInput[] = items.map((it, i) => ({
      title: it.title.trim() || it.filename,
      // Aus dem Dateinamen abgeleitete Notizen landen im Standardfeld „Notizen".
      fields: cleanFieldValues({ [NOTES_FIELD_ID]: it.notes }),
      items: [buildItem({ kind: 'image', media: stored[i].hash, mime: stored[i].mime })],
      groupValues: cleanedGroups,
      freeTags: [],
      fileModified: it.fileModified,
    }))
    onImport(cases)
    onClose()
  }

  const ordered = [...tagGroups].sort((a, b) => a.order - b.order)
  // Ungespeichert: von Hand geänderte Titel oder gewählte Kategorien.
  const dirty = items.some((it) => it.edited) || Object.values(groupValues).some((v) => v.length > 0)

  return (
    <Modal
      title={t('import.title')}
      dirty={dirty}
      onClose={onClose}
      maxWidth={760}
      footer={
        <>
          <ModalButton onClick={onClose}>{t('common.cancel')}</ModalButton>
          <ModalButton variant="primary" onClick={() => void doImport()} disabled={tooMany || busy}>
            {items.length > 0
              ? t(items.length === 1 ? 'import.submitOne' : 'import.submitOther', {
                  count: items.length,
                })
              : t('import.submit')}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-4 p-5">
        {remaining !== null && (
          <p
            className={[
              'text-[12px] leading-relaxed',
              tooMany ? 'text-danger font-semibold' : 'text-text-muted',
            ].join(' ')}
          >
            {tooMany
              ? t('plan.importTooMany', {
                  selected: items.length,
                  n: remaining,
                  over: items.length - remaining,
                })
              : t('plan.importRemaining', { n: remaining, free: t('plan.tier.free') })}
          </p>
        )}
        {onAsStack && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
            <span className="text-text-muted text-xs font-semibold tracking-[0.06em] uppercase">{t('import.modeLabel')}</span>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="radio" name="import-mode" checked readOnly />
              {t('import.modeCases')}
            </label>
            <label
              className={[
                'flex items-center gap-1.5',
                items.length >= 2 ? 'cursor-pointer' : 'cursor-not-allowed opacity-50',
              ].join(' ')}
              title={items.length >= 2 ? undefined : t('import.modeStackHint')}
            >
              <input
                type="radio"
                name="import-mode"
                checked={false}
                disabled={items.length < 2}
                onChange={() => onAsStack(items.map((it) => it.file))}
              />
              {t('import.modeStack')}
            </label>
          </div>
        )}
        <label
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragOver(false)
            void addFiles(e.dataTransfer.files)
          }}
          className={[
            'block cursor-pointer rounded-[var(--radius-card)] border-2 border-dashed px-6 py-6 text-center transition-colors',
            dragOver ? 'border-accent bg-surface-2' : 'border-border',
          ].join(' ')}
        >
          <input
            type="file"
            accept={onPresentation ? `image/*,${[...PPTX_EXTENSIONS, ...LEGACY_EXTENSIONS].join(',')}` : 'image/*'}
            multiple
            className="hidden"
            onChange={(e) => void addFiles(e.target.files)}
          />
          <div className="mb-1 text-2xl">🗂️</div>
          <div className="text-text-muted text-[13px]">
            {t('import.dropHint')}
          </div>
          <div className="text-text-muted mt-1 text-[11px]">
            {t('import.dropNote')}
          </div>
        </label>

        {busy && (
          <div className="text-text-muted text-center text-[13px]">{t('import.loading')}</div>
        )}

        <FilenameSplitControl
          enabled={settings.filenameSplitEnabled}
          separator={settings.filenameSeparator}
          exampleName={items[0]?.rawName}
          onChange={changeSplit}
        />

        {ordered.length > 0 && items.length > 0 && (
          <div>
            <span className={labelClass}>{t('import.batchTags')}</span>
            <div className="flex flex-col gap-2.5">
              {ordered.map((group) => {
                const selected = groupValues[group.id] ?? []
                const available = group.values.filter((v) => !selected.includes(v))
                return (
                  <div key={group.id} className="flex items-start gap-2">
                    <select
                      className={inputClass}
                      value=""
                      onChange={(e) => addGroupValue(group.id, e.target.value)}
                    >
                      <option value="">
                        {t('import.groupAdd', { name: group.name })}
                      </option>
                      {available.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                    {selected.length > 0 && (
                      <div className="flex flex-1 flex-wrap gap-1.5 pt-1.5">
                        {selected.map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => removeGroupValue(group.id, v)}
                            className="bg-tag-bg rounded-[3px] border px-2 py-0.5 text-[11px]"
                            style={{ borderColor: `${group.colorHex}66`, color: readable(group.colorHex) }}
                          >
                            {v} ×
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {items.length > 0 && (
          <span className={labelClass}>
            {t('import.preview', { count: items.length })}
          </span>
        )}
        {items.length > 0 && (
          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}
          >
            {items.map((it) => (
              <div
                key={it.id}
                className="border-border bg-surface-2 group/item relative overflow-hidden rounded-[var(--radius-card)] border"
              >
                <img src={it.url} alt={it.title} className="block aspect-square w-full bg-black object-cover" />
                <button
                  type="button"
                  onClick={() => removeItem(it.id)}
                  aria-label={t('import.removeLabel')}
                  title={t('import.removeTitle')}
                  className="bg-bg/80 text-text hover:text-danger absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full text-sm leading-none opacity-0 transition-opacity group-hover/item:opacity-100"
                >
                  ×
                </button>
                <div className="p-1.5">
                  <EditableText
                    value={it.title}
                    onCommit={(v) =>
                      setItems((prev) =>
                        prev.map((x) =>
                          x.id === it.id ? { ...x, title: v, edited: true } : x,
                        ),
                      )
                    }
                    className="bg-bg border-border text-text focus:border-accent w-full rounded-[3px] border px-1.5 py-1 text-[12px] outline-none"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}

/**
 * Sichtbares Steuerelement für die Dateinamen-Aufteilung direkt im Import-Dialog
 * (statt nur stiller Settings-Schalter): An/Aus + Trennzeichen, plus eine kurze
 * Live-Vorschau, wie ein Beispiel-Dateiname in Titel + Notiz zerlegt würde. Die
 * Wahl wird über onChange→updateSettings persistiert (beim nächsten Import
 * vorausgewählt) und teilt bereits geladene Einträge sofort neu auf.
 */
function FilenameSplitControl({
  enabled,
  separator,
  exampleName,
  onChange,
}: {
  enabled: boolean
  separator: string
  /** Realer Dateiname aus dem Batch für die Vorschau; sonst generisches Beispiel. */
  exampleName?: string
  onChange: (enabled: boolean, separator: string) => void
}) {
  const t = useT()
  const example = exampleName ?? t('import.exampleFilename')
  const preview = splitFilename(example, { enabled, separator })
  const noteLines = preview.notes ? preview.notes.split('\n') : []

  return (
    <div className="border-border bg-surface-2 rounded-[var(--radius-card)] border p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="text-text flex cursor-pointer items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => onChange(e.target.checked, separator)}
          />
          {t('import.splitLabel')}
        </label>
        <div className="flex items-center gap-2">
          <label
            htmlFor="batch-fn-sep"
            className={[
              'text-text-muted text-[13px] transition-opacity',
              enabled ? '' : 'opacity-40',
            ].join(' ')}
          >
            {t('import.separator')}
          </label>
          <input
            id="batch-fn-sep"
            value={separator}
            disabled={!enabled}
            onChange={(e) => onChange(enabled, e.target.value)}
            className="bg-bg border-border text-text focus:border-accent w-14 rounded-[var(--radius-card)] border px-2 py-1 text-center text-[13px] outline-none transition-colors disabled:opacity-40"
          />
        </div>
      </div>

      {/* Kurze Live-Vorschau am Beispiel-Dateinamen (Titel | Notiz). */}
      <div className="text-text-muted mt-2.5 text-[12px]">
        <span>{t('import.example')}</span>
        <span className="font-mono">{example}</span>
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px]">
        <span>
          <span className="text-text-muted text-xs uppercase">{t('import.previewTitle')}</span>{' '}
          <span className="text-text">
            {preview.title || (
              <span className="text-text-muted italic">{t('import.empty')}</span>
            )}
          </span>
        </span>
        <span>
          <span className="text-xs uppercase text-[color:var(--color-note)]">
            {t('import.previewNote')}
          </span>{' '}
          {noteLines.length > 0 ? (
            <span className="text-note">{noteLines.join(' · ')}</span>
          ) : (
            <span className="text-text-muted italic">{t('import.empty')}</span>
          )}
        </span>
      </div>
    </div>
  )
}

