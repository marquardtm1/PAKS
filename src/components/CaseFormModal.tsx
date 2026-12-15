import { useEffect, useRef, useState } from 'react'
import type { Case, FieldDef, Settings, TagGroup } from '@/lib/types'
import {
  NOTES_FIELD_ID,
  cleanFieldValues,
  effectivePlaceholder,
  visibleFields,
} from '@/lib/fields'
import { FIELD_ROWS_DEFAULT } from '@/lib/fieldOps'
import { cleanFilename, splitFilename } from '@/lib/image'
import { extractVideoThumbnail, normalizeVideoPath } from '@/lib/video'
import { buildItem, primaryItem } from '@/lib/caseMedia'
import { mediaService } from '@/lib/persistence/mediaService'
import { useMediaUrl } from '@/hooks/useMediaUrl'
import { useT } from '@/i18n/useT'
import { Modal, ModalButton } from './Modal'
import { MediaDropZone } from './MediaDropZone'

/** Eingabedaten eines neuen Falls (ohne id/Zeitstempel — die setzt der Aufrufer). */
export type NewCaseInput = Pick<
  Case,
  | 'title'
  | 'fields'
  | 'items'
  | 'groupValues'
  | 'freeTags'
  | 'fileModified'
>

/** Eine im Bild-Speicher abgelegte Datei, auf die das Formular verweist. */
interface StoredRef {
  hash: string
  mime: string
  /** Größe in Bytes, falls bekannt (nur frisch gewählte Dateien). */
  size?: number
}

/** Datei im Bild-Speicher ablegen und als Verweis zurückgeben. */
async function storeFile(data: Blob): Promise<StoredRef> {
  const { hash, mime, size } = await mediaService.put(data)
  return { hash, mime, size }
}

const inputClass =
  'bg-bg border-border text-text focus:border-accent w-full rounded-[var(--radius-card)] border px-2.5 py-2 text-[13px] outline-none transition-colors'
const labelClass =
  'text-text-muted mb-1.5 block text-xs font-semibold uppercase tracking-[0.06em]'

/**
 * Feste Höhe der Bild-/Video-Ablageflächen. WICHTIG gegen Fehlklicks: Erscheint
 * eine Vorschau erst nach dem Ablegen (asynchron: speichern → laden → decodieren),
 * darf das Formular dabei NICHT wachsen — sonst springt der zentrierte Dialog,
 * der Speichern-Knopf rutscht weg und ein Klick darauf landet auf dem Inhalt,
 * der jetzt dort liegt (z. B. dieser Ablagefläche → Datei-Dialog öffnet sich).
 */
const MEDIA_ZONE_FIXED = 'flex h-[280px] flex-col items-center justify-center overflow-hidden'

/** Wie inputClass, aber mit roter Umrandung bei Validierungsfehler. */
function inputClassError(hasError: boolean): string {
  return [
    'bg-bg text-text w-full rounded-[var(--radius-card)] border px-2.5 py-2 text-[13px] outline-none transition-colors',
    hasError
      ? 'border-danger focus:border-danger'
      : 'border-border focus:border-accent',
  ].join(' ')
}

