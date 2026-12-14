import { useStore } from '@/store/StoreProvider'
import { useT } from '@/i18n/useT'
import { confirmEndSync } from '@/lib/fileSyncActions'
import { SyncIcon, SyncOffIcon } from './StorageIcons'

/**
 * Schnellzugang Kopfzeile: Sync-Ordner verbinden/trennen — ohne Umweg über die
 * Einstellungen. Sichtbare Bezeichnung: „Mit Ordner synchronisieren" /
 * „Synchronisierung beenden".
 *
 * Zustands-Logik (abgestimmt mit Save-Indikator + Reconnect-Band, damit sich die
 * drei in der Kopfzeile nicht doppeln):
 *  - 'unsupported'              → ausgegrauter Button + Hinweis (nur Chromium).
 *  - 'none'                     → öffnet direkt die Ordner-Auswahl (ein Weg für
 *                                 neuen wie vorhandenen Ordner).
 *  - 'connected'               → „Synchronisierung beenden" mit Warn-Rückfrage.
 *  - 'needs-reconnect'/'error' → ausgeblendet: das Reconnect-Band besitzt hier
 *                                 die Wiederverbinden-Aktion (keine Doppelung).
 */
export function FileConnectButton() {
  const { fileStatus, connectFolder, disconnectFile } = useStore()
  const t = useT()

  // Wiederverbinden gehört dem Reconnect-Band — hier nichts zeigen.
  if (fileStatus === 'needs-reconnect' || fileStatus === 'error') return null

  const baseBtn =
    'text-text-muted hover:text-text hover:border-accent border-border bg-surface-2 inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border transition-colors disabled:cursor-default disabled:opacity-40 disabled:hover:border-[color:var(--color-border)] disabled:hover:text-text-muted'

  if (fileStatus === 'unsupported') {
    return (
      <button
        type="button"
        disabled
        aria-label={t('sync.title')}
        title={t('sync.unsupportedHint')}
        className={baseBtn}
      >
        <SyncIcon />
      </button>
    )
  }

  if (fileStatus === 'connected') {
    return (
      <button
        type="button"
        onClick={() => confirmEndSync(disconnectFile, t('sync.endConfirm'))}
        aria-label={t('sync.end')}
        title={t('sync.end')}
        className={baseBtn}
      >
        <SyncOffIcon />
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={() => void connectFolder()}
      aria-label={t('sync.title')}
      title={t('sync.buttonHint')}
      className={baseBtn}
    >
      <SyncIcon />
    </button>
  )
}
