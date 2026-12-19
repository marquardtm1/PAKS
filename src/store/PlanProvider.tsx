import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  LEGACY_FIRST_SEEN_KEY,
  STORAGE_KEY,
  consentNeeded as hubConsentNeeded,
  effectivePlan,
  parseStored,
  serializeStored,
  toStored,
  type StoredEntitlement,
} from '@/lib/plan/entitlement'
import {
  accountUrl,
  checkEntitlement,
  consentUrl,
  currentReturnUrl,
  hubBaseUrl,
  loginUrl,
  registerUrl,
  purchaseUrl,
  submitLogout,
} from '@/lib/plan/hubClient'
import { PlanContext, type LockReason, type PlanContextValue } from './planContext'

// =============================================================================
// Tarif der App: fragt den Hub, merkt sich das Ergebnis, wertet die Karenz aus
// =============================================================================
// Abfragen: beim Start und bei der Rückkehr ins Fenster (höchstens alle
// 15 Minuten), sonst über refresh(). Anmelden/Abmelden sind Seitenwechsel zum
// Hub mit Rücksprung; danach startet PAKS neu und fragt erneut. Abmelden
// löscht vorher den gespeicherten Stand (zurück zum Anmeldebildschirm).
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
 * Abmelden in PAKS: gespeicherten Stand löschen — damit fällt das Merkmal
 * „hat ein Konto“ weg, und PAKS zeigt wieder den Anmeldebildschirm.
 */
function clearStored(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Privater Modus o. Ä.: es gibt dann ohnehin nur den Stand dieser Sitzung.
  }
}

/** Frist vor der ersten Hub-Antwort ist entfallen: ihren Zeitstempel wegräumen. */
function removeLegacyKeys(): void {
  try {
    localStorage.removeItem(LEGACY_FIRST_SEEN_KEY)
  } catch {
    // egal
  }
}

export function PlanProvider({ children }: { children: ReactNode }) {
  const base = useMemo(() => hubBaseUrl(), [])
  const [stored, setStored] = useState<StoredEntitlement | null>(readStored)
  const [checking, setChecking] = useState(false)
  // Erste Abfrage abgeschlossen (gleich mit welchem Ergebnis)? Ohne Hub sofort.
  const [ready, setReady] = useState(() => hubBaseUrl() === null)
  const [lastCheckFailed, setLastCheckFailed] = useState(false)
  const [lock, setLock] = useState<LockReason | null>(null)
  const [logoutRequested, setLogoutRequested] = useState(false)
  // AGB-Zustimmung laut letzter Antwort; nur im Speicher (nicht in
  // localStorage): ohne frische Antwort kein Hinweis.
  const [consentNotice, setConsentNotice] = useState<'veraltet' | 'fehlt' | null>(null)
  // Uhr für die Auswertung der Karenz; ein Zeitgeber stößt sie beim Ablauf an.
  const [now, setNow] = useState(() => Date.now())
  const lastAttempt = useRef(0)
  const inFlight = useRef<Promise<void> | null>(null)
  // Nach dem Abmelden keine Antwort mehr übernehmen (sonst setzte eine noch
  // laufende Abfrage „hat ein Konto“ wieder).
  const leaving = useRef(false)
  // Letzter Stand, auch wenn localStorage nicht schreibbar ist (privater Modus).
  const storedRef = useRef(stored)
  useEffect(() => {
    storedRef.current = stored
  }, [stored])

  const refresh = useCallback(async () => {
    if (!base) return
    if (inFlight.current) return inFlight.current
    lastAttempt.current = Date.now()
    setChecking(true)
    const run = (async () => {
      const result = await checkEntitlement(base)
      const t = Date.now()
      if (leaving.current) {
        // Seitenwechsel zum Abmelden läuft: Antwort verwerfen.
      } else if (result.kind === 'ok') {
        // Bisheriger Stand: „hat ein Konto“ bleibt stehen (auch aus anderem Tab).
        const next = toStored(result.hub, t, readStored() ?? storedRef.current)
        writeStored(next)
        setStored(next)
        setConsentNotice(
          hubConsentNeeded(result.hub) ? (result.hub.agb as 'veraltet' | 'fehlt') : null,
        )
        setLastCheckFailed(false)
      } else {
        setLastCheckFailed(true)
      }
      setNow(t)
      setChecking(false)
      setReady(true)
      inFlight.current = null
    })()
    inFlight.current = run
    return run
  }, [base])

  // Start.
  useEffect(removeLegacyKeys, [])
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

  const plan = useMemo(() => effectivePlan(stored, now, base !== null), [base, stored, now])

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
      ready,
      checking,
      lastCheckFailed,
      refresh,
      login: () => {
        if (base) window.location.assign(loginUrl(base, currentReturnUrl(window.location)))
      },
      logout: () => {
        if (!base) return
        leaving.current = true
        clearStored()
        setStored(null)
        submitLogout(base, currentReturnUrl(window.location))
      },
      requestLogout: () => setLogoutRequested(true),
      logoutRequested,
      cancelLogout: () => setLogoutRequested(false),
      register: () => {
        if (base) window.location.assign(registerUrl(base, currentReturnUrl(window.location)))
      },
      purchase: () => {
        if (base) window.location.assign(purchaseUrl(base, currentReturnUrl(window.location)))
      },
      consentNotice,
      reviewConsent: () => {
        if (base) window.location.assign(consentUrl(base, currentReturnUrl(window.location)))
      },
      accountUrl: base ? accountUrl(base) : null,
      lock,
      requestLock: setLock,
      closeLock: () => setLock(null),
    }),
    [plan, base, ready, checking, lastCheckFailed, refresh, lock, consentNotice, logoutRequested],
  )

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>
}
