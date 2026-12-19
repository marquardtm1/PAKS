import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '@/store/StoreProvider'
import { createCase } from '@/lib/case'
import { isTextCase, isVideoCase, withFrameAnnotations } from '@/lib/caseMedia'
import { filterCases, type ActiveFilter } from '@/lib/filter'
import { sortCases } from '@/lib/sort'
import { activeSet, selectionSubset } from '@/lib/activeSet'
import { setCaseDragData, type TagDragData } from '@/lib/dnd'
import { assignValueToCases } from '@/lib/tagGroupOps'
import type { Case, SortDir, SortKey } from '@/lib/types'
import { AppToolbar } from './AppToolbar'
import { FileReconnectBanner } from './FileReconnectBanner'
import { StartupStorageDialog } from './StartupStorageDialog'
import { AccountStartDialog } from './AccountStartDialog'
import { AnonymizationDialog } from './AnonymizationDialog'
import { ConflictDialog } from './ConflictDialog'
import { BackupChoiceHost } from './BackupChoiceHost'
// Hinweis: Der Datenschutz-Erststart-Hinweis ist jetzt in den StartupStorageDialog
// gefaltet (ein kombinierter Dialog), kein separates Banner mehr.
import { Sidebar } from './Sidebar'
import { ResizableSidebar } from './ResizableSidebar'
import { CaseGrid, type ViewMode } from './CaseGrid'
import { CaseFormModal, type NewCaseInput } from './CaseFormModal'
import { Lightbox } from './Lightbox'
import { Slideshow } from './Slideshow'
import { SlideshowStartDialog } from './SlideshowStartDialog'
import { PptxExportDialog } from './PptxExportDialog'
import type { SlideshowSettings } from '@/lib/slideshow/settings'
import { PracticeSession } from './PracticeSession'
import { PackageCreateDialog } from './PackageCreateDialog'
import { PackageInstallDialog, type PackageInstallIntent } from './PackageInstallDialog'
import { PracticeStartDialog, type PracticeStart } from './PracticeStartDialog'
import { practiceNow } from '@/lib/practice/clock'
import { buildQueue, dueCounts, shuffled } from '@/lib/practice/queue'
import { boxConfigOf } from '@/lib/practice/leitner'
import { withLearning, type LearningChange, type SessionConfig } from '@/lib/practice/session'
import { selfRatingTask } from '@/lib/practice/tasks'
import { SettingsModal, type SettingsTab } from './SettingsModal'
import { useT } from '@/i18n/useT'
import { setPersonalNote } from '@/lib/personalNotes'
import { BatchImportModal } from './BatchImportModal'
import { isLegacyPresentationName } from '@/lib/pptx/limits'
import { PptxImportDialog } from './PptxImportDialog'
import {
  StackImportDialog,
  type StackImportResult,
  type StackSource,
} from './StackImportDialog'
import { DuplicatesModal } from './DuplicatesModal'
import { WindowFileDrop } from './WindowFileDrop'
import { isAnyModalOpen } from './modalStack'
import { planFileDrop } from '@/lib/fileDrop'
import { useInbox } from '@/hooks/useInbox'
import { useCaseLimit } from '@/hooks/useCaseLimit'
import { isCountedCase } from '@/lib/plan/features'
import { useCan, useFeatureGate, usePlan } from '@/store/planContext'
import { PlanLimitBanner, PlanLockDialog } from './PlanLock'
import { ToastStack } from './ToastStack'
import { subscribeNotifications } from '@/lib/notifications'
import { BackupReminderBanner } from './BackupReminderBanner'
import { ConsentNoticeBanner } from './ConsentNoticeBanner'
import { pushToast, removeToast, type Toast, type ToastAction, type ToastKind } from '@/lib/toasts'

/**
 * App-Shell: verbindet Store (Daten) mit der UI-Zustandsschicht (Suche, Filter,
 * Ansicht) und ordnet Header / Sidebar / Hauptfeld an. Read-only — Add/Edit,
 * Detail-Ansicht, Diashow und Galerie folgen in späteren Schritten.
 */
/** Fortlaufende Meldungs-ID (Date.now() kann sich in einem Takt wiederholen). */
let toastSeq = 0

