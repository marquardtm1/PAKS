/**
 * Kleine Bausteine der Start-Dialoge (Üben, Diashow): beschriftete Gruppe und
 * Optionsfeld mit Hinweis, der nur bei gewählter Option erscheint.
 */
export function Group({
  label,
  disabled = false,
  children,
}: {
  label: string
  /** Gesperrt (grau, nicht bedienbar) statt ausgeblendet — so springt der Dialog nicht. */
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <fieldset disabled={disabled} className={['flex flex-col gap-1.5', disabled ? 'opacity-50' : ''].join(' ')}>
      <legend className="text-text mb-1.5 text-xs font-semibold tracking-[0.08em] uppercase">{label}</legend>
      {children}
    </fieldset>
  )
}

export function Radio({
  checked,
  onChange,
  disabled = false,
  hint,
  title,
  children,
}: {
  checked: boolean
  onChange: () => void
  disabled?: boolean
  hint?: string
  /** Tooltip mit Erklärung und Beispiel. */
  title?: string
  children: React.ReactNode
}) {
  return (
    <label
      title={title}
      className={[
        'flex items-start gap-2',
        disabled ? 'cursor-default opacity-40' : 'cursor-pointer',
      ].join(' ')}
    >
      <input type="radio" className="mt-0.5" checked={checked} disabled={disabled} onChange={onChange} />
      <span className="flex flex-col">
        <span className="text-text">{children}</span>
        {hint && checked && <span className="text-text-muted text-xs leading-relaxed">{hint}</span>}
      </span>
    </label>
  )
}
