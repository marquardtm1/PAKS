import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  FIRST_SEEN_KEY,
  STORAGE_KEY,
  effectivePlan,
  parseFirstSeen,
  parseStored,
  serializeStored,
  toStored,
  unsettledUntil,
  type StoredEntitlement,
} from '@/lib/plan/entitlement'
import {
  accountUrl,
  checkEntitlement,
  currentReturnUrl,
  hubBaseUrl,
  loginUrl,
  purchaseUrl,
  submitLogout,
} from '@/lib/plan/hubClient'
import { PlanContext, type LockReason, type PlanContextValue } from './planContext'

// =============================================================================
// Tarif der App: fragt den Hub, merkt sich das Ergebnis, wertet die Karenz aus
// =============================================================================
// Abfragen: beim Start und bei der Rückkehr ins Fenster (höchstens alle
// 15 Minuten), sonst über refresh(). Anmelden/Abmelden sind Seitenwechsel zum
// Hub mit Rücksprung; danach startet PAKS neu und fragt erneut.
//
// Der Stand liegt in localStorage, NICHT im PAKS-Stand: er gehört zu diesem
// Browser und geht weder mit einer Sicherung noch mit dem Sync-Ordner mit.

const FOCUS_INTERVAL_MS = 15 * 60_000
/** setTimeout verträgt höchstens ~24,8 Tage; die Karenz ist kürzer. */
const MAX_TIMER_MS = 2 ** 31 - 1

function readStored(): StoredEntitlement | null {
  try {
    return parseStored(localStorage.getItem(STORAGE_KEY))
  } catch {
    return null
  }
}

function writeStored(stored: StoredEntitlement): void {
  try {
    localStorage.setItem(STORAGE_KEY, serializeStored(stored))
  } catch {
    // Privater Modus o. Ä.: der Stand gilt dann nur für diese Sitzung.
  }
}

/**
 * Erster Start in diesem Browser (für die Frist, bevor der Hub je geantwortet
 * hat). Beim ersten Aufruf angelegt. null, wenn sich nichts ablegen lässt —
 * dann gibt es keine Frist (sonst begänne sie in jeder Sitzung neu).
 */
function readOrInitFirstSeen(): number | null {
  try {
    const known = parseFirstSeen(localStorage.getItem(FIRST_SEEN_KEY))
    if (known !== null) return known
    const now = Date.now()
    localStorage.setItem(FIRST_SEEN_KEY, String(now))
    return parseFirstSeen(localStorage.getItem(FIRST_SEEN_KEY))
  } catch {
    return null
  }
}

export function PlanProvider({ children }: { children: ReactNode }) {
  const base = useMemo(() => hubBaseUrl(), [])
  const [stored, setStored] = useState<StoredEntitlement | null>(readStored)
  const [checking, setChecking] = useState(false)
  const [lastCheckFailed, setLastCheckFailed] = useState(false)
  const [firstSeen] = useState(readOrInitFirstSeen)
  const [lock, setLock] = useState<LockReason | null>(null)
  // Uhr für die Auswertung der Karenz; ein Zeitgeber stößt sie beim Ablauf an.
  const [now, setNow] = useState(() => Date.now())
  const lastAttempt = useRef(0)
  const inFlight = useRef<Promise<void> | null>(null)

  const refresh = useCallback(async () => {
    if (!base) return
    if (inFlight.current) return inFlight.current
    lastAttempt.current = Date.now()
    setChecking(true)
    const run = (async () => {
      const result = await checkEntitlement(base)
      const t = Date.now()
      if (result.kind === 'ok') {
        const next = toStored(result.hub, t)
        writeStored(next)
        setStored(next)
        setLastCheckFailed(false)
      } else {
        setLastCheckFailed(true)
      }
      setNow(t)
      setChecking(false)
      inFlight.current = null
    })()
    inFlight.current = run
    return run
  }, [base])

  // Start.
  useEffect(() => {
    void refresh()
  }, [refresh])

  // Rückkehr ins Fenster.
  useEffect(() => {
    if (!base) return
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return
      setNow(Date.now())
      if (Date.now() - lastAttempt.current >= FOCUS_INTERVAL_MS) void refresh()
    }
    window.addEventListener('focus', onReturn)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [base, refresh])

  // Anderer Tab hat neu geprüft (gleicher Browser).
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setStored(parseStored(e.newValue))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const plan = useMemo(() => effectivePlan(base ? stored : null, now), [base, stored, now])

  // Hat der Hub noch nie geantwortet, gilt bis 14 Tage nach dem ersten Start
  // keine Fall-Grenze (lib/plan/entitlement.ts, unsettledUntil).
  const graceUntil = base ? unsettledUntil(stored, firstSeen, now) : null

  // Beim Ablauf dieser Frist neu auswerten.
  useEffect(() => {
    if (graceUntil === null) return
    const delay = Math.min(Math.max(graceUntil - Date.now(), 0) + 1_000, MAX_TIMER_MS)
    const timer = setTimeout(() => setNow(Date.now()), delay)
    return () => clearTimeout(timer)
  }, [graceUntil])

  // Beim Ablauf der Karenz neu auswerten (App bleibt lange offen).
  useEffect(() => {
    if (plan.expiresAt === null) return
    const delay = Math.min(Math.max(plan.expiresAt - Date.now(), 0) + 1_000, MAX_TIMER_MS)
    const timer = setTimeout(() => setNow(Date.now()), delay)
    return () => clearTimeout(timer)
  }, [plan.expiresAt])

  const value = useMemo<PlanContextValue>(
    () => ({
      plan,
      hubConfigured: base !== null,
      settled: graceUntil === null,
      unsettledUntil: graceUntil,
      checking,
      lastCheckFailed,
      refresh,
      login: () => {
        if (base) window.location.assign(loginUrl(base, currentReturnUrl(window.location)))
      },
      logout: () => {
        if (base) submitLogout(base, currentReturnUrl(window.location))
      },
      purchaseUrl: base ? purchaseUrl(base) : null,
      accountUrl: base ? accountUrl(base) : null,
      lock,
      requestLock: setLock,
      closeLock: () => setLock(null),
    }),
    [plan, base, graceUntil, checking, lastCheckFailed, refresh, lock],
  )

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>
}
