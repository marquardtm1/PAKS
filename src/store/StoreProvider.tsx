import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { IndexedDBAdapter, discardLegacyStorage } from '@/lib/persistence/indexeddb'
import { PersistenceManager } from '@/lib/persistence/manager'
import {
  FolderAdapter,
  FolderMediaMirror,
  ensureReadwritePermission,
  inspectFolder,
  isAbortError,
  supportsFolderSync,
} from '@/lib/persistence/folder'
import { mediaService } from '@/lib/persistence/mediaService'
import { createDebouncedSaver, flushOnLeave } from '@/lib/persistence/debouncedSave'
import { notify } from '@/lib/notifications'
import { openInbox } from '@/lib/persistence/inbox'
import { normalizeLocale, translate, type Locale } from '@/i18n/translate'
import { clearHandle, loadHandle, saveHandle } from '@/lib/persistence/handleStore'
import {
  SnapshotFormatError,
  snapshotFormatErrorText,
  type Snapshot,
} from '@/lib/persistence/format'
import { createStartSnapshot, welcomeStep, withWelcomeNote } from '@/lib/seed'
import { accessState } from '@/lib/plan/gate'
import { wipeDeviceStorage } from '@/lib/persistence/wipe'
import { allReferencedHashes, isTextCase, isVideoCase } from '@/lib/caseMedia'
import { dropThroughLast } from '@/lib/historyTrim'
import {
  protectPackageCases,
  pruneOrphans,
  restoreForUndo,
  trackDeletedPackageCases,
} from '@/lib/integrity'
import type { Case, Settings } from '@/lib/types'
import { enforceCaseLimit } from '@/lib/plan/caseLimit'
import { canUse, ownCaseLimit } from '@/lib/plan/features'
import { usePlan } from './planContext'

/**
 * Status der lebenden Datei (Weg B):
 *  - unsupported:     Browser kann es nicht (Firefox/Safari) → nur Weg A.
 *  - none:            unterstützt, aber keine Datei verbunden.
 *  - connected:       Datei verbunden, jede Änderung wird live hineingeschrieben.
 *  - needs-reconnect: nach Reload bekannt, aber Schreibrecht muss per Klick erneut
 *                     erteilt werden (API-Eigenheit) → Reconnect-Band.
 *  - error:           letzter Datei-Schreibvorgang scheiterte (Stick weg o. Ä.);
 *                     der IndexedDB-Spiegel hält die Daten weiterhin.
 */
export type FileStatus =
  | 'unsupported'
  | 'none'
  | 'connected'
  | 'needs-reconnect'
  | 'error'

/** Live-Status des Datei-Schreibens — für den „Speichert …/Gespeichert"-Indikator. */
export type FileSaveState = 'idle' | 'saving' | 'saved' | 'error'

/** Auswahl im Konflikt-Dialog beim Verbinden einer abweichenden Datei. */
export type ConflictChoice = 'file' | 'local' | 'cancel'

/**
 * Daten für den Konflikt-Dialog: beide Stände + Speicherzeit, damit der Nutzer
 * informiert entscheidet, welche Seite gewinnt — der Dialog zeigt je Seite, was
 * nur dort liegt (lib/snapshotDiff). localSavedAt kann null sein, wenn lokal noch
 * nichts gespeichert war.
 */
export interface FileConflict {
  /**
   * connect: beim Verbinden (Abbrechen möglich). external: paks.json wurde von
   * außen geändert (anderes Gerät, Cloud-Ordner) — eine Seite muss gewählt werden.
   */
  reason: 'connect' | 'external'
  fileName: string
  /** Stand im Ordner. */
  folder: Snapshot
  fileSavedAt: string
  /** Stand im Browser. */
  browser: Snapshot
  localSavedAt: string | null
}

/** Sprache der Oberfläche aus dem Stand (vor dem Laden: Standard). */
function localeOf(snapshot: Snapshot | null | undefined): Locale {
  return normalizeLocale(snapshot?.settings.locale)
}

/** Lesbare Fehlermeldung aus einem unbekannten Fehlerwert. */
function errorMessage(error: unknown, locale: Locale): string {
  if (error instanceof SnapshotFormatError) return snapshotFormatErrorText(locale, error)
  return error instanceof Error ? error.message : String(error)
}

/**
 * Verify-Gate: schreibt den Snapshot und liest ihn sofort zurück, um zu
 * bestätigen, dass der Schreibvorgang physisch und vollständig gelandet ist,
 * BEVOR die Datei als verlässliche Senke gilt. Vergleicht die Fall- und
 * Gruppen-Anzahl (günstig; ein voller Byte-Vergleich wäre bei Hunderten MB
 * Bilddaten zu teuer). Wirft bei Abweichung.
 */
async function writeAndVerify(
  adapter: FolderAdapter,
  snapshot: Snapshot,
): Promise<void> {
  await adapter.save(snapshot)
  const readBack = await adapter.load()
  if (
    !readBack ||
    readBack.cases.length !== snapshot.cases.length ||
    readBack.tagGroups.length !== snapshot.tagGroups.length
  ) {
    throw new Error(translate(localeOf(snapshot), 'sync.verifyFailed'))
  }
}

/**
 * Günstige Heuristik, ob sich Datei-Inhalt und aktueller Stand unterscheiden:
 * Fallzahl + Tag-Gruppen. Bewusst KEIN tiefer Inhalts-/Bildvergleich (zu teuer
 * bei Hunderten MB Bilddaten). Bei „unterscheidet sich" entscheidet der Nutzer
 * im Konflikt-Dialog (savedAt-informiert); ein gleich-langer Inhaltsedit bleibt
 * als bewusste Grenze unerkannt (echtes Merge wäre B3).
 */
function snapshotsDiffer(a: Snapshot, b: Snapshot): boolean {
  return (
    a.cases.length !== b.cases.length ||
    JSON.stringify(a.tagGroups) !== JSON.stringify(b.tagGroups)
  )
}

