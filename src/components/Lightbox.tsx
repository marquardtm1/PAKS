import { Fragment, useEffect, useRef, useState } from 'react'
import type { Annotation, AnnotationColor, Case, FieldDef, TagGroup } from '@/lib/types'
import { filledVisibleFields, withPersonalNote } from '@/lib/fields'
import type { PersonalNotes } from '@/lib/filter'
import { useT } from '@/i18n/useT'
import { useHeaderLayout } from '@/hooks/useHeaderLayout'
import { FieldTextList } from './FieldTexts'
import { CaseSidePanel, PanelIcon, PanelSection } from './CaseSidePanel'
import { caseChips } from '@/lib/tags'
import { normalizeVideoPath, toFileUrl } from '@/lib/video'
import {
  clampSlice,
  coverSliceIndex,
  frameAnnotations,
  hasStack,
  isStack,
  sliceCount,
  type FrameRef,
} from '@/lib/caseMedia'
import { WheelStepper, applySliceNav, stackKey } from '@/lib/stack/navigation'
import { StackStage, type StackTool } from './StackStage'
import { StackTools } from './StackTools'
import { SeriesBar } from './SeriesBar'
import { useMediaUrl } from '@/hooks/useMediaUrl'
import {
  ANNOTATION_COLORS,
  swatchEdge,
  STROKE_WIDTHS,
  DEFAULT_STROKE_PX,
  TEXT_SIZES,
  colorHex,
  computeAnnotationIndices,
  hasLabel,
  moveText,
  resolveTextSize,
} from '@/lib/annotations'
import type { TextEdit, TextEditing, ToolKind } from './AnnotationLayer'
import { uid } from '@/lib/id'
import { MediaStage, type MediaStageHandle } from './MediaStage'
import { TagChip } from './TagChip'
import { PresentationIcon } from './toolbar/icons'
import { SurfaceThemeContext, useReadableText } from '@/hooks/useReadableText'

/** Eintrag der Liste „Markierungen“: Form, Schicht, Index (wie das Bild-Badge). */
interface MarkingEntry {
  a: Annotation
  slice: number
  n: number | null | undefined
}

/**
 * Vollbild-Ansicht eines Falls (PowerPoint-artig). Öffnet sich beim Klick auf
 * eine Kachel und bleibt im aktuell gefilterten Set: Pfeiltasten ←/→ (und die
 * Klick-Pfeile am Rand) blättern zum vorherigen/nächsten Fall, Esc schließt
 * zurück zur Übersicht.
 *
 * Aufbau: oben Titel (Kopfzeile mit Aktionen), darunter links das große Bild,
 * rechts das Seitenpanel „Fall-Infos“ (Kategorien, Textfelder, Markierungen;
 * CaseSidePanel). Das Panel hat eine feste Breite, damit Änderungen an der
 * Markierungsliste das Bild nicht mehr verkleinern (#34). Ein-/ausblenden per
 * Knopf in der Kopfzeile; der Anfangszustand kommt aus den Einstellungen
 * (notesExpandedByDefault). Textfälle zeigen Kategorien und Felder in der Mitte.
 *
 * Serien und Stapel (#41): Ein Fall kann mehrere Serien haben (Serienleiste
 * links, Bild↑/Bild↓). Bei Stapeln blättern ↑/↓, Pos1/Ende, Ziehen mit
 * „Blättern“ und der Schieberegler die Schichten; das Mausrad nur, wenn
 * „Stapel durchblättern“ (S) an ist — sonst wechselt es wie gewohnt den Fall.
 * Markierungen hängen an der Schicht.
 */
/**
 * Vollbild-Ansicht: immer dunkel (CSS-Klasse theme-dark am Wurzelelement), auch
 * im hellen Design; Kinder rechnen lesbare Schriftfarben deshalb für Dunkel.
 */
export function Lightbox(props: React.ComponentProps<typeof LightboxView>) {
  return (
    <SurfaceThemeContext value="dark">
      <LightboxView {...props} />
    </SurfaceThemeContext>
  )
}

