import { useEffect, useState } from 'react'
import {
  REMINDER_EVENT,
  REMINDER_KEY,
  observeData,
  readReminder,
  reminderStatus,
  snooze,
  writeReminder,
  type ReminderStatus,
} from '@/lib/backupReminder'
import { hasOwnData } from '@/lib/seed'
import { useStore } from '@/store/StoreProvider'

const HOUR_MS = 3_600_000

/** Erinnerung an Sicherungen (Regeln in lib/backupReminder.ts). */
export function useBackupReminder(): ReminderStatus & { later: () => void } {
  const { snapshot } = useStore()
  const hasData = snapshot ? hasOwnData(snapshot.cases) : false
  const [state, setState] = useState(readReminder)
  const [now, setNow] = useState(() => Date.now())

  // Stand aus diesem und anderen Tabs; Uhr bei Rückkehr und stündlich.
  useEffect(() => {
    const reload = () => setState(readReminder())
    const onStorage = (e: StorageEvent) => {
      if (e.key === REMINDER_KEY) reload()
    }
    const tick = () => {
      if (document.visibilityState === 'visible') setNow(Date.now())
    }
    window.addEventListener(REMINDER_EVENT, reload)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', tick)
    const timer = setInterval(tick, HOUR_MS)
    return () => {
      window.removeEventListener(REMINDER_EVENT, reload)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', tick)
      clearInterval(timer)
    }
  }, [])

  // Beginn der Frist merken, sobald es eigene Daten gibt.
  useEffect(() => {
    if (!hasData) return
    const current = readReminder()
    const next = observeData(current, true, Date.now())
    if (next !== current) writeReminder(next)
  }, [hasData])

  return {
    ...reminderStatus(state, hasData, now),
    later: () => writeReminder(snooze(readReminder(), Date.now())),
  }
}