/** Eingabe für ein strukturiertes Feld (ein- oder mehrzeilig, Höhe aus der Felddefinition). */
function FieldInput({
  def,
  value,
  onChange,
  placeholder,
  privateTitle,
  readOnly = false,
}: {
  def: FieldDef
  value: string
  onChange: (text: string) => void
  placeholder: string
  privateTitle: string
  /** Paket-Fall: Inhalt nur anzeigen. */
  readOnly?: boolean
}) {
  const id = `cf-field-${def.id}`
  const isNotes = def.id === NOTES_FIELD_ID
  const fieldClass = isNotes
    ? 'bg-note-bg border-note-border text-note focus:border-note w-full rounded-[var(--radius-card)] border px-2.5 py-2 text-[13px] outline-none transition-colors'
    : inputClass
  return (
    <div>
      <label
        className={
          isNotes
            ? 'mb-1.5 block text-xs font-semibold tracking-[0.06em] text-[color:var(--color-note)] uppercase'
            : labelClass
        }
        htmlFor={id}
      >
        {isNotes && '📝 '}
        {def.name}
        {def.private && (
          <span className="ml-1.5 normal-case" title={privateTitle} aria-label={privateTitle}>
            🔒
          </span>
        )}
      </label>
      {def.multiline ? (
        <textarea
          id={id}
          rows={def.rows ?? FIELD_ROWS_DEFAULT}
          className={`${fieldClass} resize-y${readOnly ? ' opacity-70' : ''}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={readOnly ? undefined : placeholder || undefined}
          readOnly={readOnly}
        />
      ) : (
        <input
          id={id}
          className={`${fieldClass}${readOnly ? ' opacity-70' : ''}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={readOnly ? undefined : placeholder || undefined}
          readOnly={readOnly}
        />
      )}
    </div>
  )
}

/** Kurzer roter Hinweistext unter einem Pflichtfeld; rendert nichts ohne Fehler. */
function FieldHint({ message }: { message?: string }) {
  if (!message) return null
  return <p className="text-danger mt-1 text-[11px] font-medium">{message}</p>
}

export type FormRegister = 'case' | 'text' | 'video'

type DropZoneId = 'image' | 'embed' | 'videoForThumbnail' | 'thumbnail'
const ZONE_KIND: Record<DropZoneId, 'image' | 'video'> = {
  image: 'image',
  embed: 'video',
  videoForThumbnail: 'video',
  thumbnail: 'image',
}

const REGISTER_TABS: { key: FormRegister; label: string }[] = [
  { key: 'case', label: '🩻 Bild' },
  { key: 'video', label: '🎬 Video' },
]

/** Video-Untermodus: eingebettet (abspielbar) oder per Pfad referenziert. */
type VideoMode = 'embed' | 'reference'

/**
 * Ab dieser Dateigröße warnt das Einbetten deutlich (vergrößert Datenordner und
 * Sicherung, verlangsamt das Speichern von Sicherungen) und empfiehlt den
 * Pfad-Weg. Fortfahren bleibt möglich.
 */
const EMBED_WARN_BYTES = 50 * 1024 * 1024

/**
 * Anlege-/Bearbeiten-Formular mit drei Registern: Bild (mit Bild), Video
 * (Verweis + Vorschaubild) und Textfall (ohne Bild). Das aktive Register ist
 * interner Zustand und beim Wechsel verlustfrei: alle gemeinsamen Angaben
 * (Titel, Textfelder, Tags) sowie Bild und Video-Pfad bleiben
 * erhalten; erst beim Speichern bestimmt das aktive Register die Endform des
 * Falls. `mode` ist nur das Start-Register (Default beim Neuanlegen: Bild;
 * beim Bearbeiten: das zum Fall passende Register). Tag-Gruppen werden
 * dynamisch aus tagGroups gerendert; pro Gruppe sind mehrere Werte wählbar.
 */
export function CaseFormModal({
  mode,
  tagGroups,
  fieldDefs,
  settings,
  initial,
  packageName,
  personalNote = '',
  onSubmit,
  onClose,
}: {
  mode: FormRegister
  tagGroups: TagGroup[]
  fieldDefs: FieldDef[]
  settings: Settings
  /** Vorhandener Fall zum Bearbeiten; gesetzt → Edit-Modus (Felder vorbefüllt). */
  initial?: Case
  /**
   * Gesetzt → Paket-Fall aus diesem Paket: Inhalt schreibgeschützt (nur
   * Anzeige), änderbar sind Tags und die eigene Notiz.
   */
  packageName?: string
  /** Eigene Notiz zum Paket-Fall (eigene Ebene neben dem Fall). */
  personalNote?: string
  onSubmit: (data: NewCaseInput, personalNote?: string) => void
  onClose: () => void
}) {
  // Aktives Register als interner Zustand → Tab-Wechsel ohne Datenverlust.
  const [register, setRegister] = useState<FormRegister>(mode)
  const isNote = register === 'text'
  const isVideo = register === 'video'
  const isEditing = initial != null
  const locked = initial != null && packageName != null
  const [note, setNote] = useState(personalNote)
  const t = useT()
  // Titelbild des Bestandsfalls: Art, Datei, Vorschaubild, Pfad.
  const initialItem = initial ? primaryItem(initial) : undefined
  const [title, setTitle] = useState(initial?.title ?? '')
  // Werte ALLER Felder des Falls — auch ausgeblendeter: Sie werden nicht
  // angezeigt, aber unverändert mitgespeichert (nichts geht verloren).
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() => ({
    ...(initial?.fields ?? {}),
  }))
  const setFieldValue = (id: string, text: string) =>
    setFieldValues((prev) => ({ ...prev, [id]: text }))
  // Bild (Register Bild) bzw. Vorschaubild (Register Video) — beides als
  // Verweis auf eine bereits im Bild-Speicher abgelegte Datei.
  const [image, setImage] = useState<StoredRef | null>(() => {
    if (!initialItem) return null
    if (initialItem.kind === 'image' && initialItem.media) {
      return { hash: initialItem.media, mime: initialItem.mime ?? '' }
    }
    if (initialItem.poster) return { hash: initialItem.poster, mime: 'image/jpeg' }
    return null
  })
  const imageUrl = useMediaUrl(image?.hash)
  const [filename, setFilename] = useState('')
  const [fileModified, setFileModified] = useState<number | undefined>(
    initial?.fileModified,
  )
  // Video-Fall: Untermodus + die zwei sich ausschließenden Datenträger.
  //  - embed:     video (Datei im Bild-Speicher) ist die definierende Eigenschaft
  //  - reference: videoPath (manuell, Browser liest ihn nicht aus der Auswahl)
  // Start-Modus aus dem Bestandsfall ableiten (Pfad-Fall → reference), Default
  // beim Neuanlegen ist „einbetten".
  const [videoMode, setVideoMode] = useState<VideoMode>(
    initialItem?.kind === 'video-ref' ? 'reference' : 'embed',
  )
  const [videoData, setVideoData] = useState<StoredRef | null>(() =>
    initialItem?.kind === 'video' && initialItem.media
      ? { hash: initialItem.media, mime: initialItem.mime ?? '' }
      : null,
  )
  const videoUrl = useMediaUrl(videoData?.hash)
  const [videoPath, setVideoPath] = useState(initialItem?.path ?? '')
  const [extracting, setExtracting] = useState(false)
  const [extractError, setExtractError] = useState<string | null>(null)
  const videoPathRef = useRef<HTMLInputElement>(null)
  const embedDropRef = useRef<HTMLDivElement>(null)
  // Strg+V-Ziel: die zuletzt angeklickte Ablagefläche. Bleibt beim Wechsel in
  // den Explorer erhalten (Fenster-Blur), endet erst, wenn im Formular ein
  // anderes Element den Fokus bekommt.
  const [selectedZone, setSelectedZone] = useState<DropZoneId | null>(null)
  const [zoneNotice, setZoneNotice] = useState<{ zone: DropZoneId; text: string } | null>(null)
  // Generation der Vorschaubild-Quelle: Eine laufende automatische Extraktion
  // darf ein inzwischen manuell gesetztes (eingefügtes) Vorschaubild nicht
  // überschreiben — nur das zuletzt angestoßene Ergebnis gilt.
  const thumbGen = useRef(0)
  const [groupValues, setGroupValues] = useState<Record<string, string[]>>(
    () => ({ ...(initial?.groupValues ?? {}) }),
  )
  const [freeTags, setFreeTags] = useState<string[]>(() => [
    ...(initial?.freeTags ?? []),
  ])
  const [tagInput, setTagInput] = useState('')
  // Erst nach einem Speicherversuch Pflichtfelder rot markieren (nicht vorher
  // anschreien). Die Fehler werden aus dem aktuellen Zustand abgeleitet, also
  // verschwindet eine Markierung, sobald das Feld ausgefüllt ist.
  const [showErrors, setShowErrors] = useState(false)
  // Anzahl laufender Ablagen im Bild-Speicher. Solange > 0, ist Speichern
  // gesperrt — sonst würde ein Fall ohne das gerade abgelegte Bild gespeichert.
  const [storing, setStoring] = useState(0)
  async function store(data: Blob): Promise<StoredRef> {
    setStoring((n) => n + 1)
    try {
      return await storeFile(data)
    } finally {
      setStoring((n) => n - 1)
    }
  }
  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    titleRef.current?.focus()
  }, [])

  async function handleFile(file: File | undefined | null) {
    if (!file || !file.type.startsWith('image/')) return
    const { title: splitTitle, notes: splitNotes } = splitFilename(file.name, {
      enabled: settings.filenameSplitEnabled,
      separator: settings.filenameSeparator,
    })
    setFilename(cleanFilename(file.name))
    setFileModified(file.lastModified || undefined)
    setImage(await store(file))
    // Titel/Notizen aus dem Dateinamen vorbelegen, solange noch leer (nicht
    // überschreiben, falls der Nutzer bereits getippt hat).
    setTitle((prev) => (prev.trim() ? prev : splitTitle))
    if (splitNotes) {
      setFieldValues((prev) =>
        prev[NOTES_FIELD_ID]?.trim() ? prev : { ...prev, [NOTES_FIELD_ID]: splitNotes },
      )
    }
  }

  // Vorschaubild im Video-Modus manuell setzen (Screenshot per Upload/Paste) —
  // ohne Titel/Notizen zu verändern (anders als handleFile im Bild-Modus).
  async function setThumbnailFromImage(file: File | undefined | null) {
    if (!file || !file.type.startsWith('image/')) return
    const gen = ++thumbGen.current
    const stored = await store(file)
    if (gen !== thumbGen.current) return
    setImage(stored)
    setExtractError(null)
  }

  // Videodatei EINBETTEN: ganze Datei im Bild-Speicher ablegen (videoData)
  // + Standbild als Vorschau extrahieren. Vor dem Einbetten großer Dateien
  // deutlich warnen (Datendatei/Export). Der Nutzer kann trotzdem fortfahren.
  async function handleEmbedVideoFile(file: File | undefined | null) {
    if (!file || !file.type.startsWith('video/')) return
    if (file.size > EMBED_WARN_BYTES) {
      const mb = Math.round(file.size / (1024 * 1024))
      const ok = window.confirm(t('caseForm.embedLargeVideoConfirm', { mb }))
      if (!ok) return
    }
    const { title: splitTitle } = splitFilename(file.name, {
      enabled: settings.filenameSplitEnabled,
      separator: settings.filenameSeparator,
    })
    setFilename(cleanFilename(file.name))
    setFileModified(file.lastModified || undefined)
    setTitle((prev) => (prev.trim() ? prev : splitTitle))
    setExtractError(null)
    setExtracting(true)
    const gen = ++thumbGen.current
    try {
      setVideoData(await store(file))
      // Thumbnail best-effort aus derselben Datei (Poster + Kachelvorschau).
      try {
        const thumb = await store(await extractVideoThumbnail(file))
        if (gen === thumbGen.current) setImage(thumb)
      } catch {
        setExtractError(
          'Video eingebettet, aber automatische Vorschau nicht möglich (Format/Codec?). Bitte Vorschaubild unten manuell wählen.',
        )
      }
    } finally {
      setExtracting(false)
    }
  }

  // Videodatei wählen → frühen Frame als Thumbnail extrahieren (Best-Effort).
  // Scheitert die Extraktion (Format/Codec/Timeout), sauberer Hinweis → manuell.
  async function handleVideoFile(file: File | undefined | null) {
    if (!file) return
    const { title: splitTitle } = splitFilename(file.name, {
      enabled: settings.filenameSplitEnabled,
      separator: settings.filenameSeparator,
    })
    setFilename(cleanFilename(file.name))
    setFileModified(file.lastModified || undefined)
    setTitle((prev) => (prev.trim() ? prev : splitTitle))
    setExtractError(null)
    setExtracting(true)
    const gen = ++thumbGen.current
    try {
      const thumb = await store(await extractVideoThumbnail(file))
      if (gen === thumbGen.current) setImage(thumb)
    } catch {
      setExtractError(
        'Automatische Vorschau nicht möglich (Format/Codec?). Bitte Vorschaubild manuell wählen.',
      )
    } finally {
      setExtracting(false)
    }
  }

  // Strg+V: landet IMMER in der ausgewählten Ablagefläche; ist keine
  // ausgewählt, in der Standardfläche des Modus (Bild-Register → Bild; Video-
  // Register → Bild als Vorschaubild, Video in die Video-Fläche des Untermodus).
  // Passt der Dateityp nicht zur ausgewählten Fläche, kommt dort ein Hinweis —
  // die Datei wird NICHT stillschweigend in eine andere Fläche umgeleitet.
  function routePastedFile(file: File) {
    const kind = file.type.startsWith('video/') ? 'video' : 'image'
    const videoZone: DropZoneId = videoMode === 'embed' ? 'embed' : 'videoForThumbnail'
    const available: DropZoneId[] = isVideo ? [videoZone, 'thumbnail'] : ['image']
    const target =
      selectedZone && available.includes(selectedZone)
        ? selectedZone
        : kind === 'video'
          ? isVideo
            ? videoZone
            : null
          : isVideo
            ? 'thumbnail'
            : 'image'
    if (!target) return
    if (ZONE_KIND[target] !== kind) {
      setZoneNotice({
        zone: target,
        text: t(kind === 'video' ? 'caseForm.zoneImagesOnly' : 'caseForm.zoneVideosOnly'),
      })
      return
    }
    setZoneNotice(null)
    if (target === 'image') void handleFile(file)
    else if (target === 'thumbnail') void setThumbnailFromImage(file)
    else if (target === 'embed') void handleEmbedVideoFile(file)
    else void handleVideoFile(file)
  }
  // Der Listener hängt einmal am Dokument; er ruft immer die aktuelle Fassung
  // (aktueller Modus + Auswahl), statt bei jeder Änderung neu registriert zu werden.
  const routeRef = useRef(routePastedFile)
  routeRef.current = routePastedFile

  useEffect(() => {
    if (isNote) return
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        if (item.kind !== 'file') continue
        if (!item.type.startsWith('image/') && !item.type.startsWith('video/')) continue
        const blob = item.getAsFile()
        if (!blob) continue
        e.preventDefault()
        routeRef.current(
          blob.name ? blob : new File([blob], 'Screenshot', { type: blob.type }),
        )
        return
      }
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [isNote])

  // Auswahl endet, sobald im Formular etwas anderes den Fokus bekommt (Titel,
  // Felder …). Ein Fenster-Wechsel (Explorer) löst KEIN focusin aus → bleibt.
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.closest?.('[data-drop-zone]')) return
      setSelectedZone(null)
    }
    document.addEventListener('focusin', onFocusIn)
    return () => document.removeEventListener('focusin', onFocusIn)
  }, [])

  // Hilfen für die Ablageflächen-Props.
  const zoneProps = (id: DropZoneId) => ({
    selected: selectedZone === id,
    onSelect: () => {
      setSelectedZone(id)
      setZoneNotice(null)
    },
    notice: zoneNotice?.zone === id ? zoneNotice.text : null,
  })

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

  function addTag() {
    const v = tagInput.trim()
    if (v && !freeTags.includes(v)) setFreeTags((prev) => [...prev, v])
    setTagInput('')
  }

  // Fehlende Pflichtfelder je nach Register/Modus sammeln → field-key → Hinweis.
  // Bewusst aus dem aktuellen Zustand abgeleitet (kein eigener Fehler-State pro
  // Feld): füllt der Nutzer ein Feld, fällt der Eintrag beim nächsten Render weg.
  function collectErrors(): Record<string, string> {
    const e: Record<string, string> = {}
    if (!title.trim()) e.title = 'Titel erforderlich'
    if (isVideo && videoMode === 'embed' && !videoData) {
      e.videoData = 'Videodatei zum Einbetten erforderlich'
    }
    if (isVideo && videoMode === 'reference' && !normalizeVideoPath(videoPath)) {
      e.videoPath = 'Pfad erforderlich'
    }
    // Als Pflicht markierte Tag-Gruppen (Stern im Label) brauchen ≥ 1 Wert.
    for (const group of tagGroups) {
      if (group.required && (groupValues[group.id]?.length ?? 0) === 0) {
        e[`group:${group.id}`] = `${group.name} erforderlich`
      }
    }
    return e
  }

  function submit() {
    if (storing > 0) return
    const errors = collectErrors()
    if (Object.keys(errors).length > 0) {
      // Felder rot markieren statt still nichts zu tun; auf das erste fehlende
      // fokussierbare Feld springen (Gruppen werden nur visuell markiert).
      setShowErrors(true)
      if (errors.title) titleRef.current?.focus()
      else if (errors.videoData) embedDropRef.current?.focus()
      else if (errors.videoPath) videoPathRef.current?.focus()
      return
    }
    if (locked && initial) {
      // Inhalt bleibt unverändert (der Schreibschutz würde ihn ohnehin verwerfen).
      const lockedGroups: Record<string, string[]> = {}
      for (const [k, v] of Object.entries(groupValues)) {
        if (v.length) lockedGroups[k] = v
      }
      onSubmit(
        {
          title: initial.title,
          fields: initial.fields,
          items: initial.items,
          groupValues: lockedGroups,
          freeTags,
          fileModified: initial.fileModified,
        },
        note,
      )
      onClose()
      return
    }
    const trimmedPath = normalizeVideoPath(videoPath)
    const embedding = isVideo && videoMode === 'embed'
    const referencing = isVideo && videoMode === 'reference'
    // Textfall-Register speichert kein Bild — vor versehentlichem Bildverlust warnen.
    if (isNote && image) {
      const ok = window.confirm(t('caseForm.textCaseDropsImageConfirm'))
      if (!ok) return
    }
    // Bildfolge aus dem aktiven Register bauen. Weitere Folgen-Elemente (später:
    // Stapel) bleiben erhalten; das Textfall-Register speichert keine Bilder.
    // buildItem behält ID + Annotationen, solange dasselbe Bild/Video bleibt.
    let primary: Case['items'][number] | null = null
    if (embedding && videoData) {
      primary = buildItem(
        { kind: 'video', media: videoData.hash, mime: videoData.mime, poster: image?.hash },
        initialItem,
      )
    } else if (referencing) {
      primary = buildItem(
        { kind: 'video-ref', path: trimmedPath, poster: image?.hash },
        initialItem,
      )
    } else if (!isVideo && !isNote && image) {
      primary = buildItem({ kind: 'image', media: image.hash, mime: image.mime }, initialItem)
    }
    const rest = initial?.items.slice(1) ?? []
    const items = isNote || !primary ? [] : [primary, ...rest]
    // Leere Gruppen-Arrays nicht mitschleppen.
    const cleanedGroups: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(groupValues)) {
      if (v.length) cleanedGroups[k] = v
    }
    onSubmit({
      title: title.trim(),
      fields: cleanFieldValues(fieldValues),
      items,
      groupValues: cleanedGroups,
      freeTags,
      fileModified: isNote ? undefined : fileModified,
    })
    onClose()
  }

  const ordered = [...tagGroups].sort((a, b) => a.order - b.order)
  // Nach einem Speicherversuch live aus dem Zustand neu berechnet (siehe submit).
  const errors: Record<string, string> = showErrors ? collectErrors() : {}

  return (
    <Modal
      title={
        locked
          ? t('caseForm.titlePackageCase')
          : isEditing
          ? isVideo
            ? 'Video-Fall bearbeiten'
            : isNote
              ? t('caseForm.titleEditText')
              : 'Fall bearbeiten'
          : isVideo
            ? 'Neuer Video-Fall'
            : isNote
              ? t('caseForm.titleNewText')
              : 'Neuer Fall'
      }
      onClose={onClose}
      footer={
        <>
          <ModalButton onClick={onClose}>Abbrechen</ModalButton>
          <ModalButton variant="primary" onClick={submit} disabled={storing > 0}>
            {storing > 0 ? t('caseForm.storingFile') : t('common.save')}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-3.5 p-5">
        {locked && (
          <div className="border-border bg-surface-2 text-text flex gap-2 rounded-[var(--radius-card)] border p-3 text-xs leading-relaxed">
            <span aria-hidden="true">🔒</span>
            <span>{t('caseForm.packageLocked', { name: packageName ?? '' })}</span>
          </div>
        )}

        {/* Register-Umschalter — Wechsel ist verlustfrei (siehe submit). */}
        {!locked && (
        <div className="bg-bg border-border flex gap-1 rounded-[var(--radius-card)] border p-1">
          {[...REGISTER_TABS, { key: 'text' as const, label: t('caseForm.registerText') }].map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setRegister(key)}
              aria-pressed={register === key}
              className={[
                'flex-1 rounded-[calc(var(--radius-card)-3px)] px-3 py-1.5 text-[13px] font-medium transition-colors',
                register === key
                  ? 'bg-accent text-white'
                  : 'text-text-muted hover:text-text',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
        </div>
        )}

        {!locked && register === 'case' && (
          <div>
            <span className={labelClass}>Bild</span>
            <MediaDropZone
              accept="image/*"
              onFile={(f) => void handleFile(f)}
              {...zoneProps('image')}
              className={MEDIA_ZONE_FIXED}
            >
              <div className="mb-1 text-2xl">🩻</div>
              <div className="text-text-muted text-[13px]">{t('caseForm.imageZoneHint')}</div>
              <div className="text-text-muted mt-1 text-[11px]">
                {t('caseForm.imageZoneScreenshot')}
              </div>
              {imageUrl && (
                <>
                  <img
                    src={imageUrl}
                    alt=""
                    className="mx-auto mt-2.5 max-h-[140px] min-h-0 rounded-[var(--radius-card)] object-contain"
                  />
                  {filename && (
                    <div className="text-accent mt-1.5 text-[11px]">
                      Dateiname: „{filename}"
                    </div>
                  )}
                </>
              )}
            </MediaDropZone>
          </div>
        )}

        {!locked && isVideo && (
          <>
            {/* Untermodus: einbetten (abspielbar) oder per Pfad referenzieren. */}
            <div className="bg-bg border-border flex gap-1 rounded-[var(--radius-card)] border p-1">
              {(
                [
                  { key: 'embed', label: '⬇ Video einbetten' },
                  { key: 'reference', label: '🔗 Per Pfad referenzieren' },
                ] as { key: VideoMode; label: string }[]
              ).map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setVideoMode(key)}
                  aria-pressed={videoMode === key}
                  className={[
                    'flex-1 rounded-[calc(var(--radius-card)-3px)] px-3 py-1.5 text-[12px] font-medium transition-colors',
                    videoMode === key
                      ? 'bg-accent text-white'
                      : 'text-text-muted hover:text-text',
                  ].join(' ')}
                >
                  {label}
                </button>
              ))}
            </div>

            {videoMode === 'embed' ? (
              /* Einbetten: Videodatei wird in PAKS gespeichert + abspielbar. */
              <div>
                <span className={labelClass}>Videodatei einbetten</span>
                <MediaDropZone
                  zoneRef={embedDropRef}
                  accept="video/*"
                  onFile={(f) => void handleEmbedVideoFile(f)}
                  {...zoneProps('embed')}
                  error={!!errors.videoData}
                  className={MEDIA_ZONE_FIXED}
                >
                  {videoData ? (
                    <>
                      <video
                        src={videoUrl ?? undefined}
                        controls
                        className="mx-auto max-h-[180px] min-h-0 rounded-[var(--radius-card)] bg-black"
                      />
                      <div className="text-accent mt-2 text-[12px]">
                        {videoData.size != null
                          ? t('caseForm.videoEmbeddedWithSize', {
                              mb: Math.max(1, Math.round(videoData.size / (1024 * 1024))),
                            })
                          : t('caseForm.videoEmbedded')}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mb-1 text-2xl">🎬</div>
                      <div className="text-text-muted text-[13px]">
                        {extracting
                          ? 'Video wird eingebettet …'
                          : t('caseForm.embedZoneHint')}
                      </div>
                      <div className="text-text-muted mt-1 text-[11px]">
                        Bleibt lokal. Große Videos (&gt; 50 MB) vergrößern die
                        Datendatei spürbar — dann lieber „Per Pfad referenzieren".
                      </div>
                    </>
                  )}
                </MediaDropZone>
                <FieldHint message={errors.videoData} />
              </div>
            ) : (
              <>
                {/* Referenzieren: nur Standbild lokal erzeugen, Video bleibt extern. */}
                <div>
                  <span className={labelClass}>Videodatei → Vorschaubild</span>
                  <MediaDropZone
                    accept="video/*"
                    onFile={(f) => void handleVideoFile(f)}
                    {...zoneProps('videoForThumbnail')}
                    className="block"
                  >
                    <div className="mb-1 text-2xl">🎬</div>
                    <div className="text-text-muted text-[13px]">
                      {t('caseForm.referenceZoneHint')}
                    </div>
                    <div className="text-text-muted mt-1 text-[11px]">
                      Das Video wird <strong>nicht gespeichert</strong>, nur das
                      Vorschaubild. Den Pfad bitte unten eintragen.
                    </div>
                  </MediaDropZone>
                </div>

                {/* Pfad — manuell (Browser kann ihn nicht aus der Auswahl lesen). */}
                <div>
                  <label className={labelClass} htmlFor="cf-videopath">
                    Pfad zur Videodatei
                  </label>
                  <input
                    id="cf-videopath"
                    ref={videoPathRef}
                    className={inputClassError(!!errors.videoPath)}
                    value={videoPath}
                    onChange={(e) => setVideoPath(e.target.value)}
                    onBlur={() => setVideoPath((p) => normalizeVideoPath(p))}
                    placeholder={'z. B. C:\\Users\\…\\Vorlesung.mp4'}
                    spellCheck={false}
                  />
                  <FieldHint message={errors.videoPath} />
                  <p className="text-text-muted mt-1 text-[11px] leading-relaxed opacity-70">
                    Absoluter Pfad (in Windows per Rechtsklick → „Als Pfad
                    kopieren"). Bricht, wenn die Datei verschoben/umbenannt wird
                    oder auf einem anderen Rechner liegt.
                  </p>
                </div>
              </>
            )}

            {/* Vorschaubild: automatisch (oben) oder manuell überschreiben. */}
            <div>
              <span className={labelClass}>Vorschaubild</span>
              <MediaDropZone
                accept="image/*"
                onFile={(f) => void setThumbnailFromImage(f)}
                {...zoneProps('thumbnail')}
                className={MEDIA_ZONE_FIXED}
              >
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt=""
                    className="mx-auto max-h-[180px] min-h-0 rounded-[var(--radius-card)] object-contain"
                  />
                ) : (
                  <div className="text-text-muted text-[13px]">
                    {extracting
                      ? 'Vorschaubild wird erzeugt …'
                      : 'Noch kein Vorschaubild'}
                  </div>
                )}
                <div className="text-text-muted mt-2 text-[11px]">
                  {t('caseForm.thumbnailZoneHint')}
                </div>
              </MediaDropZone>
              {extractError && (
                <p className="text-danger mt-1.5 text-[11px] leading-relaxed">
                  {extractError}
                </p>
              )}
            </div>
          </>
        )}

        <div>
          <label className={labelClass} htmlFor="cf-title">
            Titel / Diagnose
          </label>
          <input
            id="cf-title"
            ref={titleRef}
            className={`${inputClassError(!!errors.title)}${locked ? ' opacity-70' : ''}`}
            value={title}
            readOnly={locked}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="z. B. Lobäre Hirnblutung, MRT T2"
          />
          <FieldHint message={errors.title} />
        </div>

        {ordered.map((group) => {
          const selected = groupValues[group.id] ?? []
          const available = group.values.filter((v) => !selected.includes(v))
          const groupError = errors[`group:${group.id}`]
          return (
            <div key={group.id}>
              <label className={labelClass}>
                <span
                  className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle"
                  style={{ background: group.colorHex }}
                />
                {group.name}
                {group.required && <span className="text-danger ml-1">*</span>}
              </label>
              <select
                className={inputClassError(!!groupError)}
                value=""
                onChange={(e) => addGroupValue(group.id, e.target.value)}
              >
                <option value="">– hinzufügen –</option>
                {available.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <FieldHint message={groupError} />
              {selected.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selected.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => removeGroupValue(group.id, v)}
                      className="bg-tag-bg rounded-[3px] border px-2 py-0.5 text-[11px]"
                      style={{ borderColor: `${group.colorHex}66`, color: group.colorHex }}
                    >
                      {v} ×
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}

        {/* Strukturierte Felder (Einstellungen → Felder): sichtbare in ihrer
            Reihenfolge; ausgeblendete werden nicht gezeigt, ihre Werte aber
            unverändert mitgespeichert. Das Notizfeld behält sein Goldgelb. */}
        {visibleFields(fieldDefs).map((def) => (
          <FieldInput
            key={def.id}
            def={def}
            value={fieldValues[def.id] ?? ''}
            onChange={(text) => setFieldValue(def.id, text)}
            placeholder={effectivePlaceholder(def, t)}
            privateTitle={t('caseForm.privateField')}
            readOnly={locked}
          />
        ))}

        {locked && (
          <div>
            <label
              className="mb-1.5 block text-xs font-semibold tracking-[0.06em] text-[color:var(--color-note)] uppercase"
              htmlFor="cf-personal-note"
            >
              📝 {t('caseForm.personalNote')}
            </label>
            <textarea
              id="cf-personal-note"
              rows={4}
              className="bg-note-bg border-note-border text-note focus:border-note w-full resize-y rounded-[var(--radius-card)] border px-2.5 py-2 text-[13px] outline-none transition-colors"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('caseForm.personalNotePlaceholder')}
            />
          </div>
        )}

        <div>
          <label className={labelClass} htmlFor="cf-tag">
            Eigene Stichworte
          </label>
          <div className="flex gap-2">
            <input
              id="cf-tag"
              className={inputClass}
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addTag()
                }
              }}
              placeholder="Stichwort eingeben + Enter"
            />
            <ModalButton onClick={addTag}>+</ModalButton>
          </div>
          {freeTags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {freeTags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFreeTags((prev) => prev.filter((x) => x !== t))}
                  className="bg-tag-bg border-border text-text hover:border-danger hover:text-danger rounded-[3px] border px-2 py-0.5 text-[11px]"
                >
                  {t} ×
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