function LightboxView({
  cases,
  index,
  tagGroups,
  fieldDefs,
  notesDefaultOpen,
  onIndexChange,
  onEdit,
  onDelete,
  onExportPptx,
  onAnnotationsChange,
  onUndo,
  canUndo,
  onRedo,
  canRedo,
  onClose,
  packageNames,
  isLimitLocked,
  personalNotes,
  stackWheel,
  onStackWheelChange,
  onCoverChange,
}: {
  cases: Case[]
  index: number
  tagGroups: TagGroup[]
  fieldDefs: FieldDef[]
  notesDefaultOpen: boolean
  onIndexChange: (i: number) => void
  onEdit: (c: Case) => void
  onDelete: (id: string) => void
  /** Als PowerPoint exportieren (#45); fehlt = kein Knopf (z. B. in der Übung). */
  onExportPptx?: (c: Case) => void
  /** Annotationen eines Frames (Serie + Schicht) persistieren (über updateCase → Dual-Write/Undo). */
  onAnnotationsChange: (id: string, frame: FrameRef, annotations: Annotation[]) => void
  /** „Stapel durchblättern“: Mausrad blättert bei Stapeln die Schichten. */
  stackWheel: boolean
  onStackWheelChange: (on: boolean) => void
  /** Vorschau-Schicht eines Stapels setzen (Kachel und Start der Ansicht). */
  onCoverChange: (id: string, series: number, slice: number) => void
  /** Strg/Cmd+Z — auch in der Lightbox aktiv (vor allem fürs Annotieren). */
  onUndo: () => void
  /** Ob ein Undo-Schritt verfügbar ist (für den Toolbar-Button). */
  canUndo: boolean
  /** Strg/Cmd+Y bzw. Strg/Cmd+Shift+Z — Gegenstück zu onUndo. */
  onRedo: () => void
  /** Ob ein Redo-Schritt verfügbar ist (für den Toolbar-Button). */
  canRedo: boolean
  onClose: () => void
  /** Paket-ID → Name (für den Hinweis bei schreibgeschützten Paket-Fällen). */
  packageNames: Map<string, string>
  /** Eigener Fall über der Fall-Grenze des Tarifs: Markierungen nur lesbar. */
  isLimitLocked?: (c: Case) => boolean
  /** Eigene Notizen (caseId → Notiz). */
  personalNotes: PersonalNotes
}) {
  const t = useT()
  const readable = useReadableText('dark')
  const c = cases[index]
  // Paket-Fall: Markierungen sind Inhalt → nicht zeichnen, kein „Lösung"-Schalter.
  const packageLocked = c?.origin.kind === 'package'
  const limitLocked = c != null && !packageLocked && (isLimitLocked?.(c) ?? false)
  const locked = packageLocked || limitLocked
  // Aktuelle Serie und Schicht. Beim Fallwechsel zurück auf die erste Serie,
  // Vorschau-Schicht (dieselbe wie auf der Kachel).
  const startFrame = (x: Case | undefined): FrameRef => ({
    series: 0,
    slice: coverSliceIndex(x?.items[0]),
  })
  const [frame, setFrame] = useState<FrameRef>(() => startFrame(c))
  const [frameCaseId, setFrameCaseId] = useState(c?.id)
  if (c && c.id !== frameCaseId) {
    setFrameCaseId(c.id)
    setFrame(startFrame(c))
  }
  const series = c ? Math.min(frame.series, Math.max(0, c.items.length - 1)) : 0
  const item = c?.items[series]
  const slice = clampSlice(item, frame.slice)
  const at: FrameRef = { series, slice }
  const itemIsStack = isStack(item)
  const caseHasStack = !!c && hasStack(c)
  const [stackTool, setStackTool] = useState<StackTool>('scroll')
  const wheelStepper = useRef(new WheelStepper())
  // Für Rad- und Tasten-Handler ohne erneutes Registrieren.
  const stackRef = useRef({ itemIsStack, count: sliceCount(item), stackWheel })
  stackRef.current = { itemIsStack, count: sliceCount(item), stackWheel }

  // Bild-/Video-URLs aus dem Bild-Speicher (Hooks vor jedem frühen return).
  // Einzelbild bzw. Vorschaubild eines Pfad-Videos; Stapel lädt StackStage selbst.
  const stageHash =
    item?.kind === 'image' ? item.media : item?.kind === 'video-ref' ? item.poster : undefined
  const coverUrl = useMediaUrl(stageHash)
  const posterUrl = useMediaUrl(item?.kind === 'video' ? item.poster : undefined)
  const videoUrl = useMediaUrl(item?.kind === 'video' ? item.media : undefined)
  const hasPrev = index > 0
  const hasNext = index < cases.length - 1
  const [notesOpen, setNotesOpen] = useState(notesDefaultOpen)
  const rootRef = useRef<HTMLDivElement>(null)
  const header = useHeaderLayout(!!c)
  // Cooldown gegen Über-Springen: ein einzelner Trackpad-/Wheel-„Schwung"
  // feuert viele kleine deltaY-Events — wir blättern höchstens einmal je Fenster.
  const wheelLockRef = useRef(0)

  // Bildbühne (Zoom/Verschieben/Overlay) — Strg+Rad wird an sie weitergereicht.
  const stageRef = useRef<MediaStageHandle>(null)
  // Pointer-Down-Zustand für den Hintergrund-Klick (Schließen neben dem Bild) —
  // hier oben deklariert, damit der Hook nicht hinter dem Early-Return steht.
  const backdropDownRef = useRef<{ x: number; y: number; onBackdrop: boolean } | null>(
    null,
  )

  // Annotations-Zustand (Backlog #17). Nur für reine Bild-Fälle relevant.
  const [annotationsVisible, setAnnotationsVisible] = useState(true)
  const [drawMode, setDrawMode] = useState(false)
  // Default 'select' (Auswahl/Bewegen): Zeichen-Modus betritt man „sicher" zum
  // Schauen/Auswählen/Zoomen — ein Zeichen-Werkzeug wählt man bewusst.
  const [tool, setTool] = useState<ToolKind>('select')
  const [annColor, setAnnColor] = useState<AnnotationColor>('red')
  // Ziel-Strichstärke (CSS-px) für neu gezeichnete Formen.
  const [annWidth, setAnnWidth] = useState<number>(DEFAULT_STROKE_PX)
  // Text-Markierung: Schriftgröße für neue Texte und der gerade getippte Text
  // (Eingabefeld am Ort im Bild). Der Ref schützt vor doppeltem Übernehmen
  // (Enter und danach Blur beim Verschwinden des Feldes).
  const [textSize, setTextSize] = useState<number>(TEXT_SIZES[1].size)
  const [textEdit, setTextEdit] = useState<(TextEdit & { frame: FrameRef; isNew: boolean }) | null>(null)
  const textEditRef = useRef(textEdit)
  // Mehrfachauswahl: IDs der ausgewählten Formen (gemeinsam löschen/umfärben).
  const [selectedAnnIds, setSelectedAnnIds] = useState<string[]>([])
  // Label-Editor: welche Annotation wird gerade INLINE IN DER LISTE beschriftet
  // (null = kein Editor), plus lokaler Entwurf (Commit gebündelt bei Enter/Blur →
  // eine Mutation). Kein Bild-Overlay mehr — alle Texteingabe läuft über die Liste.
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null)
  const [labelDraft, setLabelDraft] = useState('')
  // Esc soll verwerfen (nicht committen) — Flag, das der Blur-Commit respektiert.
  const labelCancelRef = useRef(false)
  // Im Wheel-Handler ohne erneutes Registrieren lesbar.
  const drawModeRef = useRef(drawMode)
  drawModeRef.current = drawMode

  // Schicht wechseln (Auswahl gilt je Schicht → leeren; eine laufende
  // Beschriftung bleibt und wird an ihrer Schicht gespeichert).
  const goSlice = (next: number) => {
    setFrame((f) => ({ series: f.series, slice: next }))
    setSelectedAnnIds([])
  }
  const goSliceBy = (delta: number) => {
    const count = stackRef.current.count
    setFrame((f) => ({ series: f.series, slice: Math.min(count - 1, Math.max(0, f.slice + delta)) }))
    setSelectedAnnIds([])
  }
  const goSeries = (next: number) => {
    if (!c || next < 0 || next >= c.items.length || next === series) return
    setFrame({ series: next, slice: coverSliceIndex(c.items[next]) })
    setSelectedAnnIds([])
    setEditingAnnId(null)
    if (!isStack(c.items[next]) && c.items[next].kind !== 'image') setDrawMode(false)
  }
  const goSeriesRef = useRef(goSeries)
  goSeriesRef.current = goSeries

  // Bei jedem Bildwechsel die Annotations-Auswahl zurücksetzen (Zoom/Pan setzt
  // die Bühne selbst über resetKey zurück).
  useEffect(() => {
    setSelectedAnnIds([])
    setEditingAnnId(null)
    textEditRef.current = null
    setTextEdit(null)
  }, [index])
  // Auf einen Paket-Fall geblättert → Zeichen-Modus verlassen.
  useEffect(() => {
    if (locked) setDrawMode(false)
  }, [locked])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Strg/Cmd+Z (Undo) bzw. Strg/Cmd+Shift+Z / Strg/Cmd+Y (Redo) direkt in
      // der Lightbox (auch im Zeichen-Modus) — genau dort, wo man es beim
      // Annotieren braucht. Nicht in Texteingaben kapern.
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase()
        const isUndo = !e.shiftKey && k === 'z'
        const isRedo = (e.shiftKey && k === 'z') || (!e.shiftKey && k === 'y')
        if (isUndo || isRedo) {
          const el = document.activeElement as HTMLElement | null
          if (
            el &&
            (el.tagName === 'INPUT' ||
              el.tagName === 'TEXTAREA' ||
              el.isContentEditable)
          )
            return
          e.preventDefault()
          if (isUndo) onUndo()
          else onRedo()
          return
        }
      }
      if (e.key === 'Escape') {
        // Erst aus dem Zeichen-Modus, dann erst die Lightbox schließen.
        if (drawMode) {
          setDrawMode(false)
          setSelectedAnnIds([])
          setEditingAnnId(null)
        } else onClose()
        return
      }
      // Stapel und Serien (#41): ↑/↓, Pos1/Ende, Bild↑/Bild↓; S, B, V.
      {
        const el = document.activeElement as HTMLElement | null
        const typing =
          !!el &&
          (el.tagName === 'INPUT' ||
            el.tagName === 'TEXTAREA' ||
            el.tagName === 'SELECT' ||
            el.isContentEditable)
        if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const nav = stackKey(e)
          if (nav?.kind === 'series') {
            if (c && c.items.length > 1) {
              e.preventDefault()
              goSeriesRef.current(series + nav.delta)
            }
            return
          }
          if (nav && itemIsStack) {
            e.preventDefault()
            goSlice(applySliceNav(nav, slice, sliceCount(item)))
            return
          }
          const k = e.key.toLowerCase()
          if (k === 's' && caseHasStack) {
            e.preventDefault()
            onStackWheelChange(!stackWheel)
            return
          }
          if ((k === 'b' || k === 'v') && itemIsStack && !drawMode) {
            e.preventDefault()
            setStackTool(k === 'b' ? 'scroll' : 'pan')
            return
          }
        }
      }
      if (drawMode) {
        // Bei fokussiertem Label-Feld weder löschen noch sonst kapern.
        const el = document.activeElement as HTMLElement | null
        const inField =
          !!el &&
          (el.tagName === 'INPUT' ||
            el.tagName === 'TEXTAREA' ||
            el.isContentEditable)
        if (
          !inField &&
          (e.key === 'Delete' || e.key === 'Backspace') &&
          selectedAnnIds.length > 0
        ) {
          const cur = cases[index]
          if (cur) {
            onAnnotationsChange(
              cur.id,
              { series, slice },
              frameAnnotations(cur.items[series], slice).filter((a) => !selectedAnnIds.includes(a.id)),
            )
            setSelectedAnnIds([])
            setEditingAnnId(null)
          }
        }
        return // im Zeichen-Modus nicht blättern
      }
      if (e.key === 'ArrowLeft' && hasPrev) onIndexChange(index - 1)
      else if (e.key === 'ArrowRight' && hasNext) onIndexChange(index + 1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [
    index,
    hasPrev,
    hasNext,
    onClose,
    onIndexChange,
    onUndo,
    onRedo,
    drawMode,
    selectedAnnIds,
    cases,
    onAnnotationsChange,
    c,
    series,
    slice,
    item,
    itemIsStack,
    caseHasStack,
    stackWheel,
    onStackWheelChange,
  ])

  // Mausrad: blankes Rad blättert wie ←/→, Strg/Cmd+Rad zoomt ins Bild. Bei
  // Stapeln mit „Stapel durchblättern“ blättert es die Schichten (hält an den
  // Enden an, springt nie in den nächsten Fall) — auch im Zeichen-Modus.
  //
  // Die beiden Gesten schließen sich per `ctrlKey/metaKey` gegenseitig aus, also
  // kommen sie sich nie in die Quere. Wichtig für den Zoom: Der Listener ist
  // non-passive ({ passive: false }) UND ruft im Zoom-Zweig e.preventDefault()
  // auf — sonst fängt der Browser Strg+Rad ab und zoomt die ganze Seite statt
  // des Bildes. Reine Notizen (kein <img>) lassen wir bewusst durch (kein
  // Bild-Zoom → Browser-Default). Scrollbare Innenbereiche (Notizen/Text) sind
  // beim Blättern per [data-scrollable] ausgenommen.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        // Bild-Zoom in der Bühne; ohne Bild (Notiz/Video) Browser-Default.
        stageRef.current?.zoomWheel(e)
        return
      }
      const target = e.target as HTMLElement
      if (target.closest('[data-scrollable]')) return
      const st = stackRef.current
      if (st.itemIsStack && st.stackWheel) {
        e.preventDefault()
        const steps = wheelStepper.current.push(e.deltaY, e.deltaMode)
        if (steps !== 0) goSliceBy(steps)
        return
      }
      // Im Zeichen-Modus nicht blättern (Strg+Rad-Zoom oben bleibt erlaubt).
      if (drawModeRef.current) return
      if (Math.abs(e.deltaY) < 1) return
      e.preventDefault()
      const now = Date.now()
      if (now < wheelLockRef.current) return
      wheelLockRef.current = now + 250
      if (e.deltaY > 0 && hasNext) onIndexChange(index + 1)
      else if (e.deltaY < 0 && hasPrev) onIndexChange(index - 1)
    }
    root.addEventListener('wheel', onWheel, { passive: false })
    return () => root.removeEventListener('wheel', onWheel)
  }, [index, hasPrev, hasNext, onIndexChange])

  // Set kann sich unter der Ansicht ändern (Filter/Löschen) — der Aufrufer
  // klemmt den Index, hier nur defensiv abfangen.
  if (!c) return null

  const chips = caseChips(c, tagGroups)
  // Ausgefüllte, sichtbare Felder (Beschreibung, Notizen, eigene Felder).
  const fieldEntries = withPersonalNote(
    filledVisibleFields(c, fieldDefs),
    personalNotes[c.id]?.text,
    t('caseForm.personalNote'),
  )
  const hasNotes = fieldEntries.length > 0

  // Bild oder Stapel (kein Video): nur hier sind Annotationen möglich.
  const isImageCase = item?.kind === 'image' || itemIsStack
  const annotations = frameAnnotations(item, slice)
  const hasCover = stageHash !== undefined
  // Auge-Schalter: irgendeine Markierung in dieser Serie (bei Stapeln auf irgendeiner Schicht).
  const hasAnnotations = itemIsStack
    ? item.slices.some((s) => (s.annotations?.length ?? 0) > 0)
    : annotations.length > 0
  // Markierungen eines Frames speichern (aktueller Frame, falls nicht anders angegeben).
  const setFrameAnns = (list: Annotation[], ref: FrameRef = at) => onAnnotationsChange(c.id, ref, list)
  // Wo liegt eine Markierung? (bei Stapeln evtl. auf einer anderen Schicht)
  const locate = (id: string): { ref: FrameRef; list: Annotation[] } | null => {
    if (annotations.some((a) => a.id === id)) return { ref: at, list: annotations }
    if (itemIsStack) {
      const s = item.slices.findIndex((sl) => sl.annotations?.some((a) => a.id === id))
      if (s >= 0) return { ref: { series, slice: s }, list: item.slices[s].annotations ?? [] }
    }
    return null
  }
  // Index pro beschrifteter Annotation (Form+Farbe-Gruppen) — für Bild-Badge und
  // Liste, identisch per Konstruktion. Günstig (O(n)), daher kein useMemo nötig.
  const annIndices = computeAnnotationIndices(annotations)
  // Zeilen der „Markierungen"-Liste: alle beschrifteten Formen PLUS die gerade
  // inline editierte UND die im Bild einzeln ausgewählte (auch wenn unbeschriftet
  // → Platzhalter-Zeile, damit jede Form nachträglich beschriftbar bleibt).
  const singleSelectedId = selectedAnnIds.length === 1 ? selectedAnnIds[0] : null
  // Bei Stapeln über alle Schichten (mit Schichtangabe; Klick springt hin).
  // Alle übrigen (unbeschrifteten) Formen stehen darunter unter „Ohne
  // Beschriftung“ — mit Form-Symbol und Schicht, damit man sie findet.
  const listEntries: MarkingEntry[] = []
  const unlabeledEntries: MarkingEntry[] = []
  const collect = (a: Annotation, s: number, n: number | null | undefined) => {
    const inList = hasLabel(a) || a.id === editingAnnId || (s === slice && a.id === singleSelectedId)
    ;(inList ? listEntries : unlabeledEntries).push({ a, slice: s, n })
  }
  if (itemIsStack) {
    item.slices.forEach((sl, s) => {
      const list = sl.annotations ?? []
      const idx = computeAnnotationIndices(list)
      for (const a of list) collect(a, s, idx.get(a.id))
    })
  } else {
    for (const a of annotations) collect(a, slice, annIndices.get(a.id))
  }
  // Bild-/Video-Fälle haben das Seitenpanel; Textfälle zeigen alles in der Mitte.
  const panelCase = hasCover || item?.kind === 'video' || itemIsStack
  const showSeriesBar = c.items.length > 1
  const stageClass = [
    'absolute inset-y-0',
    showSeriesBar ? 'left-[9.5rem]' : 'left-16',
    itemIsStack ? 'right-24' : 'right-16',
  ].join(' ')

  // Inline-Bearbeitung in der Liste starten (Text-Klick / Neuzeichnen). autoFocus
  // am Input erledigt das Fokussieren.
  const startEdit = (id: string) => {
    const ann = locate(id)?.list.find((a) => a.id === id)
    setEditingAnnId(id)
    setLabelDraft(ann?.label ?? '')
    labelCancelRef.current = false
  }
  // Lokalen Entwurf als Label persistieren (eine Mutation). Esc verwirft via Flag.
  const commitLabel = () => {
    if (labelCancelRef.current) {
      labelCancelRef.current = false
      return
    }
    if (!editingAnnId) return
    const found = locate(editingAnnId)
    const ann = found?.list.find((a) => a.id === editingAnnId)
    if (!found || !ann) return
    const next = labelDraft.trim()
    if (next === (ann.label ?? '')) return
    setFrameAnns(
      found.list.map((a) => (a.id === editingAnnId ? { ...a, label: next || undefined } : a)),
      found.ref,
    )
  }
  // Bearbeitung beenden: committen (außer Esc verwarf) und Editor schließen.
  const finishEdit = () => {
    commitLabel()
    setEditingAnnId(null)
  }
  const onLabelKeyDown = (e: React.KeyboardEvent) => {
    // Tasten beim Tippen behalten (kein Blättern/Löschen/Modus-Verlassen global).
    e.stopPropagation()
    if (e.key === 'Enter') {
      e.preventDefault()
      finishEdit()
    } else if (e.key === 'Escape') {
      labelCancelRef.current = true // Commit überspringen (verwerfen)
      finishEdit()
    }
  }

  // --- Text-Markierung: setzen, tippen, bearbeiten, verschieben -------------
  const putTextEdit = (next: typeof textEdit) => {
    textEditRef.current = next
    setTextEdit(next)
  }
  // Getippten Text übernehmen: EINE Mutation (ein Rückgängig-Schritt). Neu und
  // leer → nichts anlegen; bestehender Text geleert → Markierung entfernen.
  const commitText = () => {
    const ed = textEditRef.current
    if (!ed) return
    putTextEdit(null)
    const value = ed.value.trim()
    const list = frameAnnotations(c.items[ed.frame.series], ed.frame.slice)
    if (ed.isNew) {
      if (!value) return
      const created: Annotation = {
        id: ed.id,
        type: 'text',
        color: ed.color,
        x: ed.x,
        y: ed.y,
        size: ed.size,
        label: value,
      }
      setFrameAnns([...list, created], ed.frame)
      setSelectedAnnIds([ed.id])
      return
    }
    const old = list.find((a) => a.id === ed.id)
    if (!old) return
    if (!value) {
      setFrameAnns(list.filter((a) => a.id !== ed.id), ed.frame)
      setSelectedAnnIds([])
    } else if (value !== old.label) {
      setFrameAnns(list.map((a) => (a.id === ed.id ? { ...a, label: value } : a)), ed.frame)
    }
  }
  const textEditing: TextEditing = {
    // Das Eingabefeld nur auf der Schicht zeigen, zu der der Text gehört.
    edit: textEdit && textEdit.frame.series === series && textEdit.frame.slice === slice ? textEdit : null,
    onPlace: (p) => {
      commitText()
      setSelectedAnnIds([])
      setEditingAnnId(null)
      putTextEdit({ id: uid(), x: p.x, y: p.y, size: textSize, color: annColor, value: '', frame: at, isNew: true })
    },
    onEdit: (id) => {
      const a = annotations.find((x) => x.id === id)
      if (!a || a.type !== 'text') return
      commitText()
      setEditingAnnId(null)
      setSelectedAnnIds([id])
      putTextEdit({
        id,
        x: a.x,
        y: a.y,
        size: resolveTextSize(a.size),
        color: a.color,
        value: a.label ?? '',
        frame: at,
        isNew: false,
      })
    },
    onChange: (value) => {
      const ed = textEditRef.current
      if (ed) putTextEdit({ ...ed, value })
    },
    onCommit: commitText,
    onCancel: () => putTextEdit(null),
    onMove: (id, dx, dy) => setFrameAnns(annotations.map((a) => (a.id === id ? moveText(a, dx, dy) : a))),
  }
  // Ausgewählte Texte (für das Menü „Schriftgröße“).
  const selectedHasText = annotations.some((a) => a.type === 'text' && selectedAnnIds.includes(a.id))
  // Schriftgröße: gilt für neue Texte und ändert die ausgewählten.
  const pickTextSize = (size: number) => {
    setTextSize(size)
    const ed = textEditRef.current
    if (ed) putTextEdit({ ...ed, size })
    if (selectedHasText) {
      setFrameAnns(
        annotations.map((a) => (a.type === 'text' && selectedAnnIds.includes(a.id) ? { ...a, size } : a)),
      )
    }
  }

  const addAnnotation = (a: Annotation) => {
    setFrameAnns([...annotations, a])
    setSelectedAnnIds([a.id])
    // Neu gezeichnet → erscheint sofort als fokussierte Zeile in der Liste.
    startEdit(a.id)
  }
  const deleteSelected = () => {
    if (selectedAnnIds.length === 0) return
    setFrameAnns(annotations.filter((a) => !selectedAnnIds.includes(a.id)))
    setSelectedAnnIds([])
    setEditingAnnId(null)
  }
  // Alle Formen des Bildes auf einmal auswählen (gemeinsam löschen/umfärben).
  const selectAll = () => {
    setSelectedAnnIds(annotations.map((a) => a.id))
    setEditingAnnId(null) // Mehrfachauswahl → kein Einzel-Label-Editor
  }
  // Liste → Bild (Form-Symbol-Klick): Form im Bild nur HERVORHEBEN, kein Editor.
  // Aktiviert ggf. den Zeichen-Modus, damit man sie dort bearbeiten/löschen/
  // umfärben kann.
  const highlightFromList = (id: string) => {
    if (locked) return
    if (!drawMode) {
      setDrawMode(true)
      setTool('select')
      setAnnotationsVisible(true)
    }
    setSelectedAnnIds([id])
  }
  // Klick ohne Ziehen auf eine Markierung im Bild (#47): Zeichnen mit
  // „Auswählen“ einschalten und die Markierung auswählen — wie das Form-Symbol
  // in der Liste. Nicht bei gesperrten Fällen und nur bei sichtbaren Markierungen.
  const activateMarking =
    !locked && !drawMode && annotationsVisible ? (id: string) => highlightFromList(id) : undefined
  // „Lösung"-Kennzeichen einer Form umschalten (eine Mutation, undo-fähig).
  const toggleSolution = (id: string) => {
    const found = locate(id)
    if (!found) return
    setFrameAnns(
      found.list.map((a) => (a.id === id ? { ...a, solution: a.solution ? undefined : true } : a)),
      found.ref,
    )
  }
  // Farbklick: ausgewählte Form(en) umfärben (sonst nur Farbe fürs nächste Zeichnen).
  const pickColor = (color: AnnotationColor) => {
    setAnnColor(color)
    const ed = textEditRef.current
    if (ed) putTextEdit({ ...ed, color })
    if (selectedAnnIds.length > 0) {
      setFrameAnns(annotations.map((a) => (selectedAnnIds.includes(a.id) ? { ...a, color } : a)))
    }
  }
  // Strichstärke-Klick: ausgewählte Form(en) anpassen (sonst nur fürs nächste Zeichnen).
  const pickWidth = (strokeWidth: number) => {
    setAnnWidth(strokeWidth)
    if (selectedAnnIds.length > 0) {
      setFrameAnns(annotations.map((a) => (selectedAnnIds.includes(a.id) ? { ...a, strokeWidth } : a)))
    }
  }

  // Klick auf den leeren dunklen Hintergrund neben dem Bild schließt die
  // Lightbox — aber nur ein ECHTER Leerklick: nicht im Zeichen-Modus, nicht auf
  // Inhalt (Bild/Video/Notiz/Pfeile/Buttons) und nicht als Ende eines Pan-/
  // Zoom-Drags. Schließbar sind nur die zwei mit data-lb-backdrop markierten
  // Container (Seitenstreifen + Stage-Leerraum); alles andere trägt das Attribut
  // nicht und schließt daher nie. (backdropDownRef ist oben bei den Refs
  // deklariert, damit kein Hook hinter dem Early-Return steht.)
  const isBackdrop = (target: EventTarget | null) =>
    target instanceof HTMLElement && target.dataset.lbBackdrop !== undefined
  function onAreaPointerDownCapture(e: React.PointerEvent) {
    // Capture-Phase: den echten Ursprungs-Knoten sehen, BEVOR der Stage-Wrapper
    // bei gezoomtem Bild setPointerCapture macht und das Ziel umlenkt.
    backdropDownRef.current = {
      x: e.clientX,
      y: e.clientY,
      onBackdrop: isBackdrop(e.target),
    }
  }
  function onAreaPointerUp(e: React.PointerEvent) {
    const d = backdropDownRef.current
    backdropDownRef.current = null
    if (drawMode || e.button !== 0 || !d) return
    // (2) Klick auf Inhalt: Start ODER Ende nicht auf dem Backdrop → nicht schließen.
    if (!d.onBackdrop || !isBackdrop(e.target)) return
    // (3) Drag-Ende: nennenswerte Bewegung seit dem Druck → nicht schließen.
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return
    onClose()
  }

  /** Eine Zeile der Liste „Markierungen“ (beschriftet oder ohne Beschriftung). */
  const renderMarkingRow = ({ a, slice: s, n }: MarkingEntry) => {
    const isSelected = s === slice && selectedAnnIds.includes(a.id)
    const hex = readable(colorHex(a.color))
    return (
      <li
        key={a.id}
        className={[
          'flex items-center gap-1.5 rounded px-1 py-0.5 transition-colors',
          isSelected ? 'bg-surface-2' : '',
        ].join(' ')}
      >
        {/* Stapel: Schicht (Klick springt hin). */}
        {itemIsStack && (
          <button
            type="button"
            onClick={() => goSlice(s)}
            title={t('stack.sliceJump', { n: s + 1 })}
            className={[
              'hover:bg-surface-2/60 shrink-0 rounded px-1 py-0.5 text-[11px] tabular-nums transition-colors',
              s === slice ? 'text-text' : 'text-text-muted',
            ].join(' ')}
          >
            {t('stack.sliceShort', { n: s + 1 })}
          </button>
        )}
        {/* Form-Symbol (+ Index): nur im Bild hervorheben. */}
        <button
          type="button"
          onClick={() => {
            if (s !== slice) goSlice(s)
            highlightFromList(a.id)
          }}
          title={t('annotation.highlightInImage')}
          className="hover:bg-surface-2/60 inline-flex shrink-0 items-center gap-1 rounded px-1 py-0.5 transition-colors"
          style={{ color: hex }}
        >
          <AnnShapeMark type={a.type} color={a.color} theme="dark" />
          {typeof n === 'number' && (
            <span className="text-[12px] font-bold tabular-nums">{n}</span>
          )}
        </button>
        {/* Text: inline editierbar (Klick startet die Bearbeitung). */}
        {locked ? (
          <span
            className="min-w-0 flex-1 truncate px-1 py-1 text-[15px] leading-snug"
            style={{ color: hex }}
          >
            {a.label}
          </span>
        ) : editingAnnId === a.id ? (
          <input
            autoFocus
            value={labelDraft}
            onChange={(e) => setLabelDraft(e.target.value)}
            onBlur={finishEdit}
            onKeyDown={onLabelKeyDown}
            placeholder={t('annotation.labelPlaceholder')}
            className="bg-bg border-border focus:border-accent min-w-0 flex-1 rounded border px-2 py-1 text-[14px] outline-none"
            style={{ color: hex }}
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              if (s !== slice) goSlice(s)
              startEdit(a.id)
            }}
            title={t('annotation.editLabel')}
            className="hover:bg-surface-2/60 min-w-0 flex-1 truncate rounded px-1 py-1 text-left text-[15px] leading-snug transition-colors"
            style={{ color: hex }}
          >
            {a.label ? (
              a.label
            ) : (
              <span className="text-text-muted italic">{t('annotation.labelEmpty')}</span>
            )}
          </button>
        )}
        {/* „Lösung"-Kennzeichen (für spätere Übungsarten wie Befund finden). */}
        {(!locked || a.solution) && (
        <button
          type="button"
          disabled={locked}
          onClick={() => toggleSolution(a.id)}
          aria-pressed={!!a.solution}
          title={t(a.solution ? 'viewer.solutionOn' : 'viewer.solutionOff')}
          className={[
            'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors',
            a.solution
              ? 'border-accent text-accent-text bg-accent/10'
              : 'border-border text-text-muted opacity-50 hover:opacity-100',
          ].join(' ')}
        >
          <TargetIcon />
          {t('viewer.solution')}
        </button>
        )}
      </li>
    )
  }

  return (
    <div ref={rootRef} className="theme-dark fixed inset-0 z-50 flex flex-col bg-black">
      {/* Kopfzeile: Knopfgruppen links und rechts, Titel genau zentriert
          dazwischen (beide Seitenspalten so breit wie die breitere Gruppe).
          Reicht die Mitte nicht (lib/headerLayout.ts), steht der Titel in einer
          eigenen Zeile unter den Knöpfen. Der Titel wird nie überlagert; die
          Knöpfe hängen oben (items-start) und springen beim Blättern nicht,
          auch wenn der Titel mehr oder weniger Zeilen umbricht. */}
      <div
        ref={header.headRef}
        className="grid shrink-0 items-start gap-x-4 gap-y-2 px-5 py-3.5"
        style={
          header.layout.stacked
            ? { gridTemplateColumns: 'auto auto', justifyContent: 'space-between' }
            : { gridTemplateColumns: `${header.layout.side}px minmax(0, 1fr) ${header.layout.side}px` }
        }
      >
        <div
          ref={header.leftRef}
          className="flex items-center gap-2 justify-self-start"
          style={{ gridColumn: 1, gridRow: 1 }}
        >
          {isImageCase && hasAnnotations && (
            <HeaderToggle
              active={annotationsVisible}
              onClick={() => setAnnotationsVisible((v) => !v)}
              title={
                annotationsVisible
                  ? t('viewer.hideMarkings')
                  : t('viewer.showMarkings')
              }
            >
              {annotationsVisible ? <EyeIcon /> : <EyeOffIcon />}
              <span className="hidden sm:inline">{t('viewer.markings')}</span>
            </HeaderToggle>
          )}
          {locked && (
            <span
              className="text-text-muted inline-flex items-center gap-1.5 text-xs"
              title={
                packageLocked ? t('viewer.packageLocked') : t('viewer.limitLocked', { free: t('plan.tier.free') })
              }
            >
              🔒{' '}
              <span className="hidden sm:inline">
                {packageLocked
                  ? (packageNames.get(c.origin.kind === 'package' ? c.origin.packageId : '') ?? '')
                  : t('plan.lock.limitEditTitle')}
              </span>
            </span>
          )}
          {isImageCase && !locked && (
            <HeaderToggle
              active={drawMode}
              onClick={() => {
                const entering = !drawMode
                setDrawMode(entering)
                if (entering) setTool('select') // sicher betreten: nicht sofort zeichnen
                setSelectedAnnIds([])
                setEditingAnnId(null)
                setAnnotationsVisible(true)
              }}
              title={t('viewer.drawTitle')}
            >
              <PencilIcon />
              <span className="hidden sm:inline">{t('viewer.draw')}</span>
            </HeaderToggle>
          )}
          {caseHasStack && (
            <StackTools
              tool={itemIsStack && !drawMode ? stackTool : undefined}
              onTool={setStackTool}
              wheel={{ on: stackWheel, onToggle: () => onStackWheelChange(!stackWheel) }}
            />
          )}
        </div>
        <h2
          className="min-w-0 text-center text-lg font-semibold break-words whitespace-normal text-white"
          style={header.layout.stacked ? { gridColumn: '1 / -1', gridRow: 2 } : { gridColumn: 2, gridRow: 1 }}
        >
          {c.title || t('viewer.untitled')}
        </h2>
        <div
          ref={header.rightRef}
          className="flex items-center gap-3 justify-self-end"
          style={{ gridColumn: header.layout.stacked ? 2 : 3, gridRow: 1 }}
        >
          {panelCase && (
            <HeaderToggle
              active={notesOpen}
              onClick={() => setNotesOpen((v) => !v)}
              title={notesOpen ? t('viewer.panelHide') : t('viewer.panelShow')}
            >
              <PanelIcon />
              <span className="hidden sm:inline">{t('viewer.panel')}</span>
            </HeaderToggle>
          )}
          <span className="text-text-muted shrink-0 text-xs tabular-nums">
            {index + 1} / {cases.length}
          </span>
          <button
            type="button"
            onClick={() => onEdit(c)}
            className="bg-surface-2 border-border text-text hover:border-accent shrink-0 rounded-[var(--radius-card)] border px-3.5 py-1.5 text-[13px] transition-colors"
          >
            {t('viewer.edit')}
          </button>
          {onExportPptx && (
            <button
              type="button"
              onClick={() => onExportPptx(c)}
              title={t('pptxExport.lightboxTitle')}
              aria-label={t('pptxExport.lightboxTitle')}
              className="bg-surface-2 border-border text-text hover:border-accent flex shrink-0 items-center gap-1.5 rounded-[var(--radius-card)] border px-2.5 py-1.5 text-[13px] transition-colors"
            >
              <PresentationIcon size={15} />
              <span className="hidden sm:inline">{t('pptxExport.lightbox')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (window.confirm(t('viewer.deleteConfirm'))) onDelete(c.id)
            }}
            className="bg-surface-2 border-border text-text-muted hover:border-danger hover:text-danger shrink-0 rounded-[var(--radius-card)] border px-3.5 py-1.5 text-[13px] transition-colors"
          >
            {t('common.delete')}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="text-text-muted hover:text-text shrink-0 px-1.5 text-2xl leading-none"
          >
            ×
          </button>
        </div>
      </div>

      {/* Hauptzeile: links Bild (+ Video-Zugang), rechts das Seitenpanel. */}
      <div className="relative flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
      {/* Bildbereich mit seitlichen Navigationspfeilen */}
      <div
        data-lb-backdrop
        onPointerDownCapture={onAreaPointerDownCapture}
        onPointerUp={onAreaPointerUp}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-16"
      >
        {!drawMode && (
          <NavArrow
            side="left"
            disabled={!hasPrev}
            onClick={() => onIndexChange(index - 1)}
          />
        )}

        {showSeriesBar && (
          <SeriesBar
            items={c.items}
            active={series}
            onSelect={goSeries}
            className="absolute top-3 bottom-3 left-16 z-10 w-[5rem]"
          />
        )}

        {item?.kind === 'video' ? (
          // Eingebettetes Video: integrierter HTML5-Player mit nativen Controls.
          // Bewusst OHNE die Bild-Zoom/Pan-Handler — die Pointer-/Wheel-Gesten
          // gehören hier den Controls (Scrubben, Lautstärke). Das Thumbnail dient
          // als Poster bis zum ersten Frame.
          <video
            src={videoUrl ?? undefined}
            poster={posterUrl ?? undefined}
            controls
            controlsList="nodownload"
            className="max-h-full max-w-full bg-black object-contain select-none"
          />
        ) : itemIsStack ? (
          <StackStage
            ref={stageRef}
            item={item}
            slice={slice}
            onSliceChange={goSlice}
            tool={stackTool}
            alt={c.title}
            resetKey={`${c.id}:${item.id}`}
            className={stageClass}
            sliderClassName="top-[8%] right-16 bottom-[12%]"
            annotations={annotations}
            annotationsVisible={annotationsVisible}
            indices={annIndices}
            editing={{
              drawMode,
              tool,
              color: annColor,
              strokeWidth: annWidth,
              selectedIds: selectedAnnIds,
              onSelect: (id) => setSelectedAnnIds(id ? [id] : []),
              onCreate: addAnnotation,
              text: textEditing,
              onActivate: activateMarking,
            }}
          />
        ) : hasCover ? (
          <MediaStage
            ref={stageRef}
            src={coverUrl}
            alt={c.title}
            className={stageClass}
            resetKey={`${c.id}:${item?.id ?? ''}`}
            annotations={annotations}
            annotationsVisible={annotationsVisible}
            indices={annIndices}
            editing={{
              drawMode,
              tool,
              color: annColor,
              strokeWidth: annWidth,
              selectedIds: selectedAnnIds,
              onSelect: (id) => setSelectedAnnIds(id ? [id] : []),
              onCreate: addAnnotation,
              text: textEditing,
              onActivate: isImageCase ? activateMarking : undefined,
            }}
          />
        ) : (
          <div
            data-scrollable
            className="max-h-full max-w-[640px] overflow-y-auto px-2"
          >
            {chips.length > 0 && (
              <div className="mb-4 flex flex-wrap gap-1.5">
                {chips.map((chip, i) => (
                  <TagChip key={i} chip={chip} />
                ))}
              </div>
            )}
            {hasNotes ? (
              <FieldTextList
                entries={fieldEntries}
                textClassName="text-[16px] leading-relaxed text-white"
              />
            ) : (
              <div className="text-[16px] text-white">{t('viewer.noText')}</div>
            )}
          </div>
        )}

        {!drawMode && (
          <NavArrow
            side="right"
            disabled={!hasNext}
            onClick={() => onIndexChange(index + 1)}
          />
        )}

        {/* Schwebende Zeichen-Werkzeugleiste (nur im Zeichen-Modus). */}
        {drawMode && isImageCase && (
          <DrawToolbar
            tool={tool}
            onToolChange={setTool}
            color={annColor}
            onColorChange={pickColor}
            width={annWidth}
            onWidthChange={pickWidth}
            showTextSize={tool === 'text' || selectedHasText}
            textSize={textEdit?.size ?? textSize}
            onTextSizeChange={pickTextSize}
            canDelete={selectedAnnIds.length > 0}
            onDelete={deleteSelected}
            canSelectAll={annotations.length > 0}
            onSelectAll={selectAll}
            canUndo={canUndo}
            onUndo={onUndo}
            canRedo={canRedo}
            onRedo={onRedo}
            onExit={() => {
              commitText()
              setDrawMode(false)
              setSelectedAnnIds([])
            }}
          />
        )}
      </div>

      {/* (Keine Bild-Eingabefelder mehr — alle Texteingabe läuft über die
          „Markierungen"-Liste unten.) */}

      {/* Video-Zugang nur für REFERENZIERTE Fälle: Pfad + Abspielen/Kopieren.
          Eingebettete Videos laufen oben im Player — kein Pfad-Zugang nötig. */}
      {item?.kind === 'video-ref' && item.path && (
        <div className="mx-auto w-full max-w-[1000px] shrink-0 px-5 pt-2">
          <VideoAccess path={item.path} />
        </div>
      )}

      </div>

      {/* Seitenpanel „Fall-Infos“: feste Breite, scrollt intern (#34). */}
      {panelCase && notesOpen && (
        <CaseSidePanel label={t('viewer.panelLabel')}>
          <PanelSection heading={t('viewer.panelCategories')}>
            {chips.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {chips.map((chip, i) => (
                  <TagChip key={i} chip={chip} />
                ))}
              </div>
            ) : (
              <p className="text-text-muted text-[13px]">{t('viewer.panelNoCategories')}</p>
            )}
          </PanelSection>

          {itemIsStack && (
            <PanelSection heading={item.label || t('stack.panelHeading')}>
              <p className="text-text-muted text-[13px] leading-relaxed">
                {t('stack.panelInfo', { n: item.slices.length, cover: coverSliceIndex(item) + 1 })}
              </p>
              {!locked && coverSliceIndex(item) !== slice && (
                <button
                  type="button"
                  onClick={() => onCoverChange(c.id, series, slice)}
                  className="bg-surface-2 border-border text-text hover:border-accent mt-2 rounded-[var(--radius-card)] border px-3 py-1 text-[13px] transition-colors"
                >
                  {t('stack.setCover', { n: slice + 1 })}
                </button>
              )}
            </PanelSection>
          )}

          {hasNotes && (
            <PanelSection heading={t('viewer.panelFields')}>
              <FieldTextList
                entries={fieldEntries}
                alwaysShowNames
                textClassName="text-[14px] leading-relaxed text-white"
              />
            </PanelSection>
          )}

          {/* „Markierungen": eine Zeile je beschrifteter (+ gerade editierter/
              ausgewählter) Annotation. Zwei Klick-Ziele: Form-Symbol → im Bild
              hervorheben (kein Eingabefeld); Text → inline in der Liste editieren.
              Index nur, wenn indiziert (≥ 2 gleiche Form+Farbe), wie das Bild-Badge. */}
          {isImageCase && (
            <PanelSection heading={t('viewer.markingsHeading')}>
              {listEntries.length + unlabeledEntries.length > 0 ? (
              <>
                {listEntries.length > 0 && <ul className="space-y-1">{listEntries.map(renderMarkingRow)}</ul>}
                {unlabeledEntries.length > 0 && (
                  <div className={listEntries.length > 0 ? 'mt-3' : undefined}>
                    <div className="text-text-muted mb-1 px-1 text-[11px] font-semibold tracking-[0.06em] uppercase">
                      {t('viewer.markingsUnlabeled', { n: unlabeledEntries.length })}
                    </div>
                    <ul className="space-y-0.5">{unlabeledEntries.map(renderMarkingRow)}</ul>
                  </div>
                )}
              </>
              ) : (
                <p className="text-text-muted text-[13px] leading-relaxed">
                  {locked ? t('viewer.panelNoMarkingsLocked') : t('viewer.panelNoMarkings')}
                </p>
              )}
            </PanelSection>
          )}
        </CaseSidePanel>
      )}
      </div>
    </div>
  )
}

