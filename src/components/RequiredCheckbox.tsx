import { useId, type ReactNode } from 'react'
import { useT } from '@/i18n/useT'
import type { RequiredCheck } from '@/hooks/useRequiredCheck'

/**
 * Pflicht-Häkchen mit Hinweis (siehe useRequiredCheck): Nach einem Klick auf
 * den grauen Knopf ohne Häkchen ist das Häkchen rot umrandet und darunter
 * steht „Bitte bestätigen Sie zuerst …“, bis es gesetzt ist.
 */
export function RequiredCheckbox({
  check,
  children,
  className = '',
}: {
  check: RequiredCheck
  children: ReactNode
  /** Zusätzliche Klassen für das Label (Schrift, Abstände). */
  className?: string
}) {
  const t = useT()
  const hintId = useId()
  const nudged = check.nudge > 0 && !check.checked
  return (
    <div className="flex flex-col gap-1">
      <label
        className={[
          'flex cursor-pointer items-start gap-2 rounded-[3px] outline-offset-2 transition-[outline-color]',
          nudged ? 'outline-danger outline-2 outline' : 'outline-transparent',
          className,
        ].join(' ')}
      >
        <input
          ref={check.inputRef}
          type="checkbox"
          checked={check.checked}
          aria-invalid={nudged || undefined}
          aria-describedby={nudged ? hintId : undefined}
          onChange={(e) => check.setChecked(e.target.checked)}
          className="mt-0.5 shrink-0 accent-[color:var(--color-accent)]"
        />
        <span>{children}</span>
      </label>
      {nudged && (
        <p
          key={check.nudge}
          id={hintId}
          role="alert"
          className="text-danger animate-[required-nudge_0.35s_ease-out] pl-6 text-[12px] font-medium"
        >
          {t('required.hint')}
        </p>
      )}
    </div>
  )
}
