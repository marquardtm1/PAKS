import { isPresentationName } from '@/lib/pptx/limits'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useStore, type UndoEffect } from '@/store/StoreProvider'
import { useT } from '@/i18n/useT'
import { useCan } from '@/store/planContext'
import type { ToastKind } from '@/lib/toasts'
import { createCase } from '@/lib/case'
import { allReferencedHashes, isTextCase, isVideoCase } from '@/lib/caseMedia'
import { uid } from '@/lib/id'
import { mediaService } from '@/lib/persistence/mediaService'
import {
  clearInboxLock,
  hashInboxFile,
  inboxKey,
  lockedByOther,
  openInbox,
  readInboxLock,
  removeEntries,
  removeImported,
  restoreToInbox,
  scanInboxStable,
  writeInboxLock,
  type InboxEntry,
  type RemovedInboxFile,
} from '@/lib/persistence/inbox'
import type { NewCaseInput } from '@/components/CaseFormModal'

/** Ein Dialog, den der Eingang öffnet: Formular für eine Datei oder Import mehrerer Bilder. */
export type InboxJob =
  | { id: string; kind: 'form'; entry: InboxEntry; register: 'case' | 'video' }
  | { id: string; kind: 'import'; entries: InboxEntry[] }
  | { id: string; kind: 'presentation'; entry: InboxEntry }

/** Wartezeit zwischen den zwei Durchläufen der Stabilitätsprüfung. */
const STABLE_WAIT_MS = 1500
/** Erneute Prüfung, wenn noch Dateien kopiert werden. */
const RECHECK_MS = 3000
/** Fenster-Rückkehr: Fokus und Sichtbarkeit feuern oft beide → einmal prüfen. */
const RETURN_DEBOUNCE_MS = 400

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Gerätekennung für die Markierung „in Arbeit" (bleibt im Browser). */
function deviceId(): string {
  try {
    const existing = localStorage.getItem('paks-device-id')
    if (existing) return existing
    const created = uid()
    localStorage.setItem('paks-device-id', created)
    return created
  } catch {
    return 'unbekannt'
  }
}

const isImageEntry = (e: InboxEntry) => e.file.type.startsWith('image/')
const isPresentationEntry = (e: InboxEntry) => isPresentationName(e.name)

/**
 * Dialog-Folge: Bilder zuerst (eins → Formular, mehrere → Import), dann je
 * Video ein Formular, dann je Präsentation der PowerPoint-Import (#44).
 */
function buildJobs(entries: InboxEntry[]): InboxJob[] {
  const images = entries.filter(isImageEntry)
  const videos = entries.filter((e) => !isImageEntry(e) && !isPresentationEntry(e))
  const jobs: InboxJob[] = []
  if (images.length === 1) jobs.push({ id: uid(), kind: 'form', entry: images[0], register: 'case' })
  else if (images.length > 1) jobs.push({ id: uid(), kind: 'import', entries: images })
  for (const v of videos) jobs.push({ id: uid(), kind: 'form', entry: v, register: 'video' })
  for (const p of entries.filter(isPresentationEntry)) jobs.push({ id: uid(), kind: 'presentation', entry: p })
  return jobs
}

const jobEntries = (job: InboxJob) => (job.kind === 'import' ? job.entries : [job.entry])

type OpenMode = 'auto' | 'manual' | 'none'
/** Vorrang beim Nachholen einer Prüfung: manuell vor automatisch vor nur zählen. */
const OPEN_RANK: Record<OpenMode, number> = { none: 0, auto: 1, manual: 2 }

/**
 * Eingangsordner (Unterordner „Eingang" im Sync-Ordner) und die Prüfung auf
 * Änderungen von außen beim Zurückkehren ins Fenster.
 *
 * Geprüft wird beim Start bzw. Verbinden (sobald der Ordner verbunden ist) und
 * bei jeder Rückkehr ins Fenster — dann ZUERST auf einen fremden Stand in
 * paks.json, erst danach der Eingang (so kennt der Abgleich gegen den Bestand
 * schon, was ein anderes Gerät importiert hat).
 *
 * Neue Dateien öffnen automatisch dieselben Dialoge wie das Ablegen im Fenster —
 * nur, wenn gerade nichts anderes offen ist und kein anderes Gerät den Eingang
 * frisch bearbeitet. Abgebrochene Dateien bleiben liegen und öffnen sich in
 * dieser Sitzung erst wieder mit einer neuen Datei oder über die Seitenleiste.
 */