/** Form-Symbol für die „Markierungen"-Liste (erbt die Farbe über currentColor). */
/** Form-Symbol einer Markierung (Pfeil, Kreis, Rechteck) — auch in der Übung. */
/**
 * Form-Symbol einer Markierung in Listen, in der echten Farbe der Markierung
 * (die Schrift daneben ist für die Lesbarkeit aufgehellt bzw. abgedunkelt).
 * Schwarz steht im dunklen Design auf einer kleinen weißen Fläche, Weiß im
 * hellen auf einer dunklen; alle anderen Farben direkt auf dem Grund.
 */
export function AnnShapeMark({
  type,
  color,
  theme,
}: {
  type: Annotation['type']
  color: Annotation['color']
  /** Design der Fläche, auf der die Liste steht. */
  theme: 'light' | 'dark'
}) {
  const patch = theme === 'dark' ? (color === 'black' ? '#ffffff' : null) : color === 'white' ? '#24292f' : null
  return (
    <span
      aria-hidden
      className={['inline-flex shrink-0 items-center justify-center rounded-[3px]', patch ? 'p-px' : ''].join(' ')}
      style={{ color: colorHex(color), background: patch ?? undefined }}
    >
      <AnnShapeIcon type={type} />
    </span>
  )
}

export function AnnShapeIcon({ type }: { type: Annotation['type'] }) {
  if (type === 'arrow') return <ArrowIcon />
  if (type === 'circle') return <CircleIcon />
  if (type === 'text') return <TextIcon />
  return <RectIcon />
}

