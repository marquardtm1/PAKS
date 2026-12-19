import { useEffect, useState } from 'react'
import { setBackupChoiceHandler, type BackupChoiceRequest } from '@/lib/backupChoice'
import { notify } from '@/lib/notifications'
import { rich } from '@/i18n/rich'
import { useT } from '@/i18n/useT'
import { useStore } from '@/store/StoreProvider'
import { StateChoiceDialog } from './ConflictDialog'

interface Pending {
  request: BackupChoiceRequest
  resolve: (take: boolean) => void
}

/**
 * Sicherung laden: Auswahl zwischen dem Stand der Sicherung und dem aktuellen
 * Browser-Stand — derselbe Dialog wie beim Konflikt Ordner/Browser (#37).
 * Keine Karte vorausgewählt; „Übernehmen“ erst nach der Wahl. Wer den
 * Browser-Stand wählt oder abbricht, lädt nichts.
 */
export function BackupChoiceHost() {
  const t = useT()
  const { fileStatus, fileName, localChangedAt } = useStore()
  const [pending, setPending] = useState<Pending | null>(null)

  useEffect(
    () =>
      setBackupChoiceHandler(
        (request) => new Promise<boolean>((resolve) => setPending({ request, resolve })),
      ),
    [],
  )

  if (!pending) return null
  const { request, resolve } = pending
  const finish = (take: boolean) => {
    setPending(null)
    resolve(take)
  }
  const synced = fileStatus === 'connected' && fileName

  return (
    <StateChoiceDialog<'backup' | 'browser'>
      title={t('backup.choice.title')}
      body={rich(
        t(synced ? 'backup.choice.bodySync' : 'backup.choice.body', { file: request.fileName, folder: fileName ?? '' }),
      )}
      sides={[
        {
          key: 'backup',
          label: t('backup.choice.sideBackup'),
          snapshot: request.backup,
          savedAt: request.backup.savedAt || null,
          lostLabel: t('backup.choice.notLoaded'),
        },
        {
          key: 'browser',
          label: t('backup.choice.sideBrowser'),
          snapshot: request.current,
          savedAt: localChangedAt() ?? (request.current.savedAt || null),
        },
      ]}
      notice={
        request.missing > 0 ? (
          <p className="text-danger text-[12px] leading-relaxed">
            {t('backup.choice.missing', { count: request.missing })}
          </p>
        ) : undefined
      }
      explainChosen={(key) => t(key === 'backup' ? 'backup.choice.explainBackup' : 'backup.choice.explainBrowser')}
      onApply={(key) => {
        if (key === 'browser') notify(t('backup.choice.kept'), 'info')
        finish(key === 'backup')
      }}
      onCancel={() => finish(false)}
    />
  )
}
