import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { nextMenuIndex, type MenuKey } from '@/lib/menuNav'

// =============================================================================
// Bausteine der Symbolleiste: Knopf, Menüknopf, geteilter Knopf
// =============================================================================
// Bewusst schlicht (kein Menüband): eine Zeile, ruhige Knöpfe ohne Rahmen, ein
// Menü klappt unter dem Knopf auf. Tastatur nach dem ARIA-Muster „Menu“:
// Enter/Leertaste/Pfeil runter öffnen, Pfeile/Pos1/Ende wandern, Enter wählt,
// Esc und Tab schließen; Esc gibt den Fokus an den Knopf zurück. Klick
// daneben schließt. Immer nur ein Menü offen (der Klick auf einen anderen Knopf
// ist für das offene Menü ein Klick daneben).

export type MenuEntry =
  | {
      kind: 'item'
      id: string
      label: string
      icon?: ReactNode
      /** Tastenkürzel, rechts angezeigt (z. B. „N“, „Strg+S“). */
      shortcut?: string
      /** Zusatz rechts (Zähler, Schloss). */
      badge?: ReactNode
      title?: string
      disabled?: boolean
      onSelect: () => void
    }
  | { kind: 'separator'; id: string }
  /** Nur Anzeige (z. B. der verbundene Ordner); nicht wählbar, Tastatur überspringt sie. */
  | { kind: 'note'; id: string; content: ReactNode; icon?: ReactNode; title?: string }

const ghostBtn =
  'text-text hover:bg-surface-2 inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-[var(--radius-card)] px-2 text-[13px] whitespace-nowrap transition-colors disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent'
const accentBtn =
  'bg-accent hover:bg-accent-hover inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-[var(--radius-card)] px-2.5 text-[13px] font-medium whitespace-nowrap text-white transition-colors'

/** Einfacher Knopf der Leiste: Symbol, optional Wort; Tooltip immer. */
export function ToolbarButton({
  icon,
  label,
  showLabel = true,
  title,
  onClick,
  disabled,
  badge,
}: {
  icon: ReactNode
  label: string
  showLabel?: boolean
  title?: string
  onClick: () => void
  disabled?: boolean
  badge?: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={showLabel ? undefined : label}
      title={title ?? label}
      className={ghostBtn}
    >
      <span className="text-text-muted inline-flex">{icon}</span>
      {showLabel && <span>{label}</span>}
      {badge}
    </button>
  )
}

/** Menü-Logik: offen/zu, Klick daneben, Fokus. */
function useMenu() {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [open])
  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) triggerRef.current?.focus()
  }
  return { open, setOpen, wrapRef, triggerRef, close }
}

function MenuPopover({
  items,
  align,
  label,
  menuId,
  onClose,
}: {
  items: MenuEntry[]
  align: 'left' | 'right'
  label: string
  menuId: string
  onClose: (refocus: boolean) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const itemEls = () =>
    Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])

  // Beim Öffnen den ersten wählbaren Eintrag fokussieren.
  useEffect(() => {
    const first = itemEls().find((el) => !el.disabled)
    first?.focus()
  }, [])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose(true)
      return
    }
    if (e.key === 'Tab') {
      onClose(false)
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      e.stopPropagation()
      const els = itemEls()
      const cur = els.indexOf(document.activeElement as HTMLButtonElement)
      const next = nextMenuIndex(
        els.map((el) => !el.disabled),
        cur,
        e.key as MenuKey,
      )
      if (next >= 0) els[next].focus()
    }
  }

  return (
    <div
      ref={listRef}
      id={menuId}
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={[
        'bg-surface border-border absolute top-full z-40 mt-1 min-w-[230px] rounded-[var(--radius-card)] border py-1 shadow-lg',
        align === 'right' ? 'right-0' : 'left-0',
      ].join(' ')}
    >
      {items.map((it) =>
        it.kind === 'separator' ? (
          <div key={it.id} role="separator" className="border-border my-1 border-t" />
        ) : it.kind === 'note' ? (
          <div
            key={it.id}
            role="presentation"
            title={it.title}
            className="text-text-muted flex max-w-[320px] items-start gap-2.5 px-3 py-1.5 text-[12px] leading-snug"
          >
            <span className="inline-flex w-4 shrink-0 justify-center pt-px">{it.icon}</span>
            <span className="min-w-0 flex-1 break-words">{it.content}</span>
          </div>
        ) : (
          <button
            key={it.id}
            type="button"
            role="menuitem"
            disabled={it.disabled}
            title={it.title}
            onClick={() => {
              onClose(true)
              it.onSelect()
            }}
            className="text-text hover:bg-surface-2 focus:bg-surface-2 flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] outline-none disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <span className="text-text-muted inline-flex w-4 shrink-0 justify-center">{it.icon}</span>
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {it.badge}
            {it.shortcut && (
              <kbd className="text-text-muted shrink-0 pl-3 font-sans text-[11px]">{it.shortcut}</kbd>
            )}
          </button>
        ),
      )}
    </div>
  )
}