export function AppShell() {
  const t = useT()
  // Tarif: Funktionen ab Plus und Fall-Grenze. Durchgesetzt wird die Grenze im
  // Store; hier öffnen sich Dialoge für neue Fälle gar nicht erst.
  const { requestLock } = usePlan()
  const gate = useFeatureGate()
  const canSchedule = useCan('scheduledPractice')
  const canCreatePackage = useCan('packageCreate')
  const canExportPptx = useCan('pptxExport')
  const caseLimit = useCaseLimit()
  const {
    status,
    error,
    snapshot,
    applyMutation,
    updateSettings,
    addCase,
    updateCase,
    deleteCase,
    canUndo,
    undo,
    canRedo,
    redo,
    fileStatus,
    fileName,
    fileError,
    reconnectFile,
    conflict,
    resolveConflict,
  } = useStore()

  // UI-Zustand lebt hier (shell-lokal), nicht im persistierten Snapshot.
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const [filter, setFilter] = useState<ActiveFilter>({ kind: 'all' })
  const [view, setView] = useState<ViewMode>('grid')
  // Neuanlegen öffnet das Formular auf dem Default-Register (Bild); andere
  // Register sind im Modal per Tab erreichbar.
  const [addOpen, setAddOpen] = useState(false)
  // Aus dem Fenster abgelegte Datei, mit der das Formular öffnet (sonst leer).
  const [addDrop, setAddDrop] = useState<{ file: File; register: 'case' | 'video' } | null>(null)
  // Vollbild-Ansicht: Position im aktuellen Betrachtungs-Set (nicht Fall-ID,
  // damit Pfeil-Navigation direkt darauf arbeitet). `viewerMode` legt fest, ob
  // dieses Set das ganze gefilterte Set ist oder nur die Auswahl (Doppelklick
  // auf ein ausgewähltes Bild bei Mehrfachauswahl → Navigation nur durch die
  // Auswahl). Bei Schließen bleibt die Auswahl bewusst erhalten.
  const [viewerIndex, setViewerIndex] = useState<number | null>(null)
  const [viewerMode, setViewerMode] = useState<'all' | 'selection'>('all')
  // Fall, der gerade bearbeitet wird (Edit-Maske über der Vollbild-Ansicht).
  const [editCase, setEditCase] = useState<Case | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Tab, mit dem die Einstellungen öffnen (undefined = zuletzt gewählter).
  const [settingsTab, setSettingsTab] = useState<SettingsTab | undefined>(undefined)
  const openSettings = useCallback((tab?: SettingsTab) => {
    setSettingsTab(tab)
    setSettingsOpen(true)
  }, [])
  const [importOpen, setImportOpen] = useState(false)
  // Aus dem Fenster abgelegte Bilder, mit denen der Import-Dialog öffnet.
  const [importFiles, setImportFiles] = useState<File[]>([])
  // PowerPoint-Import (#44): gewählte Präsentation.
  const [pptxFile, setPptxFile] = useState<File | null>(null)
  // Stapel-Import (#41): Dateien aus „Importieren …“ bzw. aus dem Eingang.
  const [stackSource, setStackSource] = useState<StackSource | null>(null)
  const [inboxStack, setInboxStack] = useState<{ jobId: string; source: StackSource } | null>(null)
  const [duplicatesOpen, setDuplicatesOpen] = useState(false)
  // Diashow läuft über das beim Öffnen eingefrorene, bild-only Set (null = zu).
  const [slideshowCases, setSlideshowCases] = useState<Case[] | null>(null)
  const [slideshowSetupOpen, setSlideshowSetupOpen] = useState(false)
  // Übungsmodus: Start-Dialog offen · laufende Sitzung (key erzwingt Neustart,
  // z. B. „Nicht gewusste erneut üben") · Vollbild-Ansicht aus der Übersicht.
  const [practiceSetupOpen, setPracticeSetupOpen] = useState(false)
  const [packageCreateOpen, setPackageCreateOpen] = useState(false)
  // PowerPoint-Export (#45): offen, optional mit einem Fall aus der Großansicht.
  const [pptxExport, setPptxExport] = useState<{ single?: Case } | null>(null)
  const [packageInstall, setPackageInstall] = useState<PackageInstallIntent | null>(null)
  // Neuer Fall wartet auf das Anonymisierungs-Häkchen (withAddCase).
  const [pendingAdd, setPendingAdd] = useState<(() => void) | null>(null)
  const [practiceRun, setPracticeRun] = useState<{
    queue: string[]
    config: SessionConfig
    key: number
  } | null>(null)
  const [practiceViewer, setPracticeViewer] = useState<{ ids: string[]; index: number } | null>(null)
  // Mehrfachauswahl im Grid (UI-State, nicht persistiert). anchor = Bezugskachel
  // für Shift-Bereichsauswahl.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [anchorId, setAnchorId] = useState<string | null>(null)
  // Kurzer Hinweis (Toast), z. B. nach einem Undo. id erzwingt Neustart des
  // Auto-Ausblendens auch bei identischem Text.
  // Eingeblendete Meldungen (gestapelt; Regeln in lib/toasts.ts).
  const [toasts, setToasts] = useState<Toast[]>([])
  const notify = useCallback((text: string, kind: ToastKind = 'info', action?: ToastAction) => {
    setToasts((list) => pushToast(list, { id: ++toastSeq, kind, text, action }))
  }, [])
  const dismissToast = useCallback((id: number) => setToasts((list) => removeToast(list, id)), [])
  // Meldungen aus lib-Code und Store (lib/notifications.ts).
  useEffect(() => subscribeNotifications((n) => notify(n.text, n.kind, n.action)), [notify])

  // Sidebar-Breite: lokal für flüssiges Drag, initial aus den Settings,
  // beim Loslassen zurück in die Settings persistiert.
  const persistedWidth = snapshot?.settings.sidebarWidth
  const [sidebarWidth, setSidebarWidth] = useState(persistedWidth ?? 220)
  useEffect(() => {
    if (persistedWidth != null) setSidebarWidth(persistedWidth)
  }, [persistedWidth])

  // Gefiltert, dann sortiert. Dieselbe Reihenfolge speist Grid, Bereichsauswahl
  // (Shift) und Vollbild-Navigation — eine einzige Quelle der Anzeigereihenfolge.
  const sortKey = snapshot?.settings.sortKey ?? 'date'
  const sortDir = snapshot?.settings.sortDir ?? 'desc'
  const caseSensitive = snapshot?.settings.searchCaseSensitive ?? false
  const visibleCases = useMemo(() => {
    if (!snapshot) return []
    return sortCases(
      filterCases(snapshot.cases, query, filter, caseSensitive, snapshot.fieldDefs, snapshot.personalNotes),
      sortKey,
      sortDir,
    )
  }, [snapshot, query, filter, caseSensitive, sortKey, sortDir])

  // Paket-ID → Name (Kachel-Abzeichen, gesperrtes Formular, Lightbox).
  const packages = snapshot?.packages
  const packageNames = useMemo(
    () => new Map((packages ?? []).map((p) => [p.id, p.name])),
    [packages],
  )

  // Set, durch das die Lightbox navigiert: ganzes gefiltertes Set oder nur die
  // Auswahl (in Anzeige-Reihenfolge). Abgeleitet → Löschen/Filtern im offenen
  // Viewer bleibt konsistent (entfernte Fälle fallen heraus).
  const viewerCases = useMemo(
    () =>
      viewerMode === 'selection'
        ? selectionSubset(visibleCases, selectedIds)
        : visibleCases,
    [viewerMode, visibleCases, selectedIds],
  )

  // Vollbild-Index gültig halten, wenn sich das Set ändert (Filter, Suche,
  // Sortierung, Löschen): leeres Set → schließen; Index außerhalb → ans Ende.
  useEffect(() => {
    if (viewerIndex === null) return
    if (viewerCases.length === 0) setViewerIndex(null)
    else if (viewerIndex >= viewerCases.length)
      setViewerIndex(viewerCases.length - 1)
  }, [viewerIndex, viewerCases])

  // Auswahl zurücksetzen, wenn sich das sichtbare Set durch Filter/Suche ändert —
  // sonst blieben unsichtbare Fälle ausgewählt und würden von Entf miterfasst.
  useEffect(() => {
    setSelectedIds(new Set())
    setAnchorId(null)
  }, [filter, query])

  // Rückgängigmachen samt Rückmeldung. Ein Pfad für Strg+Z und Button: undo()
  // liefert das Label der zurückgenommenen Aktion, das als Toast erscheint.
  const runUndo = useCallback(() => {
    const label = undo()
    setSelectedIds(new Set())
    setAnchorId(null)
    if (label) notify(t('app.undoToast', { label }))
  }, [undo, t, notify])

  // Wiederherstellen (Gegenstück zu runUndo): selber Pfad für Strg+Y /
  // Strg+Shift+Z und die Buttons; redo() liefert das Label für den Toast.
  const runRedo = useCallback(() => {
    const label = redo()
    setSelectedIds(new Set())
    setAnchorId(null)
    if (label) notify(t('app.redoToast', { label }))
  }, [redo, t, notify])

  // Tastatur im Grid-Kontext: Entf löscht die Auswahl, Strg/Cmd+Z macht die
  // letzte Datenänderung rückgängig. Gemeinsame Guards: nicht bei offenem
  // Overlay und nicht während Texteingaben (Input/Textarea/contenteditable).
  // Irgendetwas liegt über der Hauptansicht (Dialog, Großansicht, Diashow,
  // Übung) → Fenster-Ablage und automatisches Öffnen des Eingangs warten.
  // Wird erst beim Ereignis aufgerufen, liest also den Stand dieses Renders.
  const isMainBlocked = () =>
    isAnyModalOpen() ||
    viewerIndex !== null ||
    slideshowCases !== null ||
    practiceRun !== null ||
    practiceViewer !== null
  const inbox = useInbox({
    isBlocked: isMainBlocked,
    notify,
  })

  const overlayOpen =
    inbox.job !== null ||
    viewerIndex !== null || addOpen || editCase !== null ||
    settingsOpen || importOpen || stackSource !== null || duplicatesOpen || conflict !== null ||
    slideshowCases !== null || slideshowSetupOpen || practiceSetupOpen || practiceRun !== null ||
    packageCreateOpen || packageInstall !== null || pptxExport !== null
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (overlayOpen) return
      const el = document.activeElement as HTMLElement | null
      if (
        el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.isContentEditable)
      )
        return

      if (e.key === 'Escape') {
        // Rangfolge: Offene Overlays fangen Esc selbst ab (sie schließen sich)
        // und werden vom overlayOpen-Guard oben ausgeschlossen, bevor wir hier
        // ankommen. Hier landet Esc also nur ohne Overlay/Texteingabe — dann
        // hebt es eine bestehende Mehrfachauswahl auf.
        if (selectedIds.size === 0) return
        e.preventDefault()
        setSelectedIds(new Set())
        setAnchorId(null)
      } else if (e.key === 'Delete') {
        if (selectedIds.size === 0) return
        e.preventDefault()
        const n = selectedIds.size
        if (window.confirm(t(n === 1 ? 'app.deleteConfirmOne' : 'app.deleteConfirmOther', { count: n }))) {
          const ids = selectedIds
          applyMutation(
            (s) => ({ ...s, cases: s.cases.filter((c) => !ids.has(c.id)) }),
            { label: n === 1 ? t('app.undoDeleteOne') : t('app.undoDeleteOther', { count: n }) },
          )
          setSelectedIds(new Set())
          setAnchorId(null)
        }
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'a'
      ) {
        // Strg+A markiert ausschließlich das aktuell sichtbare (gefilterte +
        // gesuchte) Set — NICHT den ganzen Bestand. Die Guards oben verhindern,
        // dass wir hier die native Text-Markierung in Such-/Eingabefeldern
        // kapern. preventDefault unterdrückt die Browser-Volltextmarkierung.
        if (visibleCases.length === 0) return
        e.preventDefault()
        setSelectedIds(new Set(visibleCases.map((c) => c.id)))
        setAnchorId(null)
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'z'
      ) {
        // Strg/Cmd+Z → Undo.
        if (!canUndo) return
        e.preventDefault()
        runUndo()
      } else if (
        (e.ctrlKey || e.metaKey) &&
        ((e.shiftKey && e.key.toLowerCase() === 'z') ||
          (!e.shiftKey && e.key.toLowerCase() === 'y'))
      ) {
        // Strg/Cmd+Shift+Z ODER Strg/Cmd+Y → Redo.
        if (!canRedo) return
        e.preventDefault()
        runRedo()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [
    overlayOpen,
    selectedIds,
    visibleCases,
    applyMutation,
    canUndo,
    runUndo,
    canRedo,
    runRedo,
    t,
  ])

  if (status === 'loading') {
    return <CenterMessage>{t('app.loading')}</CenterMessage>
  }
  if (status === 'error' || !snapshot) {
    return (
      <CenterMessage tone="danger">
        {t('app.loadError', { error: error ?? t('app.loadErrorUnknown') })}
      </CenterMessage>
    )
  }

  const toggleTheme = () =>
    updateSettings({ theme: snapshot.settings.theme === 'dark' ? 'light' : 'dark' })

  const commitSidebarWidth = (width: number) => {
    setSidebarWidth(width)
    updateSettings({ sidebarWidth: width })
  }

  const overLimit = caseLimit.state === 'over'
  /**
   * Neuen eigenen Fall anlegen (Formular, Import, Ablegen im Fenster): erst die
   * Fall-Grenze (ohne Konto: 0 → Hinweis „Anmelden / Konto erstellen“), dann
   * einmalig das Anonymisierungs-Häkchen, falls es noch fehlt; danach `action`.
   */
  const withAddCase = (action: () => void) => {
    if (caseLimit.remaining !== null && caseLimit.remaining <= 0) {
      requestLock({ kind: 'limitAdd' })
      return
    }
    if (!snapshot.settings.disclaimerAccepted) {
      setPendingAdd(() => action)
      return
    }
    action()
  }
  /** Paket installieren/aktualisieren/Gelöschte wiederherstellen — ab Gratis (Konto). */
  const openPackageInstall = (intent: PackageInstallIntent) => {
    if (gate('packageInstall')) setPackageInstall(intent)
  }
  /** Eigener Fall über der Grenze: nur Tags und eigene Notiz änderbar. */
  const limitLocked = (c: Case) => overLimit && isCountedCase(c)

  const handleCreate = (data: NewCaseInput) => {
    addCase(createCase(data))
  }

  // Dateien aus dem Explorer ins Fenster abgelegt: eine Bild-/Videodatei →
  // Formular, mehrere Bilder → Import-Dialog, sonst Hinweis.
  const handleWindowFiles = (files: File[]) => {
    const plan = planFileDrop(files)
    if (plan.kind === 'legacyPresentation') {
      notify(t('pptx.error.legacy'), 'warning')
      return
    }
    if (plan.kind === 'presentationsOneByOne') {
      notify(t('app.dropPresentationsOneByOne'), 'warning')
      return
    }
    if (plan.kind === 'presentation') {
      withAddCase(() => setPptxFile(plan.file))
      return
    }
    if (plan.kind === 'reject') {
      notify(t(plan.videosOnly ? 'app.dropVideosOneByOne' : 'app.dropRejected'), 'warning')
      return
    }
    withAddCase(() => {
      if (plan.kind === 'form') {
        setAddDrop({ file: plan.file, register: plan.register })
        setAddOpen(true)
      } else {
        setImportFiles(plan.files)
        setImportOpen(true)
      }
    })
    const skipped = plan.rejected + (plan.kind === 'import' ? plan.skippedVideos : 0)
    if (skipped > 0) {
      notify(
        skipped === 1 ? t('app.dropSkippedOne') : t('app.dropSkippedOther', { count: skipped }),
        'warning',
      )
    }
  }

  // Batch-Import: alle neuen Fälle in EINEM applyMutation einfügen (ein Persist).
  /** Fall aus einem Stapel-Import (eine Serie). */
  const stackCaseInput = (r: StackImportResult): NewCaseInput => ({
    title: r.title,
    fields: {},
    items: [r.item],
    groupValues: {},
    freeTags: [],
  })
  const handleStackImport = (r: StackImportResult) => {
    addCase(createCase(stackCaseInput(r)))
    setStackSource(null)
  }

  const handleBatchImport = (inputs: NewCaseInput[]) => {
    if (!inputs.length) return
    const now = Date.now()
    const newCases = inputs.map((d, i) => createCase(d, now + i))
    // In Auswahlreihenfolge oben einfügen (erstes Bild zuerst).
    applyMutation((s) => ({ ...s, cases: [...newCases, ...s.cases] }), {
      label:
        newCases.length === 1
          ? t('app.undoImportOne')
          : t('app.undoImportOther', { count: newCases.length }),
    })
  }

  // Doppelklick → Vollbild-Ansicht. Regel analog zum Drag-Tagging: wird ein
  // ausgewähltes Bild bei aktiver Mehrfachauswahl angefasst, navigiert der
  // Viewer nur durch die Auswahl; sonst durch das ganze gefilterte Set.
  const openViewer = (id: string) => {
    const useSelection = selectedIds.size > 1 && selectedIds.has(id)
    const set = useSelection
      ? selectionSubset(visibleCases, selectedIds)
      : visibleCases
    const i = set.findIndex((c) => c.id === id)
    if (i < 0) return
    setViewerMode(useSelection ? 'selection' : 'all')
    setViewerIndex(i)
  }

  // Einfachklick-Auswahl mit Modifiern (Reihenfolge = sortiertes Anzeige-Set):
  //  - Shift: Bereich von der Bezugskachel (anchor) bis hier; mit Strg additiv.
  //  - Strg/Cmd: einzelne Kachel hinzufügen/entfernen.
  //  - ohne Modifier: nur diese Kachel.
  const handleCardSelect = (id: string, e: React.MouseEvent) => {
    const additive = e.ctrlKey || e.metaKey
    if (e.shiftKey && anchorId) {
      const ids = visibleCases.map((c) => c.id)
      const a = ids.indexOf(anchorId)
      const b = ids.indexOf(id)
      if (a === -1 || b === -1) {
        setSelectedIds(new Set([id]))
        setAnchorId(id)
        return
      }
      const [lo, hi] = a < b ? [a, b] : [b, a]
      const range = ids.slice(lo, hi + 1)
      setSelectedIds((prev) => {
        const base = additive ? new Set(prev) : new Set<string>()
        for (const r of range) base.add(r)
        return base
      })
      // anchor bleibt bewusst stehen (weitere Shift-Klicks gehen von dort aus).
    } else if (additive) {
      setSelectedIds((prev) => {
        const next = new Set(prev)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      })
      setAnchorId(id)
    } else {
      setSelectedIds(new Set([id]))
      setAnchorId(id)
    }
  }

  const clearSelection = () => {
    setSelectedIds(new Set())
    setAnchorId(null)
  }

  // Drag-Start einer Kachel. Entscheidet anhand der Auswahl, welche Fälle gezogen
  // werden: einen AUSGEWÄHLTEN Fall ziehen → alle ausgewählten mitnehmen; einen
  // NICHT ausgewählten ziehen → nur diesen, und die Auswahl auf genau ihn setzen
  // (sonst würde eine unsichtbar bestehende Auswahl mit-getaggt — verwirrend).
  const handleCardDragStart = (id: string, e: React.DragEvent) => {
    let ids: string[]
    if (selectedIds.has(id)) {
      ids = Array.from(selectedIds)
    } else {
      ids = [id]
      setSelectedIds(new Set([id]))
      setAnchorId(id)
    }
    setCaseDragData(e, ids)
  }

  // Kategorie-Wert aus der Seitenleiste auf eine Kachel gezogen. Gleiche Regel
  // wie beim Kachel-Drag: Ziel ist Teil einer Mehrfachauswahl → alle
  // ausgewählten taggen; sonst nur diese Kachel.
  const handleCardTagDrop = (id: string, tag: TagDragData) => {
    const ids = selectedIds.has(id) && selectedIds.size > 1 ? Array.from(selectedIds) : [id]
    applyMutation((s) => assignValueToCases(s, ids, tag.groupId, tag.value), {
      label: ids.length === 1 ? t('app.undoTagOne') : t('app.undoTagOther', { count: ids.length }),
    })
  }

  const handleSortChange = (key: SortKey, dir: SortDir) => {
    updateSettings({ sortKey: key, sortDir: dir })
  }

  // Diashow (#36): erst der Start-Dialog (Umfang, Reihenfolge, Dauer …). Das
  // gewählte Set wird beim Start eingefroren, damit es während der Show stabil
  // bleibt; die Einstellungen merkt sich PAKS.
  const openSlideshow = () => setSlideshowSetupOpen(true)
  const startSlideshow = (cases: Case[], chosen: SlideshowSettings) => {
    updateSettings(chosen)
    setSlideshowSetupOpen(false)
    setSlideshowCases(cases)
  }

  // Übungsmodus — Zähler „fällig · neu" für das aktive Set (Auswahl bzw. Ansicht).
  const practiceCounts = (() => {
    if (!canSchedule) return null
    const set = activeSet(visibleCases, selectedIds).filter((c) =>
      selfRatingTask.eligible(c, { fieldDefs: snapshot.fieldDefs, settings: snapshot.settings }),
    )
    const st = snapshot.settings
    const n = dueCounts(
      set,
      snapshot.learning,
      practiceNow(),
      boxConfigOf(st),
      st.practiceSessionSize,
      st.practiceNewPerSession,
    )
    return { due: n.due, fresh: n.newNext }
  })()

  const startPractice = (start: PracticeStart) => {
    const queue = buildQueue(start.cases, snapshot.learning, {
      mode: start.mode,
      now: practiceNow(),
      cfg: boxConfigOf(snapshot.settings),
      size: start.size,
      newPerSession: start.newPerSession,
      order: start.order,
    })
    setPracticeSetupOpen(false)
    setPracticeRun({
      queue,
      config: {
        mode: start.mode,
        task: start.task,
        reveal: start.reveal,
        boxes: boxConfigOf(snapshot.settings),
        repeat: start.repeat,
      },
      key: Date.now(),
    })
  }
  // Lernstand speichern — bewusst OHNE globalen Rückgängig-Verlauf (die Sitzung
  // hat ihren eigenen).
  const saveLearning = (change: LearningChange) =>
    applyMutation((s) => withLearning(s, change), { recordUndo: false })

  // Vollbild-Ansicht aus der Übungs-Übersicht: nur noch vorhandene Fälle.
  const practiceViewerCases = practiceViewer
    ? practiceViewer.ids
        .map((id) => snapshot.cases.find((c) => c.id === id))
        .filter((c): c is Case => c !== undefined)
    : []
  const practiceViewerIndex = practiceViewer
    ? Math.min(practiceViewer.index, practiceViewerCases.length - 1)
    : -1

  return (
    <div className="flex h-full flex-col overflow-x-clip">
      <AppToolbar
        onAddCase={() =>
          withAddCase(() => {
            setAddDrop(null)
            setAddOpen(true)
          })
        }
        onImport={() =>
          withAddCase(() => {
            setImportFiles([])
            setImportOpen(true)
          })
        }
        inboxCount={inbox.active ? inbox.count : null}
        onOpenInbox={inbox.open}
        onFindDuplicates={() => setDuplicatesOpen(true)}
        onExportPptx={() => {
          if (gate('pptxExport')) setPptxExport({})
        }}
        canExportPptx={canExportPptx}
        onPractice={() => setPracticeSetupOpen(true)}
        practiceCounts={practiceCounts}
        onSlideshow={openSlideshow}
        onInstallPackage={() => openPackageInstall({})}
        onCreatePackage={() => {
          if (gate('packageCreate')) setPackageCreateOpen(true)
        }}
        canCreatePackage={canCreatePackage}
        onManagePackages={() => openSettings('packages')}
        onOpenSettings={openSettings}
        canUndo={canUndo}
        onUndo={runUndo}
        canRedo={canRedo}
        onRedo={runRedo}
        theme={snapshot.settings.theme}
        onToggleTheme={toggleTheme}
        shortcutsEnabled={!overlayOpen}
        onFocusSearch={() => {
          searchRef.current?.focus()
          searchRef.current?.select()
        }}
      />
      <PlanLimitBanner />
      <ConsentNoticeBanner />
      <BackupReminderBanner />
      <FileReconnectBanner
        status={fileStatus}
        fileName={fileName}
        fileError={fileError}
        onReconnect={() => void reconnectFile()}
      />
      <div className="flex min-h-0 flex-1">
        <ResizableSidebar width={sidebarWidth} onCommit={commitSidebarWidth}>
          <Sidebar
            cases={snapshot.cases}
            tagGroups={snapshot.tagGroups}
            fieldDefs={snapshot.fieldDefs}
            packages={snapshot.packages}
            personalNotes={snapshot.personalNotes}
            activeFilter={filter}
            onFilterChange={setFilter}
            mutate={applyMutation}
            query={query}
            onQueryChange={setQuery}
            searchRef={searchRef}
            caseSensitive={snapshot.settings.searchCaseSensitive}
            onToggleCaseSensitive={() =>
              updateSettings({
                searchCaseSensitive: !snapshot.settings.searchCaseSensitive,
              })
            }
          />
        </ResizableSidebar>
        <CaseGrid
          cases={visibleCases}
          totalCases={snapshot.cases.length}
          tagGroups={snapshot.tagGroups}
          fieldDefs={snapshot.fieldDefs}
          view={view}
          onViewChange={setView}
          sortKey={snapshot.settings.sortKey}
          sortDir={snapshot.settings.sortDir}
          onSortChange={handleSortChange}
          selectedIds={selectedIds}
          onCardSelect={handleCardSelect}
          onCardOpen={openViewer}
          onCardEdit={(id) => {
            const found = snapshot.cases.find((x) => x.id === id)
            if (found) setEditCase(found)
          }}
          onCardDelete={deleteCase}
          onCardDragStart={handleCardDragStart}
          onCardTagDrop={handleCardTagDrop}
          onClearSelection={clearSelection}
          packageNames={packageNames}
          personalNotes={snapshot.personalNotes}
        />
      </div>

      {addOpen && (
        <CaseFormModal
          mode={addDrop?.register ?? 'case'}
          tagGroups={snapshot.tagGroups}
          fieldDefs={snapshot.fieldDefs}
          settings={snapshot.settings}
          initialFile={addDrop?.file}
          onSubmit={handleCreate}
          onClose={() => {
            setAddOpen(false)
            setAddDrop(null)
          }}
        />
      )}

      {viewerIndex !== null && viewerCases[viewerIndex] && (
        <Lightbox
          cases={viewerCases}
          index={viewerIndex}
          tagGroups={snapshot.tagGroups}
          fieldDefs={snapshot.fieldDefs}
          packageNames={packageNames}
          isLimitLocked={limitLocked}
          personalNotes={snapshot.personalNotes}
          notesDefaultOpen={snapshot.settings.notesExpandedByDefault}
          onIndexChange={setViewerIndex}
          onEdit={setEditCase}
          onDelete={deleteCase}
          onExportPptx={(c) => {
            if (gate('pptxExport')) setPptxExport({ single: c })
          }}
          onAnnotationsChange={(id, frame, annotations) =>
            updateCase(id, (c) => ({ items: withFrameAnnotations(c.items, frame, annotations) }))
          }
          stackWheel={snapshot.settings.stackScroll}
          onStackWheelChange={(on) => updateSettings({ stackScroll: on })}
          onCoverChange={(id, series, slice) =>
            updateCase(id, (c) => ({
              items: c.items.map((it, i) => (i === series ? { ...it, cover: slice } : it)),
            }))
          }
          onUndo={runUndo}
          canUndo={canUndo}
          onRedo={runRedo}
          canRedo={canRedo}
          onClose={() => setViewerIndex(null)}
        />
      )}

      {packageCreateOpen && (
        <PackageCreateDialog
          snapshot={snapshot}
          viewCases={visibleCases}
          selectionCases={selectedIds.size > 1 ? selectionSubset(visibleCases, selectedIds) : []}
          applyMutation={applyMutation}
          onDone={(text) => {
            setPackageCreateOpen(false)
            notify(text, 'success')
          }}
          onClose={() => setPackageCreateOpen(false)}
        />
      )}

      {pptxExport && (
        <PptxExportDialog
          snapshot={snapshot}
          singleCase={pptxExport.single}
          viewCases={visibleCases}
          selectionCases={selectedIds.size > 1 ? selectionSubset(visibleCases, selectedIds) : []}
          allCases={sortCases(snapshot.cases, sortKey, sortDir)}
          onRemember={(chosen) => updateSettings(chosen)}
          onDone={(text) => {
            setPptxExport(null)
            notify(text, 'success')
          }}
          onClose={() => setPptxExport(null)}
        />
      )}

      {practiceSetupOpen && (
        <PracticeStartDialog
          viewCases={visibleCases}
          selectionCases={selectedIds.size > 1 ? selectionSubset(visibleCases, selectedIds) : []}
          allCases={sortCases(snapshot.cases, sortKey, sortDir)}
          learning={snapshot.learning}
          fieldDefs={snapshot.fieldDefs}
          settings={snapshot.settings}
          now={practiceNow()}
          onStart={startPractice}
          onOpenSettings={() => openSettings('practice')}
          onClose={() => setPracticeSetupOpen(false)}
        />
      )}

      {practiceRun && (
        <PracticeSession
          key={practiceRun.key}
          queue={practiceRun.queue}
          config={practiceRun.config}
          cases={snapshot.cases}
          learning={snapshot.learning}
          fieldDefs={snapshot.fieldDefs}
          settings={snapshot.settings}
          personalNotes={snapshot.personalNotes}
          suspended={practiceViewer !== null || editCase !== null}
          onLearningChange={saveLearning}
          onOpenCases={(ids, index) => setPracticeViewer({ ids, index })}
          onRepeat={(ids) =>
            setPracticeRun((run) =>
              run && {
                queue: shuffled(ids, Math.random),
                config: { ...run.config, mode: 'all' },
                key: Date.now(),
              },
            )
          }
          onClose={() => setPracticeRun(null)}
        />
      )}

      {practiceViewer && practiceViewerCases.length > 0 && (
        <Lightbox
          cases={practiceViewerCases}
          index={practiceViewerIndex}
          tagGroups={snapshot.tagGroups}
          fieldDefs={snapshot.fieldDefs}
          packageNames={packageNames}
          isLimitLocked={limitLocked}
          personalNotes={snapshot.personalNotes}
          notesDefaultOpen={snapshot.settings.notesExpandedByDefault}
          onIndexChange={(i) => setPracticeViewer((v) => v && { ...v, index: i })}
          onEdit={setEditCase}
          onDelete={deleteCase}
          onAnnotationsChange={(id, frame, annotations) =>
            updateCase(id, (c) => ({ items: withFrameAnnotations(c.items, frame, annotations) }))
          }
          stackWheel={snapshot.settings.stackScroll}
          onStackWheelChange={(on) => updateSettings({ stackScroll: on })}
          onCoverChange={(id, series, slice) =>
            updateCase(id, (c) => ({
              items: c.items.map((it, i) => (i === series ? { ...it, cover: slice } : it)),
            }))
          }
          onUndo={runUndo}
          canUndo={canUndo}
          onRedo={runRedo}
          canRedo={canRedo}
          onClose={() => setPracticeViewer(null)}
        />
      )}

      {editCase && (
        <CaseFormModal
          mode={
            isVideoCase(editCase) ? 'video' : isTextCase(editCase) ? 'text' : 'case'
          }
          tagGroups={snapshot.tagGroups}
          fieldDefs={snapshot.fieldDefs}
          settings={snapshot.settings}
          initial={editCase}
          packageName={
            editCase.origin.kind === 'package' ? (packageNames.get(editCase.origin.packageId) ?? '') : undefined
          }
          limitLocked={limitLocked(editCase)}
          personalNote={snapshot.personalNotes[editCase.id]?.text}
          onSubmit={(data, note) => {
            if (editCase.origin.kind !== 'package' && !limitLocked(editCase)) {
              updateCase(editCase.id, data)
              return
            }
            // Paket-Fall: Tags + eigene Notiz in EINER Mutation (ein Rückgängig-Schritt).
            const id = editCase.id
            applyMutation(
              (s) =>
                setPersonalNote(
                  {
                    ...s,
                    cases: s.cases.map((x) =>
                      x.id === id ? { ...x, groupValues: data.groupValues, freeTags: data.freeTags } : x,
                    ),
                  },
                  id,
                  note ?? '',
                  Date.now(),
                ),
              { label: t('caseForm.undoPackageCase') },
            )
          }}
          onClose={() => setEditCase(null)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          snapshot={snapshot}
          tagGroups={snapshot.tagGroups}
          settings={snapshot.settings}
          updateSettings={updateSettings}
          applyMutation={applyMutation}
          onInstallPackage={openPackageInstall}
          onNotify={(text) => notify(text, 'success')}
          initialTab={settingsTab}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {packageInstall && (
        <PackageInstallDialog
          snapshot={snapshot}
          intent={packageInstall}
          applyMutation={applyMutation}
          onDone={(text) => {
            setPackageInstall(null)
            notify(text, 'success')
          }}
          onClose={() => setPackageInstall(null)}
        />
      )}

      {importOpen && (
        <BatchImportModal
          tagGroups={snapshot.tagGroups}
          settings={snapshot.settings}
          updateSettings={updateSettings}
          initialFiles={importFiles}
          remaining={caseLimit.remaining}
          onImport={handleBatchImport}
          onAsStack={(files) => {
            setImportOpen(false)
            setImportFiles([])
            setStackSource({ kind: 'images', files })
          }}
          onPresentation={(file) => {
            if (isLegacyPresentationName(file.name)) {
              notify(t('pptx.error.legacy'), 'warning')
              return
            }
            setImportOpen(false)
            setImportFiles([])
            setPptxFile(file)
          }}
          onClose={() => {
            setImportOpen(false)
            setImportFiles([])
          }}
        />
      )}

      {pptxFile && (
        <PptxImportDialog
          file={pptxFile}
          fieldDefs={snapshot.fieldDefs}
          tagGroups={snapshot.tagGroups}
          remaining={caseLimit.remaining}
          onImport={(r) => handleBatchImport(r.cases)}
          onClose={() => setPptxFile(null)}
        />
      )}

      {stackSource && (
        <StackImportDialog
          source={stackSource}
          remaining={caseLimit.remaining}
          onImport={handleStackImport}
          onClose={() => setStackSource(null)}
        />
      )}

      {duplicatesOpen && (
        <DuplicatesModal
          cases={snapshot.cases}
          tagGroups={snapshot.tagGroups}
          applyMutation={applyMutation}
          onClose={() => setDuplicatesOpen(false)}
        />
      )}

      <PlanLockDialog />

      {conflict && (
        <ConflictDialog conflict={conflict} onResolve={resolveConflict} />
      )}
      <BackupChoiceHost />

      {/* Start-Dialog (Weg B nicht verbunden): Willkommen (frisch) bzw. Warnung
          (echte Daten nur im Browser). Entscheidet/zeigt sich selbst. */}
      <StartupStorageDialog />
      <AccountStartDialog />
      {pendingAdd && (
        <AnonymizationDialog
          onConfirm={() => {
            updateSettings({ disclaimerAccepted: true })
            const action = pendingAdd
            setPendingAdd(null)
            action()
          }}
          onCancel={() => setPendingAdd(null)}
        />
      )}

      {slideshowSetupOpen && (
        <SlideshowStartDialog
          viewCases={visibleCases}
          selectionCases={selectedIds.size > 1 ? selectionSubset(visibleCases, selectedIds) : []}
          allCases={sortCases(snapshot.cases, sortKey, sortDir)}
          settings={snapshot.settings}
          onStart={startSlideshow}
          onClose={() => setSlideshowSetupOpen(false)}
        />
      )}

      {slideshowCases && (
        <Slideshow
          cases={slideshowCases}
          tagGroups={snapshot.tagGroups}
          fieldDefs={snapshot.fieldDefs}
          settings={snapshot.settings}
          personalNotes={snapshot.personalNotes}
          updateSettings={updateSettings}
          onClose={() => setSlideshowCases(null)}
        />
      )}

      {/* Eingang des Sync-Ordners: dieselben Dialoge wie beim Ablegen im Fenster. */}
      {inbox.job?.kind === 'form' && (
        <CaseFormModal
          key={inbox.job.id}
          mode={inbox.job.register}
          tagGroups={snapshot.tagGroups}
          fieldDefs={snapshot.fieldDefs}
          settings={snapshot.settings}
          initialFile={inbox.job.entry.file}
          onSubmit={(data, _note, cropped) => inbox.submit([data], undefined, cropped)}
          onClose={inbox.close}
        />
      )}
      {inbox.job?.kind === 'import' && inboxStack?.jobId === inbox.job.id && (
        <StackImportDialog
          key={`stack-${inbox.job.id}`}
          source={inboxStack.source}
          remaining={caseLimit.remaining}
          askDeleteOriginals
          onImport={(r) => {
            inbox.submit([stackCaseInput(r)], {
              usedFiles: r.usedFiles,
              deleteOriginals: r.deleteOriginals,
            })
            setInboxStack(null)
            inbox.close()
          }}
          onClose={() => {
            setInboxStack(null)
            inbox.close()
          }}
        />
      )}
      {inbox.job?.kind === 'presentation' && (
        <PptxImportDialog
          key={inbox.job.id}
          file={inbox.job.entry.file}
          fieldDefs={snapshot.fieldDefs}
          tagGroups={snapshot.tagGroups}
          remaining={caseLimit.remaining}
          askDeleteOriginal
          onImport={(r) => {
            const file = inbox.job?.kind === 'presentation' ? inbox.job.entry.file : null
            inbox.submit(r.cases, { usedFiles: file ? [file] : [], deleteOriginals: r.deleteOriginal })
          }}
          onClose={inbox.close}
        />
      )}
      {inbox.job?.kind === 'import' && inboxStack?.jobId !== inbox.job.id && (
        <BatchImportModal
          key={inbox.job.id}
          tagGroups={snapshot.tagGroups}
          settings={snapshot.settings}
          updateSettings={updateSettings}
          initialFiles={inbox.job.entries.map((e) => e.file)}
          onImport={inbox.submit}
          onAsStack={(files) =>
            setInboxStack({ jobId: inbox.job!.id, source: { kind: 'images', files } })
          }
          onClose={inbox.close}
        />
      )}

      <WindowFileDrop isBlocked={isMainBlocked} onDropFiles={handleWindowFiles} />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}

function CenterMessage({
  children,
  tone = 'muted',
}: {
  children: React.ReactNode
  tone?: 'muted' | 'danger'
}) {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <p className={tone === 'danger' ? 'text-danger text-sm' : 'text-text-muted text-sm'}>
        {children}
      </p>
    </div>
  )
}
