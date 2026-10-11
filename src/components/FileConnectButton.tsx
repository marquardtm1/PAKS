import { useEffect, useRef, useState } from 'react'
import { useStore } from '@/store/StoreProvider'
import { SyncIcon, SyncOffIcon } from './StorageIcons'

/**
 * Schnellzugang Kopfzeile: lebende Datei (Weg B) verbinden/trennen — ohne Umweg
 * über die Einstellungen. Nutzt die bestehenden Store-Funktionen, kein neuer Pfad.
 * Sichtbare Bezeichnung: „Mit Datei synchronisieren" / „Synchronisierung beenden".
 *
 * Zustands-Logik (abgestimmt mit Save-Indikator + Reconnect-Band, damit sich die
 * drei in der Kopfzeile nicht doppeln):
 *  - 'unsupported'              → ausgegrauter Button + Hinweis (nur Chromium).
 *  - 'none'                     → Sync-Button öffnet ein Menü mit beiden Flows
 *                                 (neue Datei anlegen / vorhandene wählen).
 *  - 'connected'               → „Synchronisierung beenden" mit Warn-Rückfrage (kein stiller
 *                                 Wechsel in den flüchtigen Browser-Speicher).
 *  - 'needs-reconnect'/'error' → ausgeblendet: das Reconnect-Band besitzt hier
 *                                 die Wiederverbinden-Aktion (keine Doppelung).
 */
export function FileConnectButton() {
  const { fileStatus, connectNewFile, openExistingFile, disconnectFile } = useStore()
  const [menuOpen, setMenuOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  // Menü bei Klick außerhalb oder Esc schließen.
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  // Wiederverbinden gehört dem Reconnect-Band — hier nichts zeigen.
  if (fileStatus === 'needs-reconnect' || fileStatus === 'error') return null

  const baseBtn =
    'text-text-muted hover:text-text hover:border-accent border-border bg-surface-2 inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border transition-colors disabled:cursor-default disabled:opacity-40 disabled:hover:border-[color:var(--color-border)] disabled:hover:text-text-muted'

  if (fileStatus === 'unsupported') {
    return (
      <button
        type="button"
        disabled
        aria-label="Mit Datei synchronisieren"
        title="Synchronisieren mit einer Datei ist nur in Chrome oder Edge möglich. Sichern Sie Ihre Daten über „Sicherung speichern“ (Download-Pfeil)."
        className={baseBtn}
      >
        <SyncIcon />
      </button>
    )
  }

  if (fileStatus === 'connected') {
    const onDisconnect = () => {
      if (
        window.confirm(
          'Synchronisierung beenden?\n\n' +
            'Die Datendatei bleibt mit dem aktuellen Stand erhalten, wird aber ' +
            'nicht mehr aktualisiert. PAKS speichert danach nur noch im Browser ' +
            '(flüchtig) — bei „Browserdaten löschen" gehen spätere Änderungen ' +
            'verloren, sofern Sie nicht erneut synchronisieren oder eine ' +
            'Sicherung speichern.',
        )
      ) {
        void disconnectFile()
      }
    }
    return (
      <button
        type="button"
        onClick={onDisconnect}
        aria-label="Synchronisierung beenden"
        title="Synchronisierung beenden"
        className={baseBtn}
      >
        <SyncOffIcon />
      </button>
    )
  }

  // fileStatus === 'none' → Verbinden-Menü mit beiden bestehenden Flows.
  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label="Mit Datei synchronisieren"
        title="Mit Datei synchronisieren — jede Änderung wird laufend in eine Datendatei geschrieben"
        className={baseBtn}
      >
        <SyncIcon />
      </button>
      {menuOpen && (
        <div
          role="menu"
          className="border-border bg-surface absolute top-full right-0 z-50 mt-1 w-56 overflow-hidden rounded-[var(--radius-card)] border shadow-lg"
        >
          <MenuItem
            onClick={() => {
              setMenuOpen(false)
              void connectNewFile()
            }}
          >
            Neue Datendatei anlegen …
          </MenuItem>
          <MenuItem
            onClick={() => {
              setMenuOpen(false)
              void openExistingFile()
            }}
          >
            Vorhandene Datendatei wählen …
          </MenuItem>
        </div>
      )}
    </div>
  )
}

function MenuItem({
  onClick,
  children,
}: {
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="text-text hover:bg-surface-2 block w-full px-3 py-2 text-left text-[13px] transition-colors"
    >
      {children}
    </button>
  )
}

