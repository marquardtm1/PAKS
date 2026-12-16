import { describe, expect, it } from 'vitest'
import {
  EMPTY_REMINDER,
  REMINDER_DAYS,
  observeData,
  parseReminder,
  recordBackup,
  reminderStatus,
  snooze,
} from './backupReminder'

const DAY = 86_400_000
const T0 = Date.UTC(2026, 11, 16)

describe('Sicherungs-Erinnerung', () => {
  it('ohne eigene Daten: keine Erinnerung, keine Frist', () => {
    const s = observeData(EMPTY_REMINDER, false, T0)
    expect(s.since).toBeNull()
    expect(reminderStatus(s, false, T0 + 30 * DAY).due).toBe(false)
  })

  it('nie gesichert: 7 Tage nach den ersten eigenen Daten', () => {
    const s = observeData(EMPTY_REMINDER, true, T0)
    expect(reminderStatus(s, true, T0 + (REMINDER_DAYS - 1) * DAY).due).toBe(false)
    expect(reminderStatus(s, true, T0 + REMINDER_DAYS * DAY)).toEqual({ due: true, daysSince: null })
    // Beginn bleibt beim ersten Mal.
    expect(observeData(s, true, T0 + DAY).since).toBe(T0)
  })

  it('7 Tage nach der letzten Sicherung', () => {
    const s = recordBackup(observeData(EMPTY_REMINDER, true, T0), T0 + 2 * DAY)
    expect(reminderStatus(s, true, T0 + 8 * DAY).due).toBe(false)
    expect(reminderStatus(s, true, T0 + 9 * DAY)).toEqual({ due: true, daysSince: 7 })
  })

  it('„Später“ verschiebt um einen Tag; neue Sicherung hebt das auf', () => {
    const now = T0 + 10 * DAY
    const s = snooze(observeData(EMPTY_REMINDER, true, T0), now)
    expect(reminderStatus(s, true, now + DAY - 1).due).toBe(false)
    expect(reminderStatus(s, true, now + DAY).due).toBe(true)
    expect(recordBackup(s, now).snoozedUntil).toBeNull()
  })

  it('liest Gespeichertes robust', () => {
    const s = { lastBackupAt: T0, since: null, snoozedUntil: T0 + DAY }
    expect(parseReminder(JSON.stringify(s))).toEqual(s)
    expect(parseReminder('{kaputt')).toEqual(EMPTY_REMINDER)
    expect(parseReminder(JSON.stringify({ lastBackupAt: 'x' }))).toEqual(EMPTY_REMINDER)
  })
})
