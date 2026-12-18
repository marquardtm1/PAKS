import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useT } from '@/i18n/useT'
import { openModals } from './modalStack'
import { backdropClickDismisses, dismissAction } from '@/lib/dialogDismiss'

/**
 * Generischer Modal-Rahmen: abgedunkeltes Overlay, Panel mit Kopfzeile +
 * Schließen-Button, Esc und Klick auf den Hintergrund schließen. Liegen zwei
 * Modals übereinander (z. B. Paket installieren aus den Einstellungen), schließt
 * Esc nur das oberste.
 *
 * Kein Datenverlust (lib/dialogDismiss.ts): der Hintergrund schließt nur, wenn
 * Drücken und Loslassen beide auf ihm stattfinden (Text markieren und außerhalb
 * loslassen schließt nicht). Mit `dirty` fragen Hintergrund, Esc und × erst
 * „Änderungen verwerfen?“ („Weiter bearbeiten“ ist Vorgabe). Eigene Knöpfe wie
 * „Abbrechen“ im Fuß rufen onClose direkt auf und fragen nicht.
 */
export function Modal({
  title,
  onClose,
  children,
  footer,
  maxWidth = 540,
  dismissable = true,
  dirty = false,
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
  /** Ungespeicherte Änderungen: Schließen über Hintergrund, Esc und × fragt erst. */
  dirty?: boolean
}) {
  const t = useT()
  const [confirming, setConfirming] = useState(false)
  // Begann das Drücken auf dem Hintergrund? (Sonst ist der Klick dort nur das
  // Ende einer Ziehbewegung aus dem Dialog heraus, z. B. Text markieren.)
  const pressedOnBackdrop = useRef(false)
  const requestClose = () => {
    if (dismissAction(dirty) === 'confirm') setConfirming(true)
    else onClose()
  }
  const requestCloseRef = useRef(requestClose)
  useEffect(() => {
    requestCloseRef.current = requestClose
  })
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
      if (e.key !== 'Escape' || openModals[openModals.length - 1] !== token) return
      // Esc in der Rückfrage = weiter bearbeiten.
      if (confirming) setConfirming(false)
      else requestCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [dismissable, token, confirming])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-5"
      onPointerDown={(e) => {
        pressedOnBackdrop.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        const pressed = pressedOnBackdrop.current
        pressedOnBackdrop.current = false
        if (dismissable && backdropClickDismisses(pressed, e.target === e.currentTarget)) requestClose()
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
              onClick={requestClose}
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
      {confirming && (
        <DiscardConfirm onKeepEditing={() => setConfirming(false)} onDiscard={onClose} />
      )}
    </div>
  )
}

/**
 * Rückfrage „Änderungen verwerfen?“ über dem Dialog. „Weiter bearbeiten“ hat den
 * Fokus (Enter); Esc und ein Klick daneben (Drücken und Loslassen daneben)
 * bedeuten ebenfalls weiter bearbeiten.
 */
function DiscardConfirm({ onKeepEditing, onDiscard }: { onKeepEditing: () => void; onDiscard: () => void }) {
  const t = useT()
  const pressedOutside = useRef(false)
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-5"
      onPointerDown={(e) => {
        e.stopPropagation()
        pressedOutside.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        e.stopPropagation()
        const pressed = pressedOutside.current
        pressedOutside.current = false
        if (backdropClickDismisses(pressed, e.target === e.currentTarget)) onKeepEditing()
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="discard-title"
        aria-describedby="discard-text"
        className="bg-surface border-border w-full max-w-[400px] rounded-[var(--radius-modal)] border shadow-xl"
      >
        <div className="px-5 pt-4 pb-3">
          <h2 id="discard-title" className="text-[15px] font-semibold">
            {t('common.discardTitle')}
          </h2>
          <p id="discard-text" className="text-text-muted mt-1.5 text-[13px] leading-relaxed">
            {t('common.discardText')}
          </p>
        </div>
        <div className="border-border flex justify-end gap-2 border-t px-5 py-3.5">
          <ModalButton onClick={onDiscard}>{t('common.discard')}</ModalButton>
          <ModalButton variant="primary" onClick={onKeepEditing} autoFocus>
            {t('common.keepEditing')}
          </ModalButton>
        </div>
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
  autoFocus = false,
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
  /** Beim Erscheinen fokussieren (z. B. „Weiter bearbeiten“ in der Rückfrage). */
  autoFocus?: boolean
}) {
  return (
    <button
      type="button"
      autoFocus={autoFocus}
      onClick={onClick}
      disabled={disabled}
      aria-disabled={muted || undefined}
      style={disabled || muted ? undefined : style}
      className={[
        'inline-flex items-center gap-1.5 rounded-[var(--radius-card)] border px-3.5 py-1.5 text-[13px] transition-colors',
        disabled
          ? 'bg-surface-2 border-border text-text-muted cursor-default opacity-60'
          : muted
            ? 'bg-surface-2 border-border text-text-muted hover:text-text cursor-pointer'
            : variant === 'primary'
            ? 'bg-accent border-accent hover:bg-accent-hover text-white'
            : 'bg-surface-2 border-border text-text hover:border-accent',
      ].join(' ')}
    >
      {children}
    </button>
  )
}
