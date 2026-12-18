import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n/useT'
import { toastDuration, type Toast, type ToastKind } from '@/lib/toasts'

// =============================================================================
// Eingeblendete Meldungen unten in der Mitte, gestapelt (neueste unten)
// =============================================================================
// Regeln in lib/toasts.ts. Hier nur Anzeige und Zeitablauf: Maus darüber oder
// Fokus darin hält die Zeit an; danach läuft die Restzeit weiter.

const KIND_CLASS: Record<ToastKind, string> = {
  error: 'border-danger',
  warning: 'border-warning',
  info: 'border-accent',
  success: 'border-accent',
}

const KIND_ICON: Record<ToastKind, string | null> = {
  error: '⛔',
  warning: '⚠️',
  info: null,
  success: '✓',
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: readonly Toast[]
  onDismiss: (id: number) => void
}) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-6 left-1/2 z-[60] flex w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 flex-col items-center gap-2"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={() => onDismiss(toast.id)} />
      ))}
    </div>
  )
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const t = useT()
  const duration = toastDuration(toast)
  const [paused, setPaused] = useState(false)
  // Restzeit über Pausen hinweg (Ref: zählt nicht als Anzeige-Zustand).
  const remaining = useRef(duration)
  const dismissRef = useRef(onDismiss)
  dismissRef.current = onDismiss

  useEffect(() => {
    if (remaining.current === null || paused) return
    const started = Date.now()
    const timer = setTimeout(() => dismissRef.current(), remaining.current)
    return () => {
      clearTimeout(timer)
      if (remaining.current !== null) {
        remaining.current = Math.max(0, remaining.current - (Date.now() - started))
      }
    }
  }, [paused])

  const icon = KIND_ICON[toast.kind]
  const urgent = toast.kind === 'error' || toast.kind === 'warning'

  return (
    <div
      role={urgent ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false)
      }}
      className={[
        'bg-surface-2 text-text pointer-events-auto flex max-w-full items-start gap-2.5 rounded-[var(--radius-card)] border py-2 pr-2 pl-4 text-[13px] shadow-lg',
        KIND_CLASS[toast.kind],
      ].join(' ')}
    >
      {icon && (
        <span aria-hidden="true" className="shrink-0 pt-px">
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1 py-px leading-relaxed whitespace-pre-line">{toast.text}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action?.run()
            onDismiss()
          }}
          className="text-accent-text hover:bg-surface shrink-0 rounded px-2 py-0.5 text-[12px] font-semibold"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t('common.close')}
        title={t('common.close')}
        className="text-text-muted hover:text-text hover:bg-surface shrink-0 rounded px-1.5 leading-none"
      >
        ✕
      </button>
    </div>
  )
}
