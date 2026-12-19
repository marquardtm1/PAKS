// =============================================================================
// Erinnerung an Sicherungen — rein, getestet
// =============================================================================
// Nach REMINDER_DAYS ohne gespeicherte Sicherung erinnert ein Band daran —
// auch bei verbundenem Sync-Ordner (er ist keine Sicherung: Löschen oder ein
// Fehler wird mitkopiert). „Später“ verschiebt um SNOOZE_DAYS.
//
// Der Stand liegt in localStorage, NICHT im PAKS-Stand: Er gehört zu diesem
// Browser, wandert nicht mit Sicherung oder Sync-Ordner und springt bei
// Rückgängig nicht zurück.

export const REMINDER_DAYS = 7
export const SNOOZE_DAYS = 1
const DAY_MS = 86_400_000

export const REMINDER_KEY = 'paks.backupReminder.v1'
/** Ereignis im selben Tab, wenn sich der Stand ändert (storage feuert nur in anderen). */
export const REMINDER_EVENT = 'paks:backup-reminder'

export interface ReminderState {
  /** Letzte gespeicherte Sicherung (Epoch-ms), oder null = noch nie. */
  lastBackupAt: number | null
  /** Seit wann es eigene Daten gibt (Beginn der Frist ohne je eine Sicherung). */
  since: number | null
  /** „Später“ gewählt: bis dahin keine Erinnerung. */
  snoozedUntil: number | null
}

export const EMPTY_REMINDER: ReminderState = { lastBackupAt: null, since: null, snoozedUntil: null }

/** Beginn der Frist merken, sobald es eigene Daten gibt (nur ohne je eine Sicherung). */
export function observeData(state: ReminderState, hasData: boolean, now: number): ReminderState {
  if (!hasData || state.since !== null || state.lastBackupAt !== null) return state
  return { ...state, since: now }
}

export interface ReminderStatus {
  due: boolean
  /** Ganze Tage seit der letzten Sicherung; null = noch nie gesichert. */
  daysSince: number | null
}

export function reminderStatus(state: ReminderState, hasData: boolean, now: number): ReminderStatus {
  const daysSince =
    state.lastBackupAt === null ? null : Math.floor((now - state.lastBackupAt) / DAY_MS)
  const start = state.lastBackupAt ?? state.since
  const due =
    hasData &&
    start !== null &&
    now - start >= REMINDER_DAYS * DAY_MS &&
    (state.snoozedUntil === null || now >= state.snoozedUntil)
  return { due, daysSince }
}

export function recordBackup(state: ReminderState, now: number): ReminderState {
  return { ...state, lastBackupAt: now, snoozedUntil: null }
}

export function snooze(state: ReminderState, now: number): ReminderState {
  return { ...state, snoozedUntil: now + SNOOZE_DAYS * DAY_MS }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function parseReminder(raw: string | null): ReminderState {
  if (!raw) return EMPTY_REMINDER
  try {
    const v = JSON.parse(raw) as Record<string, unknown>
    return { lastBackupAt: num(v.lastBackupAt), since: num(v.since), snoozedUntil: num(v.snoozedUntil) }
  } catch {
    return EMPTY_REMINDER
  }
}

// -----------------------------------------------------------------------------
// Ablage (localStorage)
// -----------------------------------------------------------------------------
export function readReminder(): ReminderState {
  try {
    return parseReminder(localStorage.getItem(REMINDER_KEY))
  } catch {
    return EMPTY_REMINDER
  }
}

export function writeReminder(state: ReminderState): void {
  try {
    localStorage.setItem(REMINDER_KEY, JSON.stringify(state))
  } catch {
    // Privater Modus o. Ä.: Erinnerung gilt nur für diese Sitzung.
  }
  window.dispatchEvent(new Event(REMINDER_EVENT))
}

/** Nach jeder gespeicherten Sicherung aufrufen (lib/backupActions.ts). */
export function noteBackupSaved(now = Date.now()): void {
  writeReminder(recordBackup(readReminder(), now))
}