/**
 * Zentraler App-Store. Hält den geladenen Snapshot und kapselt den einzigen
 * Schreibpfad in die Persistenz. Die UI kennt nur diesen Store, nie den
 * konkreten Adapter — der Wechsel auf Weg B (lebende Datei) bleibt eine reine
 * Adapter-Frage.
 *
 * applyMutation() ist die gemeinsame Grundlage für alle künftigen Änderungen
 * (Add/Edit/Delete, Tag-Gruppen): es nimmt eine reine Snapshot→Snapshot-
 * Funktion, aktualisiert den State und persistiert (debounced).
 */

type Status = 'loading' | 'ready' | 'error'

interface StoreValue {
  /**
   * Originaldatei endgültig löschen (Browser + Sync-Ordner), z. B. nach dem
   * Zuschnitt eines Einzelbilds (#41) — nur, wenn kein Fall sie verwendet.
   * Kappt den Rückgängig-/Wiederherstellen-Verlauf, sodass kein Schritt mehr
   * auf sie verweist. Liefert false, wenn sie noch verwendet wird.
   */
  purgeMedia: (hash: string) => Promise<boolean>
  status: Status
  error: string | null
  snapshot: Snapshot | null
  /**
   * Reine Transformation des Snapshots; State-Update + Persistenz erledigt der
   * Store. Standardmäßig wird der vorherige Zustand für Undo gemerkt; reine
   * Settings-Änderungen schalten das per `recordUndo: false` ab.
   */
  applyMutation: (fn: (current: Snapshot) => Snapshot, opts?: MutationOptions) => void
  /** Teil-Update der Settings (theme, sidebarWidth, disclaimer …). Nicht undobar. */
  updateSettings: (patch: Partial<Settings>) => void
  acceptDisclaimer: () => void
  /** Neuen Fall (oder reine Notiz) vorne einfügen. */
  addCase: (c: Case) => void
  /**
   * Felder eines Falls überschreiben; updated wird gesetzt. Als Funktion
   * übergeben, wird der Patch aus dem AKTUELLEN Fall berechnet (z. B. für
   * Änderungen an der Bildfolge, die auf dem neuesten Stand aufsetzen müssen).
   */
  updateCase: (id: string, patch: CasePatch) => void
  /** Fall löschen. */
  deleteCase: (id: string) => void
  /** true, wenn der Undo-Stack mindestens einen Schritt enthält. */
  canUndo: boolean
  /**
   * Letzte Datenänderung rückgängig machen (Settings bleiben unberührt). Gibt
   * das Label der zurückgenommenen Aktion zurück (für eine Rückmeldung), oder
   * null, wenn der Verlauf leer war.
   */
  undo: () => string | null
  /** true, wenn der Redo-Stack mindestens einen Schritt enthält. */
  canRedo: boolean
  /**
   * Zuletzt rückgängig gemachte Änderung wiederherstellen (Gegenstück zu undo).
   * Gibt das Label der wiederhergestellten Aktion zurück, oder null, wenn nichts
   * wiederherzustellen ist.
   */
  redo: () => string | null

  // ── Weg B: Sync-Ordner (paks.json + media/) ────────────────────────────────
  /** Aktueller Zustand der Ordner-Anbindung. */
  fileStatus: FileStatus
  /** Name des verbundenen/zuletzt bekannten Ordners (für die Anzeige). */
  fileName: string | null
  /** Letzte Fehlermeldung (bei fileStatus 'error'). */
  fileError: string | null
  /** Ordner wählen und verbinden (leer → Stand hineinschreiben, sonst abgleichen). */
  connectFolder: () => Promise<void>
  /** Schreibrecht nach Reload erneut erteilen und Ordner wieder anbinden. */
  reconnectFile: () => Promise<void>
  /** Ordner-Anbindung lösen (der Browser-Speicher bleibt vollständig). */
  disconnectFile: () => Promise<void>
  /** Live-Status des Datei-Schreibens (für den Indikator in der Kopfzeile). */
  fileSaveState: FileSaveState
  /**
   * true, sobald der Start-Wiederverbindungsversuch abgeschlossen ist (in allen
   * Zweigen: keine gemerkte Datei, wieder verbunden, oder needs-reconnect). Erst
   * dann ist fileStatus verlässlich — der Start-Dialog wartet darauf, um nicht
   * aufzublitzen, bevor ein gespeicherter Handle auflöst.
   */
  fileRestoreSettled: boolean
  /** Offener Konflikt beim Verbinden (null = keiner) → Konflikt-Dialog. */
  conflict: FileConflict | null
  /** Entscheidung im Konflikt-Dialog zurückmelden. */
  resolveConflict: (choice: ConflictChoice) => void
  /** Der verbundene Sync-Ordner (null = nicht verbunden) — z. B. für den Eingang. */
  syncDir: FileSystemDirectoryHandle | null
  /**
   * Prüfen, ob paks.json seit dem letzten Lesen/Schreiben von außen geändert
   * wurde; dann den fremden Stand anbieten (Konflikt-Dialog), statt ihn beim
   * nächsten Speichern zu überschreiben. Ruhig, wenn nichts verbunden ist.
   */
  checkExternalChanges: () => Promise<void>
  /**
   * Den aktuellen Stand sofort (ohne Verzögerung) speichern. true, wenn er im
   * verbundenen Sync-Ordner angekommen ist.
   */
  flushToFolder: () => Promise<boolean>
  /**
   * Wann der Browser-Stand zuletzt geändert wurde (ISO; null = unbekannt) —
   * für Auswahl-Dialoge, die zwei Stände gegenüberstellen.
   */
  localChangedAt: () => string | null
  /**
   * Alle PAKS-Daten dieses Browsers löschen (Stand, Bilder, gemerkter Ordner,
   * Merkzettel); der Sync-Ordner selbst bleibt. Danach schreibt der Store
   * nicht mehr — die Seite muss PAKS verlassen (Neuladen oder Abmelden).
   */
  wipeDevice: () => Promise<void>
}

