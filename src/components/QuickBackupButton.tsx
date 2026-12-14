import { useState } from 'react'
import { useStore } from '@/store/StoreProvider'
import { useT } from '@/i18n/useT'
import { saveBackup } from '@/lib/backupActions'
import { DownloadIcon } from './StorageIcons'

/**
 * „Sicherung speichern" in der Kopfzeile: ZIP-Sicherung mit einem Klick (derselbe
 * Ablauf wie in den Einstellungen, `saveBackup`).
 *
 * Deaktiviert, sobald ein Sync-Ordner verbunden ist (fileStatus 'connected') —
 * dort wird ohnehin laufend gespeichert. In allen übrigen Zuständen aktiv.
 */
export function QuickBackupButton() {
  const { snapshot, fileStatus } = useStore()
  const t = useT()
  const [busy, setBusy] = useState(false)
  const connected = fileStatus === 'connected'
  const disabled = connected || !snapshot || busy

  return (
    <button
      type="button"
      onClick={() => {
        if (!snapshot) return
        setBusy(true)
        void saveBackup(snapshot).finally(() => setBusy(false))
      }}
      disabled={disabled}
      aria-label={t('backup.save')}
      title={
        connected ? t('backup.quickTitleConnected') : busy ? t('backup.saving') : t('backup.quickTitle')
      }
      className="text-text-muted hover:text-text hover:border-accent border-border bg-surface-2 inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border transition-colors disabled:cursor-default disabled:opacity-40 disabled:hover:border-[color:var(--color-border)] disabled:hover:text-text-muted"
    >
      <DownloadIcon />
    </button>
  )
}