export function useInbox({
  isBlocked,
  notify,
}: {
  isBlocked: () => boolean
  notify: (text: string, kind?: ToastKind) => void
}) {
  const { snapshot, syncDir, fileStatus, checkExternalChanges, flushToFolder, applyMutation } =
    useStore()
  const t = useT()
  // Eingang mit Konto (lib/plan); ohne Berechtigung wie ausgeschaltet.
  const allowed = useCan('inbox')
  const enabled = (snapshot?.settings.inboxEnabled ?? false) && allowed
  const dir = fileStatus === 'connected' && enabled ? syncDir : null

  const [waiting, setWaiting] = useState<InboxEntry[]>([])
  const [known, setKnown] = useState<InboxEntry[]>([])
  const [jobs, setJobs] = useState<InboxJob[]>([])

  // Aktuelle Werte für Abläufe, die über Renders hinweg laufen.
  const latest = useRef({ snapshot, dir, isBlocked, notify, t, jobs })
  latest.current = { snapshot, dir, isBlocked, notify, t, jobs }

  const postponed = useRef(new Set<string>())
  const hashes = useRef(new Map<string, string | null>())
  const notifiedKnown = useRef(new Set<string>())
  const notifiedUnavailable = useRef(new Set<string>())
  const submitted = useRef(false)
  const running = useRef(false)
  const rerun = useRef<OpenMode | null>(null)
  const recheckTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const device = useRef<string | null>(null)
  const getDevice = () => (device.current ??= deviceId())

  // Jobs sofort auch im Ref setzen: Eine gleich folgende Prüfung darf nicht
  // annehmen, es sei noch kein Dialog offen (der Render kommt erst danach).
  const setJobQueue = (next: InboxJob[]) => {
    latest.current = { ...latest.current, jobs: next }
    setJobs(next)
  }

  const hashOf = async (entry: InboxEntry) => {
    const key = inboxKey(entry)
    if (!hashes.current.has(key)) hashes.current.set(key, await hashInboxFile(entry.file))
    return hashes.current.get(key) ?? null
  }

  /** Bereits im Bestand liegende Dateien aus dem Eingang entfernen (nach Rückfrage). */
  const removeKnown = async (
    inbox: FileSystemDirectoryHandle,
    entries: InboxEntry[],
  ): Promise<boolean> => {
    const { t, snapshot } = latest.current
    if (!snapshot) return false
    const ok = window.confirm(
      entries.length === 1
        ? t('inbox.knownConfirmOne')
        : t('inbox.knownConfirmOther', { count: entries.length }),
    )
    if (!ok) return false
    const mirror = mediaService.attachedMirror
    const referenced = new Set(
      [...allReferencedHashes(snapshot.cases)].filter((h) => mirror?.has(h)),
    )
    const removed = await removeImported(inbox, entries, referenced)
    return removed.length > 0
  }

  const scan = useCallback(async (open: OpenMode): Promise<void> => {
    const { dir: current } = latest.current
    if (!current) {
      setWaiting([])
      setKnown([])
      return
    }
    // Läuft schon eine Prüfung oder ist ein Eingangs-Dialog offen → danach.
    if (running.current || latest.current.jobs.length > 0) {
      if (rerun.current === null || OPEN_RANK[open] > OPEN_RANK[rerun.current]) {
        rerun.current = open
      }
      return
    }
    running.current = true
    try {
      // Anlegen, falls er fehlt (z. B. Einstellung erst nach dem Verbinden eingeschaltet).
      const inbox = await openInbox(current, true)
      if (!inbox) return
      const result = await scanInboxStable(inbox, () => sleep(STABLE_WAIT_MS))
      if (latest.current.dir !== current) return
      if (result.unstable > 0) {
        if (recheckTimer.current) clearTimeout(recheckTimer.current)
        recheckTimer.current = setTimeout(() => void scan('auto'), RECHECK_MS)
      }

      const referenced = allReferencedHashes(latest.current.snapshot?.cases ?? [])
      const fresh: InboxEntry[] = []
      const inStock: InboxEntry[] = []
      for (const entry of result.entries) {
        // Präsentationen liegen nie selbst im Bestand (nur ihre Bilder).
        const hash = isPresentationEntry(entry) ? null : await hashOf(entry)
        ;(hash && referenced.has(hash) ? inStock : fresh).push(entry)
      }
      setWaiting(fresh)
      setKnown(inStock)

      const { t, notify, isBlocked } = latest.current
      const unreadable = result.unavailable.filter((n) => !notifiedUnavailable.current.has(n))
      if (open !== 'none' && unreadable.length > 0) {
        unreadable.forEach((n) => notifiedUnavailable.current.add(n))
        notify(t('inbox.unavailable', { names: unreadable.join(', ') }), 'warning')
      }

      if (open === 'manual') {
        if (inStock.length > 0 && (await removeKnown(inbox, inStock))) {
          rerun.current = 'none' // Zähler nach dem Entfernen auffrischen
        }
        if (fresh.length > 0) {
          await writeInboxLock(inbox, getDevice(), Date.now()).catch(() => {})
          setJobQueue(buildJobs(fresh))
        } else if (inStock.length === 0) {
          notify(t('inbox.empty'))
        }
        return
      }
      if (open !== 'auto') return

      const newKnown = inStock.filter((e) => !notifiedKnown.current.has(inboxKey(e)))
      if (newKnown.length > 0) {
        newKnown.forEach((e) => notifiedKnown.current.add(inboxKey(e)))
        notify(
          newKnown.length === 1
            ? t('inbox.knownNoticeOne')
            : t('inbox.knownNoticeOther', { count: newKnown.length }),
        )
      }
      const hasNew = fresh.some((e) => !postponed.current.has(inboxKey(e)))
      if (!hasNew || isBlocked()) return
      if (lockedByOther(await readInboxLock(inbox), getDevice(), Date.now())) return
      await writeInboxLock(inbox, getDevice(), Date.now()).catch(() => {})
      setJobQueue(buildJobs(fresh))
    } catch (e) {
      console.warn('[PAKS] Eingang konnte nicht geprüft werden:', e)
    } finally {
      running.current = false
      const again = rerun.current
      if (again !== null && latest.current.jobs.length === 0) {
        rerun.current = null
        void scan(again)
      }
    }
    // Bewusst ohne Abhängigkeiten: alle wechselnden Werte kommen aus Refs.
  }, [])

  // Start/Verbinden/Einschalten: sobald ein Ordner mit Eingang bereitsteht.
  useEffect(() => {
    if (!dir) {
      setWaiting([])
      setKnown([])
      return
    }
    void scan('auto')
  }, [dir, scan])

  // Rückkehr ins Fenster: erst Änderungen von außen (auch ohne Eingang), dann den Eingang.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        void (async () => {
          await checkExternalChanges()
          if (latest.current.dir) await scan('auto')
        })()
      }, RETURN_DEBOUNCE_MS)
    }
    window.addEventListener('focus', onReturn)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      if (timer) clearTimeout(timer)
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [checkExternalChanges, scan])

  useEffect(
    () => () => {
      if (recheckTimer.current) clearTimeout(recheckTimer.current)
    },
    [],
  )

  /**
   * Fälle aus dem aktiven Eingangs-Dialog anlegen; danach die Dateien aus dem
   * Eingang löschen. Stapel (#41): PAKS legt nur Ausschnitte ab, die Originale
   * haben also keine Kopie im Bestand — sie werden nur auf ausdrücklichen Wunsch
   * (`stack.deleteOriginals`) gelöscht und lassen sich nicht zurücklegen.
   */
  const submit = (
    inputs: NewCaseInput[],
    stack?: { usedFiles: readonly File[]; deleteOriginals: boolean },
    /** Originale zugeschnittener Bilder: gelten als übernommen (Eingang-Datei wird gelöscht). */
    consumed: readonly string[] = [],
  ) => {
    const job = latest.current.jobs[0]
    const current = latest.current.dir
    if (!job || !current || inputs.length === 0) return
    submitted.current = true
    const now = Date.now()
    const created = inputs.map((d, i) => createCase(d, now + i))
    const { t } = latest.current
    const label =
      created.length > 1
        ? t('app.undoImportOther', { count: created.length })
        : isVideoCase(created[0])
          ? t('undo.videoAdded')
          : isTextCase(created[0])
            ? t('undo.textCaseAdded')
            : t('undo.caseAdded')

    // Was gelöscht wurde, merkt sich der Undo-Schritt: Rückgängig legt diese
    // Dateien (aus dem Bild-Speicher) zurück in den Eingang, Wiederherstellen
    // entfernt sie wieder. `done` wartet das Löschen ab.
    const record: { removed: RemovedInboxFile[]; restored: InboxEntry[]; done: Promise<void> } = {
      removed: [],
      restored: [],
      done: Promise.resolve(),
    }
    const effect: UndoEffect = {
      undo: () => void restore(current, record),
      redo: () => void removeAgain(current, record),
    }
    applyMutation((s) => ({ ...s, cases: [...created, ...s.cases] }), {
      label,
      undoEffect: effect,
    })
    record.done = (async () => {
      const entries = jobEntries(job)
      try {
        // Erst wenn paks.json im Ordner auf die Kopien in media/ verweist.
        if (!(await flushToFolder())) {
          latest.current.notify(latest.current.t('inbox.keptNotSaved'), 'warning')
          return
        }
        const inbox = await openInbox(current, false)
        if (!inbox) return
        if (stack) {
          if (stack.deleteOriginals) {
            const used = new Set(stack.usedFiles)
            await removeEntries(
              inbox,
              entries.filter((e) => used.has(e.file)),
            )
          }
          return
        }
        const mirror = mediaService.attachedMirror
        const referenced = new Set([
          ...[...allReferencedHashes(created)].filter((h) => mirror?.has(h)),
          ...consumed,
        ])
        record.removed = await removeImported(inbox, entries, referenced)
      } catch (e) {
        console.warn('[PAKS] Eingang: importierte Dateien nicht entfernt:', e)
      } finally {
        // Nicht verwendete (z. B. im Import-Dialog entfernte) bleiben zurückgestellt.
        entries.forEach((e) => postponed.current.add(inboxKey(e)))
        void scan('none')
      }
    })()
  }

  const restore = async (
    current: FileSystemDirectoryHandle,
    record: { removed: RemovedInboxFile[]; restored: InboxEntry[]; done: Promise<void> },
  ) => {
    await record.done
    if (record.removed.length === 0) return
    try {
      const inbox = await openInbox(current, true)
      if (!inbox) return
      const files: { name: string; hash: string; data: Blob }[] = []
      for (const r of record.removed) {
        const data = await mediaService.get(r.hash)
        if (data) files.push({ name: r.name, hash: r.hash, data })
      }
      record.restored = await restoreToInbox(inbox, files)
      record.restored.forEach((e) => postponed.current.add(inboxKey(e)))
      if (files.length < record.removed.length) {
        latest.current.notify(latest.current.t('inbox.restoreIncomplete'), 'warning')
      }
    } catch (e) {
      console.warn('[PAKS] Eingang: Dateien nicht zurückgelegt:', e)
      latest.current.notify(latest.current.t('inbox.restoreIncomplete'), 'warning')
    } finally {
      void scan('none')
    }
  }

  const removeAgain = async (
    current: FileSystemDirectoryHandle,
    record: { restored: InboxEntry[] },
  ) => {
    if (record.restored.length === 0) return
    try {
      const inbox = await openInbox(current, false)
      if (inbox) await removeEntries(inbox, record.restored)
      record.restored = []
    } catch (e) {
      console.warn('[PAKS] Eingang: Dateien nicht erneut entfernt:', e)
    } finally {
      void scan('none')
    }
  }

  /** Aktiven Dialog schließen (nach dem Anlegen oder Abbrechen) → nächster Dialog. */
  const close = () => {
    const [job, ...rest] = latest.current.jobs
    if (!job) return
    if (!submitted.current) jobEntries(job).forEach((e) => postponed.current.add(inboxKey(e)))
    submitted.current = false
    setJobQueue(rest)
    if (rest.length === 0) {
      const current = latest.current.dir
      if (current) {
        void openInbox(current, false)
          .then((inbox) => inbox && clearInboxLock(inbox, getDevice()))
          .catch(() => {})
      }
      const again = rerun.current
      rerun.current = null
      void scan(again ?? 'none')
    }
  }

  return {
    /** Eingang aktiv (Ordner verbunden, Einstellung an). */
    active: dir !== null,
    /** Dateien im Eingang (neue + bereits im Bestand). */
    count: waiting.length + known.length,
    /** Aktiver Dialog (oder null). */
    job: jobs[0] ?? null,
    submit,
    close,
    /** Seitenleiste: Eingang jetzt bearbeiten (auch zurückgestellte Dateien). */
    open: () => void scan('manual'),
  }
}