/** Umschalt-Knopf in der Lightbox-Kopfzeile (Markierungen anzeigen / Zeichnen). */
function HeaderToggle({
  active,
  onClick,
  title,
  children,
}: {
  active: boolean
  onClick: () => void
  title: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={[
        'inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-card)] border px-3 py-1.5 text-[13px] transition-colors',
        active
          ? 'bg-accent border-accent text-white'
          : 'bg-surface-2 border-border text-text hover:border-accent',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

/** Höhe des Stärke-Balkens (px) je Stufe — für Trigger und Aufklapp-Optionen. */
const STROKE_BAR_PX: Record<'thin' | 'medium' | 'thick', number> = {
  thin: 1.5,
  medium: 3,
  thick: 5,
}

/** Waagrechter Balken, dessen Höhe die Strichstärke andeutet (erbt Textfarbe). */
function WidthBar({ k }: { k: 'thin' | 'medium' | 'thick' }) {
  return (
    <span
      className="block w-4 rounded-full bg-current"
      style={{ height: `${STROKE_BAR_PX[k]}px` }}
    />
  )
}

/**
 * Aufklappbares Auswahl-Element der Werkzeugleiste (Form / Farbe / Strichstärke).
 * Der zugeklappte Knopf zeigt die aktuelle Wahl (Trigger) — der aktive Zustand
 * ist also ohne Aufklappen erkennbar. Geöffnet erscheint ein kleines Flyout
 * UNTER dem Knopf (verdeckt das Bild nur, solange offen). Schließen über Wahl
 * (vom Aufrufer) oder Außenklick/Esc (zentral in DrawToolbar).
 */
function ToolbarMenu({
  open,
  onToggle,
  title,
  trigger,
  children,
}: {
  open: boolean
  onToggle: () => void
  title: string
  trigger: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggle}
        title={title}
        aria-haspopup="menu"
        aria-expanded={open}
        className={[
          'flex h-7 items-center gap-1 rounded border px-1.5 transition-colors',
          open
            ? 'bg-surface-2 border-accent text-text'
            : 'bg-surface-2 border-border text-text hover:border-accent',
        ].join(' ')}
      >
        {trigger}
        <ChevronIcon />
      </button>
      {open && (
        <div
          role="menu"
          className="bg-surface/95 border-border absolute top-full left-1/2 z-30 mt-1 flex -translate-x-1/2 items-center gap-1 rounded-[var(--radius-card)] border p-1 shadow-lg backdrop-blur"
        >
          {children}
        </div>
      )}
    </div>
  )
}

/** Schwebende Werkzeugleiste im Zeichen-Modus: Form · Farbe · Stärke (aufklappbar)
 *  + direkte Aktionen (Alle markieren · Undo · Redo · Löschen · Schließen). */
function DrawToolbar({
  tool,
  onToolChange,
  color,
  onColorChange,
  width,
  onWidthChange,
  showTextSize,
  textSize,
  onTextSizeChange,
  canDelete,
  onDelete,
  canSelectAll,
  onSelectAll,
  canUndo,
  onUndo,
  canRedo,
  onRedo,
  onExit,
}: {
  tool: ToolKind
  onToolChange: (t: ToolKind) => void
  color: AnnotationColor
  onColorChange: (c: AnnotationColor) => void
  /** Aktuelle Strichstärke (CSS-px) für neue Formen. */
  width: number
  onWidthChange: (w: number) => void
  /** Statt der Strichstärke die Schriftgröße zeigen (Werkzeug Text oder Text ausgewählt). */
  showTextSize: boolean
  textSize: number
  onTextSizeChange: (size: number) => void
  canDelete: boolean
  onDelete: () => void
  canSelectAll: boolean
  onSelectAll: () => void
  canUndo: boolean
  onUndo: () => void
  canRedo: boolean
  onRedo: () => void
  onExit: () => void
}) {
  const t = useT()
  // Genau ein Aufklapp-Menü offen (oder keins). Öffnen eines schließt das andere.
  const [openMenu, setOpenMenu] = useState<null | 'tool' | 'color' | 'width' | 'size'>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // Offenes Menü bei Außenklick oder Esc schließen (verdeckt das Bild nicht
  // dauerhaft). Esc in der Capture-Phase abfangen + stoppen, damit es NUR das
  // Menü schließt und nicht zugleich den Zeichen-Modus verlässt.
  useEffect(() => {
    if (!openMenu) return
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenMenu(null)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpenMenu(null)
      }
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [openMenu])

  const tools: { key: ToolKind; label: string; icon: React.ReactNode }[] = [
    { key: 'select', label: t('annotation.tool.select'), icon: <CursorIcon /> },
    { key: 'arrow', label: t('annotation.tool.arrow'), icon: <ArrowIcon /> },
    { key: 'circle', label: t('annotation.tool.circle'), icon: <CircleIcon /> },
    { key: 'rect', label: t('annotation.tool.rect'), icon: <RectIcon /> },
    { key: 'text', label: t('annotation.tool.text'), icon: <TextIcon /> },
  ]
  const currentTool = tools.find((tl) => tl.key === tool) ?? tools[0]
  const currentColor = ANNOTATION_COLORS.find((c) => c.key === color) ?? ANNOTATION_COLORS[0]
  const currentWidth = STROKE_WIDTHS.find((w) => w.px === width) ?? STROKE_WIDTHS[0]

  const currentSize = TEXT_SIZES.find((s) => s.size === textSize) ?? TEXT_SIZES[1]
  const toggle = (m: 'tool' | 'color' | 'width' | 'size') =>
    setOpenMenu((prev) => (prev === m ? null : m))
  // Wahl treffen und Menü schließen (ein Klick-zum-Aufklappen + ein Klick-zur-Wahl).
  const choose = (fn: () => void) => {
    fn()
    setOpenMenu(null)
  }

  const actionBtn =
    'bg-surface-2 border-border text-text-muted hover:text-text flex h-7 w-7 items-center justify-center rounded border transition-colors disabled:opacity-30'

  return (
    <div
      ref={rootRef}
      className="bg-surface/95 border-border absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-[var(--radius-card)] border px-2 py-1.5 shadow-lg backdrop-blur"
    >
      {/* Form: aktuelles Werkzeug, klappt die vier Werkzeuge auf. */}
      <ToolbarMenu
        open={openMenu === 'tool'}
        onToggle={() => toggle('tool')}
        title={t('annotation.toolTitle', { name: currentTool.label })}
        trigger={currentTool.icon}
      >
        {tools.map((tl, i) => (
          <Fragment key={tl.key}>
            {/* Trennlinie zwischen Auswahl/Bewegen und den Zeichen-Werkzeugen. */}
            {i === 1 && <span className="bg-border mx-0.5 h-5 w-px" />}
            <button
              type="button"
              title={tl.label}
              aria-pressed={tool === tl.key}
              onClick={() => choose(() => onToolChange(tl.key))}
              className={[
                'flex h-7 w-7 items-center justify-center rounded border transition-colors',
                tool === tl.key
                  ? 'bg-accent border-accent text-white'
                  : 'bg-surface-2 border-border text-text hover:border-accent',
              ].join(' ')}
            >
              {tl.icon}
            </button>
          </Fragment>
        ))}
      </ToolbarMenu>

      {/* Farbe: aktueller Farbpunkt, klappt die fünf Farben auf. */}
      <ToolbarMenu
        open={openMenu === 'color'}
        onToggle={() => toggle('color')}
        title={t('annotation.colorTitle', { name: t(currentColor.labelKey) })}
        trigger={
          <span
            className="border-border h-4 w-4 rounded-full border"
            style={{ background: currentColor.hex, borderColor: swatchEdge(currentColor.key) }}
          />
        }
      >
        {ANNOTATION_COLORS.map((c) => (
          <button
            key={c.key}
            type="button"
            title={t(c.labelKey)}
            aria-pressed={color === c.key}
            onClick={() => choose(() => onColorChange(c.key))}
            className={[
              // Konstanter dezenter Rand grenzt auch helle Farben (Weiß) ab; der
              // aktive Zustand ist ein Akzent-Ring mit Offset — sichtbar auf jeder
              // Füllfarbe inkl. Weiß (ein weißer Rand verschwände auf Weiß).
              'border-border h-6 w-6 rounded-full border transition-transform',
              color === c.key
                ? 'ring-accent scale-110 ring-2 ring-offset-2 ring-offset-[color:var(--color-surface)]'
                : 'hover:scale-105',
            ].join(' ')}
            style={{ background: c.hex, borderColor: swatchEdge(c.key) }}
          />
        ))}
      </ToolbarMenu>

      {/* Schriftgröße (Werkzeug Text oder Text ausgewählt) statt Strichstärke:
          gilt für neue Texte; mit Auswahl ändert sie die ausgewählten. */}
      {showTextSize ? (
      <ToolbarMenu
        open={openMenu === 'size'}
        onToggle={() => toggle('size')}
        title={t('annotation.textSizeTitle', { name: t(currentSize.labelKey) })}
        trigger={<SizeGlyph k={currentSize.key} />}
      >
        {TEXT_SIZES.map((s) => (
          <button
            key={s.key}
            type="button"
            title={t('annotation.textSizeTitle', { name: t(s.labelKey) })}
            aria-pressed={currentSize.key === s.key}
            onClick={() => choose(() => onTextSizeChange(s.size))}
            className={[
              'flex h-7 w-7 items-center justify-center rounded border transition-colors',
              currentSize.key === s.key
                ? 'bg-accent border-accent text-white'
                : 'bg-surface-2 border-border text-text hover:border-accent',
            ].join(' ')}
          >
            <SizeGlyph k={s.key} />
          </button>
        ))}
      </ToolbarMenu>
      ) : (
      <ToolbarMenu
        open={openMenu === 'width'}
        onToggle={() => toggle('width')}
        title={t('annotation.widthTitle', { name: t(currentWidth.labelKey) })}
        trigger={<WidthBar k={currentWidth.key} />}
      >
        {STROKE_WIDTHS.map((w) => (
          <button
            key={w.key}
            type="button"
            title={t('annotation.widthTitle', { name: t(w.labelKey) })}
            aria-pressed={width === w.px}
            onClick={() => choose(() => onWidthChange(w.px))}
            className={[
              'flex h-7 w-7 items-center justify-center rounded border transition-colors',
              width === w.px
                ? 'bg-accent border-accent text-white'
                : 'bg-surface-2 border-border text-text hover:border-accent',
            ].join(' ')}
          >
            <WidthBar k={w.key} />
          </button>
        ))}
      </ToolbarMenu>
      )}

      <span className="bg-border h-5 w-px" />

      {/* Direkte Aktionen — bewusst NICHT hinter einem Aufklapp-Schritt. */}
      <button
        type="button"
        onClick={onSelectAll}
        disabled={!canSelectAll}
        title={t('annotation.selectAll')}
        aria-label={t('annotation.selectAll')}
        className={actionBtn}
      >
        <SelectAllIcon />
      </button>
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        title={canUndo ? t('annotation.undoTitle') : t('annotation.nothingToUndo')}
        aria-label={t('annotation.undo')}
        className={actionBtn}
      >
        <UndoIcon />
      </button>
      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        title={canRedo ? t('annotation.redoTitle') : t('annotation.nothingToRedo')}
        aria-label={t('annotation.redo')}
        className={actionBtn}
      >
        <RedoIcon />
      </button>
      <button
        type="button"
        onClick={onDelete}
        disabled={!canDelete}
        title={t('annotation.deleteSelected')}
        className="bg-surface-2 border-border text-text-muted hover:text-danger flex h-7 w-7 items-center justify-center rounded border transition-colors disabled:opacity-30"
      >
        <TrashIcon />
      </button>

      <span className="bg-border h-5 w-px" />
      <button
        type="button"
        onClick={onExit}
        title={t('annotation.exitTitle')}
        aria-label={t('annotation.exit')}
        className="text-text-muted hover:text-text flex h-7 w-7 items-center justify-center rounded transition-colors"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  )
}

function ChevronIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="opacity-60">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

function EyeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function TargetIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4" />
    </svg>
  )
}

function EyeOffIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
      <path d="M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 7 10 7a9.12 9.12 0 0 0 5.39-1.61" />
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
  )
}

function PencilIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  )
}

function CursorIcon() {
  // Klassischer Auswahl-Cursor (Pfeilzeiger) — Werkzeug „Auswählen / Bewegen".
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinejoin="round">
      <path d="M5 3l6.5 16 2.2-6.3L20 10.5 5 3z" />
    </svg>
  )
}

/** „A“ in drei Größen — Symbol der Schriftgröße (erbt die Textfarbe). */
function SizeGlyph({ k }: { k: 'small' | 'medium' | 'large' }) {
  const px = k === 'small' ? 10 : k === 'medium' ? 13 : 16
  return (
    <span className="block w-4 text-center leading-none font-bold" style={{ fontSize: px }}>
      A
    </span>
  )
}

function TextIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 6V4h14v2" />
      <path d="M12 4v16" />
      <path d="M9 20h6" />
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="5" y1="19" x2="19" y2="5" />
      <polyline points="11 5 19 5 19 13" />
    </svg>
  )
}

function CircleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="8" />
    </svg>
  )
}

function RectIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="4" y="6" width="16" height="12" rx="1" />
    </svg>
  )
}

function SelectAllIcon() {
  // Gestrichelter Auswahlrahmen mit kleinem Inhalt — „alles markieren".
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="3 3" />
      <rect x="8" y="8" width="8" height="8" rx="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    </svg>
  )
}

function UndoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h11a5 5 0 0 1 0 10h-1" />
    </svg>
  )
}

function RedoIcon() {
  // Spiegelbild des UndoIcon (Pfeil nach rechts statt links).
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9a5 5 0 0 0 0 10h1" />
    </svg>
  )
}

/**
 * Video-Zugang im Detail: Pfad-Feld + zwei Knöpfe. „Abspielen" ist Best-Effort
 * (window.open auf file:// — von Chromium aus http/localhost meist blockiert);
 * „Kopieren" ist der verlässliche Weg (Pfad → Explorer/Finder einfügen). Der
 * Pfad-bricht-Hinweis bleibt bewusst dezent.
 */
function VideoAccess({ path }: { path: string }) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  // Defensive Säuberung — auch falls ein Altbestand-Pfad noch Quotes trägt.
  const clean = normalizeVideoPath(path)

  const play = () => {
    window.open(toFileUrl(clean), '_blank', 'noopener')
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(clean)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard-API nicht verfügbar/erlaubt → Pfad markieren, Strg+C dem Nutzer.
      inputRef.current?.select()
    }
  }

  return (
    <div className="border-border/50 border-t pt-2.5">
      <div className="text-text-muted mb-1.5 flex items-center gap-2 text-[13px] font-semibold tracking-[0.04em] uppercase">
        {t('video.heading')}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          readOnly
          value={clean}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={t('video.pathLabel')}
          className="bg-bg border-border text-text min-w-[200px] flex-1 rounded-[var(--radius-card)] border px-2.5 py-1.5 font-mono text-[12px] outline-none"
        />
        <button
          type="button"
          onClick={play}
          className="bg-surface-2 border-border text-text hover:border-accent inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-card)] border px-3.5 py-1.5 text-[13px] transition-colors"
        >
          {t('video.play')}
        </button>
        <button
          type="button"
          onClick={copy}
          className="bg-surface-2 border-border text-text hover:border-accent inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-card)] border px-3.5 py-1.5 text-[13px] transition-colors"
        >
          {copied ? t('video.copied') : t('video.copy')}
        </button>
      </div>
      <p className="text-text-muted mt-1.5 text-[11px] leading-relaxed">
        {t('video.playHint')}
      </p>
    </div>
  )
}

function NavArrow({
  side,
  disabled,
  onClick,
}: {
  side: 'left' | 'right'
  disabled: boolean
  onClick: () => void
}) {
  const t = useT()
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={side === 'left' ? t('viewer.prevCase') : t('viewer.nextCase')}
      className={[
        'absolute top-1/2 z-10 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full text-3xl leading-none transition-colors',
        side === 'left' ? 'left-2' : 'right-2',
        disabled
          ? 'text-text-muted cursor-default opacity-20'
          : 'text-text-muted hover:bg-surface-2 hover:text-text',
      ].join(' ')}
    >
      {side === 'left' ? '‹' : '›'}
    </button>
  )
}
