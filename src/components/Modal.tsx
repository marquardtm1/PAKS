import { useEffect, useRef, type ReactNode } from 'react'
import { useT } from '@/i18n/useT'
import { openModals } from './modalStack'

/**
 * Generischer Modal-Rahmen: abgedunkeltes Overlay, Panel mit Kopfzeile +
 * Schließen-Button, Esc und Klick auf den Hintergrund schließen. Liegen zwei
 * Modals übereinander (z. B. Paket installieren aus den Einstellungen), schließt
 * Esc nur das oberste.
 */
export function Modal({
  title,
  onClose,
  children,
  footer,
  maxWidth = 540,
  dismissable = true,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  maxWidth?: number
  /**
   * Wenn false: Esc und Hintergrundklick schließen NICHT, und der ×-Knopf fehlt
   * — Schließen nur über die explizit angebotenen Aktionsknöpfe. Für den
   * Erststart-Dialog (Datenschutz muss bewusst quittiert werden).
   */
  dismissable?: boolean
}) {
  const t = useT()
  const token = useRef({}).current
  useEffect(() => {
    openModals.push(token)
    return () => {
      const i = openModals.indexOf(token)
      if (i >= 0) openModals.splice(i, 1)
    }
  }, [token])

  useEffect(() => {
    if (!dismissable) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openModals[openModals.length - 1] === token) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, dismissable, token])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-5"
      onClick={(e) => {
        if (dismissable && e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="bg-surface border-border flex max-h-[92vh] w-full flex-col overflow-hidden rounded-[var(--radius-modal)] border"
        style={{ maxWidth }}
      >
        <div className="border-border flex items-center justify-between border-b px-5 py-4">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {dismissable && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="text-text-muted hover:text-text px-1.5 text-xl leading-none"
            >
              ×
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
        {footer && (
          <div className="border-border flex justify-end gap-2 border-t px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

/** Einheitlicher Button für Modal-Footer & -Aktionen. */
export function ModalButton({
  variant = 'default',
  onClick,
  children,
  style,
  disabled = false,
  muted = false,
}: {
  variant?: 'default' | 'primary'
  onClick?: () => void
  children: ReactNode
  style?: React.CSSProperties
  disabled?: boolean
  /**
   * Grau, aber anklickbar — für Knöpfe hinter einem Pflicht-Häkchen
   * (useRequiredCheck): der Klick zeigt den Hinweis am Häkchen.
   */
  muted?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-disabled={muted || undefined}
      style={disabled || muted ? undefined : style}
      className={[
        'inline-flex items-center gap-1.5 rounded-[var(--radius-card)] border px-3.5 py-1.5 text-[13px] transition-colors',
        disabled
          ? 'bg-surface-2 border-border text-text-muted cursor-default opacity-60'
          : muted
            ? 'bg-surface-2 border-border text-text-muted cursor-pointer opacity-60 hover:opacity-80'
            : variant === 'primary'
            ? 'bg-accent border-accent hover:bg-accent-hover text-white'
            : 'bg-surface-2 border-border text-text hover:border-accent',
      ].join(' ')}
    >
      {children}
    </button>
  )
}