/** Optionen einer Datenänderung. */
export interface MutationOptions {
  /** false = nicht in den Undo-Verlauf (reine Settings-Änderungen). */
  recordUndo?: boolean
  /** Bezeichnung für die Rückgängig-Meldung. */
  label?: string
  /**
   * Ganzer Stand wird angewandt (Sicherung laden, Ordner-Stand übernehmen,
   * Paket installieren/aktualisieren/deinstallieren). Nur dann darf sich der
   * Inhalt von Paket-Fällen ändern.
   */
  replaceAll?: boolean
  /**
   * Rückgängig stellt den vorigen Stand EXAKT wieder her, auch Lernstand und
   * selbst erstellte Pakete — nur für die Übernahme eines fremden Stands
   * (Sicherung laden). Paket-Operationen sind lokale Änderungen: ihr
   * Rückgängig lässt den inzwischen geübten Lernstand stehen.
   */
  fullUndo?: boolean
  /**
   * Begleitwirkung außerhalb des Stands, die Rückgängig/Wiederherstellen
   * mitnehmen (z. B. Dateien in den Eingang zurücklegen). Wird nicht abgewartet.
   */
  undoEffect?: UndoEffect
}

/** Seiteneffekt eines Undo-Schritts (siehe MutationOptions.undoEffect). */
export interface UndoEffect {
  undo: () => void
  redo: () => void
}

/** Patch für updateCase: fester Teil-Fall oder Berechnung aus dem aktuellen Fall. */
export type CasePatch = Partial<Case> | ((current: Case) => Partial<Case>)

/** Ein Undo-Schritt: voriger Zustand + Label der Aktion, die ihn ablöste. */
interface UndoEntry {
  snapshot: Snapshot
  label: string
  /** Rücknahme eines fremden Stands (fullUndo) → auch Lernstand exakt zurück. */
  full?: boolean
  effect?: UndoEffect
}

const StoreContext = createContext<StoreValue | null>(null)

// Persistenz wird hier (und nur hier) zusammengesetzt. B0: nur der IndexedDB-
// Cache als Senke — der PersistenceManager hält bereits den Dual-Write-Pfad
// bereit, an den B1 die lebende Datei (Weg B) anhängt, ohne den Store zu ändern.
const persistence = new PersistenceManager(new IndexedDBAdapter())

const SAVE_DEBOUNCE_MS = 400

// Verzögertes Speichern; beim Verlassen der Seite sofort (StoreProvider).
// Nach „Daten von diesem Gerät löschen“ (wipeDevice) schreibt nichts mehr —
// sonst legte ein verzögertes Speichern beim Verlassen die Datenbank neu an.
let wiped = false
const saver = createDebouncedSaver<Snapshot>(
  (s) => (wiped ? Promise.resolve() : persistence.save(s)),
  SAVE_DEBOUNCE_MS,
)

/**
 * Wie viele Schritte der Undo-/Redo-Ringpuffer hält (nur im Arbeitsspeicher der
 * Sitzung, nie persistiert).
 *
 * Speicher-Aufwand: Jeder Eintrag ist ein Snapshot, aber dank unveränderlicher
 * Updates (Spread) teilen sich die Snapshots alle unveränderten Fall-Objekte per
 * Referenz. Pro Schritt kommen nur das neue Fall-Array (ein Zeiger pro Fall, bei
 * 5 000 Fällen ≈ 40 KB) und die tatsächlich geänderten Fälle hinzu. Seit Format 2
 * enthalten Fälle keine Bild-Bytes mehr (nur 64-Zeichen-Schlüssel; die Dateien
 * liegen in IndexedDB, nicht im RAM) — 50 Schritte kosten damit selbst bei großem
 * Bestand nur wenige MB. Früher (base64 im Fall) hielt ein gelöschter Fall sein
 * ganzes Bild im RAM fest, daher das alte Limit von 5.
 */
const UNDO_LIMIT = 50

