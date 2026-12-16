import type { FileStatus } from '@/store/StoreProvider'
import { useT } from '@/i18n/useT'

/**
 * Band für den Sync-Ordner, sichtbar bei:
 *  - needs-reconnect: nach Reload bekannt, aber Schreibrecht muss per Klick neu
 *    erteilt werden (Eigenheit der File System Access API — geht nicht ohne Geste).
 *  - error: letzter Schreibvorgang scheiterte (z. B. Stick abgezogen). Wichtig:
 *    die Daten sind NICHT verloren — der Browser-Speicher hält den Stand; das
 *    Band bietet nur das erneute Verbinden an.
 *
 * Bei allen anderen Zuständen rendert die Komponente nichts.
 */
export function FileReconnectBanner({
  status,
  fileName,
  fileError,
  onReconnect,
}: {
  status: FileStatus
  fileName: string | null
  fileError: string | null
  onReconnect: () => void
}) {
  const t = useT()
  if (status !== 'needs-reconnect' && status !== 'error') return null

  const isError = status === 'error'
  const name = fileName ? t('storage.quotedName', { name: fileName }) : t('sync.banner.folderFallback')

  return (
    <div className="border-warning/40 bg-warning/10 flex items-start gap-3 border-b px-5 py-2.5 text-[13px]">
      <span className="shrink-0 text-base">{isError ? '⚠️' : '🔌'}</span>
      <div className="text-text flex-1 leading-relaxed">
        {isError ? (
          <>
            <strong>{t('sync.banner.errorTitle', { name })}</strong> {t('sync.banner.errorBody')}
            {fileError && (
              <span className="text-text-muted block text-[12px] opacity-80">{fileError}</span>
            )}
          </>
        ) : (
          <>
            <strong>{t('sync.banner.resumeTitle')}</strong>{' '}
            {t('sync.banner.resumeBody', { name })}
          </>
        )}
      </div>
      <button
        type="button"
        onClick={onReconnect}
        className="bg-surface-2 border-border text-text hover:border-accent shrink-0 self-center rounded-[var(--radius-card)] border px-3 py-1 text-[12px] transition-colors"
      >
        {isError ? t('sync.again') : t('sync.resume')}
      </button>
    </div>
  )
}