function Caret() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

/** Knopf, der nur ein Menü öffnet. */
export function MenuButton({
  icon,
  label,
  showLabel = true,
  title,
  items,
  align = 'left',
  variant = 'ghost',
  badge,
  caret = true,
}: {
  icon?: ReactNode
  label: string
  showLabel?: boolean
  title?: string
  items: MenuEntry[]
  align?: 'left' | 'right'
  variant?: 'ghost' | 'accent'
  badge?: ReactNode
  caret?: boolean
}) {
  const { open, setOpen, wrapRef, triggerRef, close } = useMenu()
  const menuId = useId()
  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={showLabel ? undefined : label}
        title={title ?? label}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault()
            setOpen(true)
          }
        }}
        className={variant === 'accent' ? accentBtn : ghostBtn}
      >
        {icon && (
          <span className={variant === 'accent' ? 'inline-flex' : 'text-text-muted inline-flex'}>{icon}</span>
        )}
        {showLabel && <span>{label}</span>}
        {badge}
        {caret && (
          <span className={variant === 'accent' ? 'inline-flex' : 'text-text-muted inline-flex'}>
            <Caret />
          </span>
        )}
      </button>
      {open && <MenuPopover items={items} align={align} label={label} menuId={menuId} onClose={close} />}
    </div>
  )
}

/**
 * Geteilter Knopf: links der häufigste Befehl der Gruppe, rechts ▾ mit dem Menü
 * der ganzen Gruppe.
 */
export function SplitButton({
  icon,
  label,
  showLabel = true,
  title,
  onClick,
  badge,
  menuLabel,
  items,
  align = 'left',
  variant = 'ghost',
}: {
  icon: ReactNode
  label: string
  showLabel?: boolean
  title?: string
  onClick: () => void
  badge?: ReactNode
  /** Name des Menüs (Tooltip und Vorlesen des ▾). */
  menuLabel: string
  items: MenuEntry[]
  align?: 'left' | 'right'
  variant?: 'ghost' | 'accent'
}) {
  const { open, setOpen, wrapRef, triggerRef, close } = useMenu()
  const menuId = useId()
  const base = variant === 'accent' ? accentBtn : ghostBtn
  return (
    <div ref={wrapRef} className="relative flex shrink-0 items-center">
      <button
        type="button"
        onClick={onClick}
        aria-label={showLabel ? undefined : label}
        title={title ?? label}
        className={`${base} rounded-r-none pr-1.5`}
      >
        <span className={variant === 'accent' ? 'inline-flex' : 'text-text-muted inline-flex'}>{icon}</span>
        {showLabel && <span>{label}</span>}
        {badge}
      </button>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={menuLabel}
        title={menuLabel}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault()
            setOpen(true)
          }
        }}
        className={`${base} rounded-l-none px-1`}
      >
        <span className={variant === 'accent' ? 'inline-flex' : 'text-text-muted inline-flex'}>
          <Caret />
        </span>
      </button>
      {open && <MenuPopover items={items} align={align} label={menuLabel} menuId={menuId} onClose={close} />}
    </div>
  )
}

/** Dünner senkrechter Trenner zwischen Gruppen. */
export function ToolbarDivider() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-[color:var(--color-border)]" />
}