export function StoreProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)

  // Tab schließen/wechseln, Neuladen, Wegnavigieren: Ausstehendes sofort
  // speichern statt die Verzögerung abzuwarten.
  useEffect(() => flushOnLeave(() => saver.flush()), [])

  // Fall-Grenze des Tarifs (lib/plan). Als Ref, damit applyMutation stabil
  // bleibt.
  const { plan, requestLock, hubConfigured } = usePlan()
  // Hinter dem Anmeldebildschirm (lib/plan/gate.ts) verbindet PAKS keinen
  // Sync-Ordner und räumt nichts auf; der Stand wird nur geladen (Sicherung
  // speichern, Fallzahl). Nach der Anmeldung läuft alles wie gewohnt an.
  const signedIn = accessState({ hubConfigured, hasAccount: plan.hasAccount, ready: true }) === 'app'
  const caseLimitRef = useRef<number | null>(null)
  const inboxAllowedRef = useRef(false)
  const requestLockRef = useRef(requestLock)
  useEffect(() => {
    caseLimitRef.current = ownCaseLimit(plan.rank)
    inboxAllowedRef.current = canUse(plan.rank, 'inbox')
    requestLockRef.current = requestLock
  }, [plan.rank, requestLock])

  // Synchroner Spiegel des aktuellen Snapshots: erlaubt applyMutation, den
  // „current"-Zustand zu lesen, ohne einen Seiteneffekt im setState-Updater zu
  // brauchen (der unter StrictMode doppelt liefe und den Undo-Stack verdoppelte).
  const snapshotRef = useRef<Snapshot | null>(null)
  // Undo-Ringpuffer: vorherige Zustände + Aktionslabel, jüngster zuletzt (LIFO).
  const undoStack = useRef<UndoEntry[]>([])
  const [canUndo, setCanUndo] = useState(false)
  // Redo-Ringpuffer: per undo zurückgenommene Zustände, jüngster zuletzt. Wird
  // von jeder echten (undobaren) Mutation gekappt — siehe applyMutation.
  const redoStack = useRef<UndoEntry[]>([])
  const [canRedo, setCanRedo] = useState(false)

  // ── Weg B: lebende Datei ──────────────────────────────────────────────────
  const [fileStatus, setFileStatus] = useState<FileStatus>(() =>
    supportsFolderSync() ? 'none' : 'unsupported',
  )
  const [fileName, setFileName] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [fileSaveState, setFileSaveState] = useState<FileSaveState>('idle')
  // Start-Wiederverbindung abgeschlossen? Gate gegen Aufblitzen des Start-Dialogs.
  const [fileRestoreSettled, setFileRestoreSettled] = useState(false)
  // Offener Konflikt-Dialog + Resolver, der die Nutzerauswahl an den wartenden
  // Verbindungs-Ablauf zurückgibt (Brücke async-Logik ↔ React-Modal).
  const [conflict, setConflict] = useState<FileConflict | null>(null)
  const conflictResolver = useRef<((choice: ConflictChoice) => void) | null>(null)
  // Zeitpunkt der letzten lokalen Speicherung (für den savedAt-Vergleich im
  // Konflikt-Dialog). Wird beim Laden gesetzt und bei jeder Änderung aktualisiert.
  const localSavedAtRef = useRef<string | null>(null)
  // Verhindert ein doppeltes Wiederherstellen unter StrictMode (Ref überlebt das
  // simulierte Doppel-Mount, anders als der Effekt selbst).
  const fileRestoreAttempted = useRef(false)
  // Gab es seit dem letzten erfolgreichen Schreiben einen Fehler? Dann beim
  // nächsten Erfolg fehlende Bilder in den Ordner nachkopieren.
  const hadFileErrorRef = useRef(false)
  // Anzahl Schreibfehler (für flushToFolder: kam DIESES Schreiben an?).
  const fileErrorCount = useRef(0)
  // Verbundener Ordner: Adapter (Fremdänderungen) und Bild-Spiegel (neu einlesen).
  const folderAdapterRef = useRef<FolderAdapter | null>(null)
  const folderMirrorRef = useRef<FolderMediaMirror | null>(null)
  const [syncDir, setSyncDir] = useState<FileSystemDirectoryHandle | null>(null)
  const externalCheckRunning = useRef(false)

  useEffect(() => {
    let active = true
    // Format-1-Daten (alte DBs) still verwerfen — best effort, blockiert den
    // Start nicht und kann nicht fehlschlagen.
    void discardLegacyStorage()
    void (async () => {
      try {
        let loaded = await persistence.load()
        if (!loaded) {
          loaded = createStartSnapshot()
          await persistence.save(loaded)
        }
        if (!active) return
        snapshotRef.current = loaded
        localSavedAtRef.current = loaded.savedAt
        setSnapshot(loaded)
        setStatus('ready')
      } catch (e) {
        if (!active) return
        setError(errorMessage(e, localeOf(null)))
        setStatus('error')
      }
    })()
    return () => {
      active = false
    }
  }, [])

  // Debounced Persistenz: schnelle aufeinanderfolgende Änderungen werden zu
  // einem Schreibvorgang zusammengefasst.
  const localChangedAt = useCallback(() => localSavedAtRef.current, [])

  const schedulePersist = useCallback((next: Snapshot) => {
    // Jede Änderung markiert „lokal zuletzt geändert" — Vergleichszeit gegen die
    // Datei-savedAt im Konflikt-Dialog.
    localSavedAtRef.current = new Date().toISOString()
    saver.schedule(next)
  }, [])

  const applyMutation = useCallback(
    (
      fn: (current: Snapshot) => Snapshot,
      opts?: MutationOptions,
    ) => {
      const current = snapshotRef.current
      if (!current) return
      const raw = fn(current)
      if (raw === current) return
      // Zentrale Schutzregeln (gelten für JEDEN Änderungsweg): Inhalt von
      // Paket-Fällen bleibt unverändert — außer beim Übernehmen eines ganzen
      // Stands (Sicherung laden, Datei-Stand übernehmen, Paket installieren);
      // gelöschte Paket-Fälle werden im Paket vermerkt, Lernstände und eigene
      // Notizen gelöschter Fälle fallen weg.
      let guarded = raw
      if (!opts?.replaceAll) {
        const { snapshot: protectedSnap, blocked } = protectPackageCases(current, raw)
        if (blocked > 0) {
          console.warn(`[PAKS] Schreibschutz: Änderung an ${blocked} Paket-Fall/Fällen verworfen.`)
        }
        // Fall-Grenze des Tarifs: Neues über der Grenze wird ganz verworfen,
        // über der Grenze bleibt der Inhalt eigener Fälle wie er ist.
        const limited = enforceCaseLimit(current, protectedSnap, caseLimitRef.current)
        if (limited.blocked) {
          requestLockRef.current({ kind: limited.blocked === 'add' ? 'limitAdd' : 'limitEdit' })
        }
        guarded = trackDeletedPackageCases(current, limited.snapshot)
      }
      const next = pruneOrphans(guarded)
      if (next === current) return

      // Vorherigen Zustand + Aktionslabel in den Ringpuffer legen (außer bei
      // reinen Settings-Änderungen). Referenz genügt — unveränderte Fälle
      // werden geteilt.
      if (opts?.recordUndo !== false) {
        const stack = undoStack.current
        stack.push({
          snapshot: current,
          label: opts?.label ?? translate(localeOf(current), 'undo.change'),
          full: !!opts?.fullUndo,
          effect: opts?.undoEffect,
        })
        if (stack.length > UNDO_LIMIT) stack.shift()
        setCanUndo(true)
        // Eine neue echte Mutation kappt den Redo-Pfad — sonst entstünden
        // widersprüchliche Historien (Redo würde in einen abgezweigten Ast
        // zurückführen). undo/redo selbst umgehen applyMutation und lösen das
        // daher NICHT aus.
        if (redoStack.current.length > 0) {
          redoStack.current = []
          setCanRedo(false)
        }
      }

      snapshotRef.current = next
      setSnapshot(next)
      schedulePersist(next)
    },
    [schedulePersist],
  )

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      // Settings sind nicht Teil des Undo-Verlaufs (Theme/Sortierung/… sollen
      // nicht den Stack füllen oder von Strg+Z erfasst werden).
      applyMutation(
        (current) => ({
          ...current,
          settings: { ...current.settings, ...patch } satisfies Settings,
        }),
        { recordUndo: false },
      )
    },
    [applyMutation],
  )

  const undo = useCallback((): string | null => {
    const stack = undoStack.current
    const entry = stack.pop()
    if (!entry) return null
    // Nur Daten (Fälle, Tag-Gruppen) zurücksetzen; die AKTUELLEN Settings
    // behalten, damit ein zwischenzeitlicher Theme-/Sortierwechsel nicht
    // mit zurückgedreht wird.
    const current = snapshotRef.current
    // Aktuellen Stand für ein späteres Redo sichern (statt verwerfen). Das Label
    // der rückgenommenen Aktion wandert mit, damit der Redo-Toast dazu passt.
    if (current) {
      redoStack.current.push({
        snapshot: current,
        label: entry.label,
        full: entry.full,
        effect: entry.effect,
      })
      if (redoStack.current.length > UNDO_LIMIT) redoStack.current.shift()
      setCanRedo(true)
    }
    // Aktuelle Settings und (außer bei ganzen Ständen) den Lernstand behalten.
    const restored: Snapshot = current
      ? restoreForUndo(entry.snapshot, current, !!entry.full)
      : entry.snapshot
    snapshotRef.current = restored
    setSnapshot(restored)
    schedulePersist(restored)
    setCanUndo(stack.length > 0)
    entry.effect?.undo()
    return entry.label
  }, [schedulePersist])

  // Gegenstück zu undo: holt den zuletzt rückgenommenen Zustand zurück und legt
  // den aktuellen Stand wieder auf den Undo-Stack. Umgeht — wie undo — bewusst
  // applyMutation, damit das Zurückschieben den Redo-Pfad nicht kappt.
  const redo = useCallback((): string | null => {
    const entry = redoStack.current.pop()
    if (!entry) return null
    const current = snapshotRef.current
    if (current) {
      undoStack.current.push({
        snapshot: current,
        label: entry.label,
        full: entry.full,
        effect: entry.effect,
      })
      if (undoStack.current.length > UNDO_LIMIT) undoStack.current.shift()
      setCanUndo(true)
    }
    // Aktuelle Settings und (außer bei ganzen Ständen) den Lernstand behalten.
    const restored: Snapshot = current
      ? restoreForUndo(entry.snapshot, current, !!entry.full)
      : entry.snapshot
    snapshotRef.current = restored
    setSnapshot(restored)
    schedulePersist(restored)
    setCanRedo(redoStack.current.length > 0)
    entry.effect?.redo()
    return entry.label
  }, [schedulePersist])

  // Schreibfehler (z. B. Stick abgezogen): nur Status setzen — der Browser-
  // Spiegel hat den Stand bereits, es gehen keine Daten verloren.
  const handleFileError = useCallback((e: unknown) => {
    hadFileErrorRef.current = true
    fileErrorCount.current++
    setFileStatus('error')
    setFileError(errorMessage(e, localeOf(snapshotRef.current)))
    setFileSaveState('error')
  }, [])

  // Nach einem Schreibfehler: Bilder nachkopieren, die in der Zwischenzeit nur im
  // Browser gelandet sind (paks.json wurde soeben erfolgreich geschrieben).
  const pushMissingMedia = useCallback(async () => {
    const mirror = mediaService.attachedMirror
    const current = snapshotRef.current
    if (!mirror || !current) return
    try {
      await mediaService.pushTo(mirror, allReferencedHashes(current.cases))
    } catch (e) {
      handleFileError(e)
    }
  }, [handleFileError])

  // Manager-Callbacks einmal verdrahten. Sie feuern nur, wenn ein Ordner
  // verbunden ist. onFileWriteSuccess hebt einen vorigen Schreibfehler auf
  // (Auto-Recover, sobald der Stick wieder da ist).
  useEffect(() => {
    persistence.onFileError = handleFileError
    mediaService.onMirrorError = handleFileError
    persistence.onFileWriteStart = () => setFileSaveState('saving')
    persistence.onFileWriteSuccess = () => {
      setFileSaveState('saved')
      setFileStatus((s) => (s === 'error' ? 'connected' : s))
      setFileError(null)
      if (hadFileErrorRef.current) {
        hadFileErrorRef.current = false
        void pushMissingMedia()
      }
    }
    return () => {
      persistence.onFileError = null
      mediaService.onMirrorError = null
      persistence.onFileWriteStart = null
      persistence.onFileWriteSuccess = null
    }
  }, [handleFileError, pushMissingMedia])

  // Konflikt-Dialog als Promise: setzt den Dialog-State und wartet auf die
  // Auswahl des Nutzers (Brücke zwischen async-Verbindungsablauf und Modal).
  const askConflict = useCallback((info: FileConflict): Promise<ConflictChoice> => {
    return new Promise((resolve) => {
      conflictResolver.current = resolve
      setConflict(info)
    })
  }, [])

  const resolveConflict = useCallback((choice: ConflictChoice) => {
    setConflict(null)
    const resolve = conflictResolver.current
    conflictResolver.current = null
    resolve?.(choice)
  }, [])

  /**
   * Nicht mehr verwendete Bilder entfernen (Browser + Ordner). Nur ohne
   * Rückgängig-Verlauf: sonst könnte Rückgängig einen gelöschten Fall ohne Bild
   * zurückholen. In der Praxis also nur direkt nach dem Start.
   */
  const cleanupUnreferencedMedia = useCallback(async () => {
    if (undoStack.current.length > 0 || redoStack.current.length > 0) return
    const current = snapshotRef.current
    if (!current) return
    try {
      const removed = await mediaService.removeUnreferenced(allReferencedHashes(current.cases))
      if (removed.browser + removed.folder > 0) {
        console.info(
          `[PAKS] Nicht mehr verwendete Bilder entfernt: ${removed.browser} im Browser, ${removed.folder} im Ordner.`,
        )
      }
    } catch (e) {
      // Bereinigung ist Komfort — ein Fehler hier darf nichts blockieren.
      console.warn('[PAKS] Bereinigung nicht verwendeter Bilder fehlgeschlagen:', e)
    }
  }, [])

  // Einen berechtigten Ordner anbinden: Stand mit dem aktuellen abgleichen, bei
  // Abweichung den Konflikt-Dialog zeigen, Bilder in beide Richtungen ergänzen,
  // dann verbinden. Gibt true zurück, wenn verbunden wurde (false = abgebrochen).
  // Reihenfolge beim Schreiben: erst Bilder, dann paks.json — der Stand im
  // Ordner verweist so nie auf eine fehlende Datei.
  const reconcileAndAttach = useCallback(
    async (dir: FileSystemDirectoryHandle): Promise<boolean> => {
      const current = snapshotRef.current
      if (!current) return false
      const adapter = new FolderAdapter(dir)
      const folderSnap = await adapter.load()
      let useFolder = false
      if (folderSnap != null && snapshotsDiffer(folderSnap, current)) {
        const choice = await askConflict({
          reason: 'connect',
          fileName: dir.name,
          folder: folderSnap,
          fileSavedAt: folderSnap.savedAt,
          browser: current,
          localSavedAt: localSavedAtRef.current,
        })
        if (choice === 'cancel') return false
        useFolder = choice === 'file'
      }
      setFileSaveState('saving')
      const mirror = await FolderMediaMirror.open(dir)
      if (useFolder && folderSnap) {
        applyMutation(() => folderSnap, {
          replaceAll: true,
          recordUndo: false,
          label: translate(localeOf(current), 'undo.folderAdopted'),
        })
      } else {
        await mediaService.pushTo(mirror, allReferencedHashes(current.cases))
        // Leerer Ordner oder Browser-Stand gewählt → hineinschreiben (mit Prüfung).
        // Gleicher Stand → paks.json bleibt, wie sie ist.
        if (folderSnap == null || snapshotsDiffer(folderSnap, current)) {
          await writeAndVerify(adapter, current)
        }
      }
      persistence.attachFile(adapter)
      mediaService.attachMirror(mirror)
      folderAdapterRef.current = adapter
      folderMirrorRef.current = mirror
      // Eingang anlegen, damit er im Ordner sichtbar ist (nur wenn eingeschaltet).
      if (snapshotRef.current?.settings.inboxEnabled && inboxAllowedRef.current) {
        await openInbox(dir, true).catch((e) =>
          console.warn('[PAKS] Eingang konnte nicht angelegt werden:', e),
        )
      }
      setSyncDir(dir)
      setFileName(dir.name)
      setFileError(null)
      setFileSaveState('saved')
      setFileStatus('connected')
      // Im Hintergrund: Bilder, die nur im Ordner liegen, in den Browser holen —
      // damit der Browser auch nach „Synchronisierung beenden" vollständig ist.
      const after = snapshotRef.current
      if (after) {
        void mediaService
          .pullFrom(mirror, allReferencedHashes(after.cases))
          .catch((e) => console.warn('[PAKS] Bilder aus dem Ordner übernehmen fehlgeschlagen:', e))
      }
      void cleanupUnreferencedMedia()
      return true
    },
    [applyMutation, askConflict, cleanupUnreferencedMedia],
  )

  // Ordner wählen: neuer (leerer) Ordner → aktueller Stand wird hineingeschrieben;
  // Ordner mit paks.json → abgleichen (bei Abweichung fragt PAKS, welcher gilt).
  // Im Auswahl-Dialog lässt sich auch direkt ein neuer Ordner anlegen.
  const connectFolder = useCallback(async () => {
    if (!supportsFolderSync()) return
    if (!snapshotRef.current) return
    const locale = snapshotRef.current.settings.locale
    try {
      const dir = await window.showDirectoryPicker({ id: 'paks-sync', mode: 'readwrite' })
      const permission = await ensureReadwritePermission(dir, true)
      if (permission !== 'granted') {
        setFileError(translate(locale, 'sync.noPermission'))
        notify(translate(locale, 'sync.noPermission'), 'warning')
        return
      }
      // Nie blind in einen fremden Ordner schreiben: entpacktes Paket ablehnen,
      // belegten Ordner ohne paks.json nur nach Rückfrage verwenden.
      const contents = await inspectFolder(dir)
      if (contents.kind === 'package') {
        notify(translate(locale, 'sync.isPackage'), 'warning')
        return
      }
      if (
        contents.kind === 'other' &&
        !window.confirm(
          translate(locale, 'sync.notEmptyConfirm', {
            name: dir.name,
            count: contents.count,
            examples: contents.examples.join(', '),
          }),
        )
      ) {
        return
      }
      const attached = await reconcileAndAttach(dir)
      if (attached) await saveHandle(dir)
    } catch (e) {
      if (isAbortError(e)) return
      setFileSaveState('idle')
      setFileError(errorMessage(e, locale))
      notify(translate(locale, 'sync.connectFailed', { error: errorMessage(e, locale) }), 'error')
    }
  }, [reconcileAndAttach])

  // Nach Reload: Schreibrecht erneut anfordern (braucht die Nutzergeste dieses
  // Klicks) und den zuletzt verbundenen Ordner wieder anbinden.
  const reconnectFile = useCallback(async () => {
    try {
      const dir = await loadHandle()
      if (!dir) {
        setFileStatus('none')
        setFileName(null)
        return
      }
      const permission = await ensureReadwritePermission(dir, true)
      if (permission !== 'granted') {
        setFileName(dir.name)
        setFileStatus('needs-reconnect')
        return
      }
      await reconcileAndAttach(dir)
    } catch (e) {
      setFileError(errorMessage(e, localeOf(snapshotRef.current)))
      setFileStatus('error')
    }
  }, [reconcileAndAttach])

  // Synchronisierung beenden: Ordner abhängen und vergessen. Der Browser-Spiegel
  // trägt die Daten unverändert weiter.
  const disconnectFile = useCallback(async () => {
    persistence.detachFile()
    mediaService.detachMirror()
    folderAdapterRef.current = null
    folderMirrorRef.current = null
    setSyncDir(null)
    await clearHandle()
    setFileName(null)
    setFileError(null)
    setFileSaveState('idle')
    setFileStatus(supportsFolderSync() ? 'none' : 'unsupported')
  }, [])

  // Nach dem Laden (status 'ready'): zuvor verbundenen Ordner wiederherstellen.
  // Ohne Nutzergeste lässt sich das Schreibrecht nicht erzwingen — ist es nicht
  // (mehr) erteilt, wird das Reconnect-Band gezeigt (needs-reconnect). Die App
  // läuft derweil voll aus dem Browser. Nur einmal versucht (fileRestoreAttempted).
  useEffect(() => {
    if (status !== 'ready' || !signedIn || fileRestoreAttempted.current) return
    fileRestoreAttempted.current = true
    if (!supportsFolderSync()) {
      setFileRestoreSettled(true)
      void cleanupUnreferencedMedia()
      return
    }
    // Einmal-Garantie liegt allein bei fileRestoreAttempted (Ref überlebt das
    // simulierte StrictMode-Remount). KEIN active-Cleanup-Flag: unter StrictMode
    // würde dessen Cleanup `active=false` setzen, der zweite Lauf via Ref früh
    // zurückkehren — und das `finally` des einzigen echten Laufs übersprang dann
    // setFileRestoreSettled(true), sodass der Start-Dialog nie freigeschaltet
    // wurde. StoreProvider ist ein dauerhafter Root und unmountet nicht mitten in
    // der Sitzung, daher ist der Guard unnötig.
    void (async () => {
      let attached = false
      try {
        const dir = await loadHandle()
        if (!dir) return
        const permission = await ensureReadwritePermission(dir, false)
        if (permission === 'granted') {
          // reconcileAndAttach räumt nach dem Verbinden selbst auf.
          attached = await reconcileAndAttach(dir)
        } else {
          setFileName(dir.name)
          setFileStatus('needs-reconnect')
        }
      } catch (e) {
        setFileError(errorMessage(e, localeOf(snapshotRef.current)))
        setFileStatus('error')
      } finally {
        // In jedem Zweig ist der Startversuch jetzt abgeschlossen → Start-Dialog
        // darf entscheiden. Ohne verbundenen Ordner nur den Browser bereinigen.
        setFileRestoreSettled(true)
        if (!attached) void cleanupUnreferencedMedia()
      }
    })()
  }, [status, signedIn, reconcileAndAttach, cleanupUnreferencedMedia])

  // Willkommens-Notiz erst nach der ersten Anmeldung (Entscheidung 2026-12-19),
  // und erst wenn feststeht, welcher Stand gilt (Sync-Ordner verbunden oder
  // keiner gemerkt) — sonst erzeugte die Notiz einen Konflikt mit dem Ordner.
  // Kein Rückgängig-Schritt.
  useEffect(() => {
    if (status !== 'ready' || !signedIn || !fileRestoreSettled) return
    const current = snapshotRef.current
    if (!current) return
    const folderPending = fileStatus === 'needs-reconnect' || fileStatus === 'error'
    const step = welcomeStep(current, folderPending)
    if (step === 'add') {
      applyMutation((s) => withWelcomeNote(s, s.settings.locale), { recordUndo: false })
    } else if (step === 'mark') {
      applyMutation((s) => ({ ...s, settings: { ...s.settings, welcomeAdded: true } }), {
        recordUndo: false,
      })
    }
  }, [status, signedIn, fileRestoreSettled, fileStatus, snapshot, applyMutation])

  // Daten von diesem Gerät löschen (Anmeldebildschirm, Abmelden): erst jedes
  // weitere Schreiben stoppen und den Ordner lösen (der Ordner selbst bleibt
  // unberührt), dann Browser-Speicher leeren. Danach verlässt die Seite PAKS
  // (Neuladen bzw. Abmelden im Hub).
  const wipeDevice = useCallback(async () => {
    wiped = true
    saver.cancel()
    persistence.detachFile()
    mediaService.detachMirror()
    folderAdapterRef.current = null
    folderMirrorRef.current = null
    await wipeDeviceStorage()
  }, [])

  // Stand sofort speichern (statt nach der Verzögerung) — z. B. bevor Dateien
  // aus dem Eingang gelöscht werden: Sie dürfen erst weg, wenn paks.json im
  // Ordner auf ihre Kopien in media/ verweist.
  const flushToFolder = useCallback(async (): Promise<boolean> => {
    saver.cancel()
    const current = snapshotRef.current
    if (!current) return false
    const errorsBefore = fileErrorCount.current
    await persistence.save(current)
    return persistence.fileAttached && fileErrorCount.current === errorsBefore
  }, [])

  // Änderungen von außen (Backlog #39): paks.json hat sich seit dem letzten
  // Lesen/Schreiben geändert → den fremden Stand anbieten. Solange der Dialog
  // offen ist, schreibt PAKS nicht in den Ordner (sonst wäre der fremde Stand
  // überschrieben, bevor der Nutzer entschieden hat).
  const checkExternalChanges = useCallback(async () => {
    const adapter = folderAdapterRef.current
    if (!adapter || !snapshotRef.current) return
    if (externalCheckRunning.current || conflictResolver.current) return
    externalCheckRunning.current = true
    try {
      const external = await adapter.readIfChangedExternally()
      const current = snapshotRef.current
      if (!external || !current || folderAdapterRef.current !== adapter) return
      persistence.detachFile()
      let choice: ConflictChoice
      try {
        choice = await askConflict({
          reason: 'external',
          fileName: adapter.dir.name,
          folder: external,
          fileSavedAt: external.savedAt,
          browser: current,
          localSavedAt: localSavedAtRef.current,
        })
      } finally {
        // Inzwischen getrennt (Synchronisierung beendet) → nicht wieder anhängen.
        if (folderAdapterRef.current === adapter) persistence.attachFile(adapter)
      }
      if (folderAdapterRef.current !== adapter) return
      if (choice === 'file') {
        // Neue Bilder des anderen Geräts kennen, bevor der Stand auf sie verweist.
        await folderMirrorRef.current?.rescan()
        // Der Verlauf gehört zum abgelösten Stand: Rückgängig würde sonst den
        // fremden Stand stillschweigend wieder überschreiben.
        undoStack.current = []
        redoStack.current = []
        setCanUndo(false)
        setCanRedo(false)
        applyMutation(() => external, {
          replaceAll: true,
          recordUndo: false,
          label: translate(localeOf(current), 'undo.folderAdopted'),
        })
        const mirror = folderMirrorRef.current
        if (mirror) {
          void mediaService
            .pullFrom(mirror, allReferencedHashes(external.cases))
            .catch((e) => console.warn('[PAKS] Bilder aus dem Ordner übernehmen fehlgeschlagen:', e))
        }
      }
      // Sofort schreiben: Danach kennt der Adapter den gültigen Stand, und eine
      // gleich folgende Prüfung meldet nichts erneut. „Browser-Stand behalten"
      // überschreibt damit den Ordner.
      await flushToFolder()
    } catch (e) {
      console.warn('[PAKS] Prüfung auf Änderungen im Ordner fehlgeschlagen:', e)
    } finally {
      externalCheckRunning.current = false
    }
  }, [applyMutation, askConflict, flushToFolder])

  const acceptDisclaimer = useCallback(() => {
    updateSettings({ disclaimerAccepted: true })
  }, [updateSettings])

  const addCase = useCallback(
    (c: Case) => {
      applyMutation((current) => ({ ...current, cases: [c, ...current.cases] }), {
        label: translate(
          localeOf(snapshotRef.current),
          isVideoCase(c)
            ? 'undo.videoAdded'
            : isTextCase(c)
              ? 'undo.textCaseAdded'
              : 'undo.caseAdded',
        ),
      })
    },
    [applyMutation],
  )

  const updateCase = useCallback(
    (id: string, patch: CasePatch) => {
      applyMutation(
        (current) => ({
          ...current,
          cases: current.cases.map((c) =>
            c.id === id
              ? {
                  ...c,
                  ...(typeof patch === 'function' ? patch(c) : patch),
                  updated: Date.now(),
                }
              : c,
          ),
        }),
        { label: translate(localeOf(snapshotRef.current), 'undo.caseEdited') },
      )
    },
    [applyMutation],
  )

  const deleteCase = useCallback(
    (id: string) => {
      applyMutation(
        (current) => ({
          ...current,
          cases: current.cases.filter((c) => c.id !== id),
        }),
        { label: translate(localeOf(snapshotRef.current), 'undo.caseDeleted') },
      )
    },
    [applyMutation],
  )

  // Farbschema aufs Dokument anwenden. Wichtig: solange der Snapshot noch lädt
  // (theme === undefined), das Attribut NICHT anfassen — sonst überschreibt der
  // Mount-Lauf den vom Inline-Skript (index.html) korrekt gesetzten Wert mit dem
  // Default und erzeugt genau den Flash, den das Inline-Skript verhindern soll.
  // localStorage-Spiegel hält das Inline-Skript beim nächsten Reload aktuell.
  useEffect(() => {
    const theme = snapshot?.settings.theme
    if (!theme) return
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('paks-theme', theme)
    } catch {
      // localStorage kann in Privacy-Modi werfen — Snapshot bleibt maßgeblich.
    }
  }, [snapshot?.settings.theme])

  const purgeMedia = useCallback(async (hash: string): Promise<boolean> => {
    const current = snapshotRef.current
    if (!current || allReferencedHashes(current.cases).has(hash)) return false
    const refers = (e: UndoEntry) => allReferencedHashes(e.snapshot.cases).has(hash)
    const undoBefore = undoStack.current.length
    const redoBefore = redoStack.current.length
    undoStack.current = dropThroughLast(undoStack.current, refers)
    redoStack.current = dropThroughLast(redoStack.current, refers)
    if (undoStack.current.length !== undoBefore) setCanUndo(undoStack.current.length > 0)
    if (redoStack.current.length !== redoBefore) setCanRedo(redoStack.current.length > 0)
    // Erst den Stand ohne Verweis schreiben (Browser + Ordner), dann die Datei
    // löschen — ein gespeicherter Stand verweist nie auf eine fehlende Datei.
    saver.cancel()
    await persistence.save(current)
    await mediaService.remove(hash)
    return true
  }, [])

  return (
    <StoreContext
      value={{
        purgeMedia,
        status,
        error,
        snapshot,
        applyMutation,
        updateSettings,
        acceptDisclaimer,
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
        connectFolder,
        reconnectFile,
        disconnectFile,
        fileSaveState,
        fileRestoreSettled,
        conflict,
        resolveConflict,
        syncDir,
        checkExternalChanges,
        flushToFolder,
        localChangedAt,
        wipeDevice,
      }}
    >
      {children}
    </StoreContext>
  )
}

export function useStore(): StoreValue {
  const value = use(StoreContext)
  if (!value) throw new Error('useStore muss innerhalb von <StoreProvider> verwendet werden.')
  return value
}
