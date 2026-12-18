import { useRef, useState } from 'react'
import { useStore } from '@/store/StoreProvider'
import { useT } from '@/i18n/useT'
import { rich } from '@/i18n/rich'
import { loadBackup, saveBackup } from '@/lib/backupActions'
import { confirmEndSync } from '@/lib/fileSyncActions'
import { DownloadIcon, SyncIcon, SyncOffIcon, UploadIcon } from '../StorageIcons'
import { MenuButton, type MenuEntry } from './Menu'
import { GearIcon } from './icons'

// =============================================================================
// Symbolleiste → Sicherung: Speicherstand auf einen Blick + alle Speicherwege
// =============================================================================
// Ersetzt die drei Knöpfe der früheren Kopfzeile (Status, Ordner, Sicherung).
// Der Knopf zeigt, wo die Daten gerade liegen (Punkt + Kurztext); das Menü
// bündelt Sicherung speichern/laden und den Sync-Ordner. Wörter nach dem
// Glossar der Speicher-Funktionen (CLAUDE.md), nie „öffnen“.

export function StorageMenu({
  showLabel,
  onOpenDataSettings,
  saveShortcut,
}: {
  showLabel: boolean
  onOpenDataSettings: () => void
  /** Anzeige des Tastenkürzels für „Sicherung speichern“. */
  saveShortcut?: string
}) {
  const t = useT()
  const {
    snapshot,
    applyMutation,
    fileStatus,
    fileSaveState,
    fileName,
    connectFolder,
    disconnectFile,
    reconnectFile,
  } = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  let color: string
  let label: string
  let pulse = false
  if (fileStatus === 'connected') {
    if (fileSaveState === 'saving') {
      color = '#d29922'
      label = t('sync.state.saving')
      pulse = true
    } else {
      color = '#3fb950'
      label = t('sync.state.connected')
    }
  } else if (fileStatus === 'needs-reconnect') {
    color = '#d29922'
    label = t('sync.state.needsReconnect')
  } else if (fileStatus === 'error') {
    color = '#f85149'
    label = t('sync.state.error')
  } else {
    color = 'var(--color-text-muted)'
    label = t('toolbar.storageBrowserOnly')
  }
  const title =
    fileStatus === 'connected' || fileStatus === 'needs-reconnect' || fileStatus === 'error'
      ? `${label} — ${fileName ? t('sync.indicatorTitle', { name: fileName }) : t('sync.indicatorTitleNone')}`
      : t('toolbar.storageBrowserOnlyTitle')

  const run = (task: () => Promise<unknown>) => {
    setBusy(true)
    void task().finally(() => setBusy(false))
  }

  const items: MenuEntry[] = []
  // Mit welchem Ordner synchronisiert wird (der Browser nennt nur den Namen).
  const folderKnown =
    fileName && (fileStatus === 'connected' || fileStatus === 'needs-reconnect' || fileStatus === 'error')
  if (folderKnown) {
    items.push(
      {
        kind: 'note',
        id: 'folder',
        icon: fileStatus === 'connected' ? <SyncIcon size={14} /> : <SyncOffIcon size={14} />,
        title: t('toolbar.storageFolderHint'),
        content: rich(
          t(fileStatus === 'connected' ? 'toolbar.storageFolderConnected' : 'toolbar.storageFolderPaused', {
            name: fileName,
          }),
          (chunk) => <strong className="text-text font-semibold">{chunk}</strong>,
        ),
      },
      { kind: 'separator', id: 'sep0' },
    )
  }
  items.push(
    {
      kind: 'item',
      id: 'save',
      label: t('backup.save'),
      title: t('backup.quickTitle'),
      icon: <DownloadIcon size={15} />,
      shortcut: saveShortcut,
      disabled: !snapshot || busy,
      onSelect: () => {
        if (snapshot) run(() => saveBackup(snapshot))
      },
    },
    {
      kind: 'item',
      id: 'load',
      label: t('backup.load'),
      icon: <UploadIcon size={15} />,
      disabled: !snapshot || busy,
      onSelect: () => fileRef.current?.click(),
    },
    { kind: 'separator', id: 'sep1' },
  )
  if (fileStatus === 'connected') {
    items.push({
      kind: 'item',
      id: 'end',
      label: t('sync.end'),
      icon: <SyncOffIcon size={15} />,
      onSelect: () => confirmEndSync(disconnectFile, t('sync.endConfirm')),
    })
  } else if (fileStatus === 'needs-reconnect' || fileStatus === 'error') {
    items.push({
      kind: 'item',
      id: 'reconnect',
      label: t('toolbar.syncReconnect'),
      icon: <SyncIcon size={15} />,
      onSelect: () => void reconnectFile(),
    })
  } else {
    items.push({
      kind: 'item',
      id: 'connect',
      label: t('toolbar.syncStart'),
      title: fileStatus === 'unsupported' ? t('sync.unsupportedHint') : t('sync.buttonHint'),
      icon: <SyncIcon size={15} />,
      disabled: fileStatus === 'unsupported',
      onSelect: () => void connectFolder(),
    })
  }
  items.push(
    { kind: 'separator', id: 'sep2' },
    {
      kind: 'item',
      id: 'settings',
      label: t('toolbar.dataSettings'),
      icon: <GearIcon size={15} />,
      onSelect: onOpenDataSettings,
    },
  )

  return (
    <>
      <MenuButton
        icon={
          <span
            aria-hidden="true"
            className={['inline-block h-2 w-2 rounded-full', pulse ? 'animate-pulse' : ''].join(' ')}
            style={{ background: color }}
          />
        }
        label={showLabel ? label : t('toolbar.storageMenu')}
        showLabel={showLabel}
        title={title}
        items={items}
        align="right"
      />
      <input
        ref={fileRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file || !snapshot) return
          run(() =>
            loadBackup(file, snapshot, (imported) =>
              applyMutation(() => imported, { replaceAll: true, fullUndo: true, label: t('backup.loaded') }),
            ),
          )
        }}
      />
    </>
  )
}
