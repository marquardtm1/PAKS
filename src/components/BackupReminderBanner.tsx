import { useState } from 'react'
import { useT } from '@/i18n/useT'
import { saveBackup } from '@/lib/backupActions'
import { useBackupReminder } from '@/hooks/useBackupReminder'
import { useStore } from '@/store/StoreProvider'
import { DownloadIcon } from './StorageIcons'

/** Band unter der Kopfzeile: Erinnerung an eine Sicherung nach 7 Tagen. */
export function BackupReminderBanner() {
  const t = useT()
  const { snapshot, fileStatus } = useStore()
  const { due, daysSince, later } = useBackupReminder()
  const [busy, setBusy] = useState(false)
  if (!due || !snapshot) return null

  const text =
    daysSince === null
      ? t('backupReminder.never')
      : t(daysSince === 1 ? 'backupReminder.daysOne' : 'backupReminder.daysOther', { count: daysSince })

  return (
    <div className="border-warning/40 bg-warning/10 flex items-center gap-3 border-b px-5 py-2.5 text-[13px]">
      <span className="shrink-0 text-base" aria-hidden="true">
        💾
      </span>
      <div className="text-text flex-1 leading-relaxed">
        {text}
        {fileStatus === 'connected' && (
          <span className="text-text-muted block text-[12px]">{t('backupReminder.syncNote')}</span>
        )}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          void saveBackup(snapshot).finally(() => setBusy(false))
        }}
        className="bg-surface-2 border-border text-text hover:border-accent inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-card)] border px-3 py-1 text-[12px] transition-colors disabled:opacity-50"
      >
        <DownloadIcon size={13} />
        {t('backupReminder.save')}
      </button>
      <button
        type="button"
        onClick={later}
        className="text-text-muted hover:text-text shrink-0 px-2 py-1 text-[12px]"
      >
        {t('backupReminder.later')}
      </button>
    </div>
  )
}
