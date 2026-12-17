import { useT } from '@/i18n/useT'
import type { StackTool } from './StackStage'

const base =
  'inline-flex shrink-0 items-center gap-1.5 border px-2.5 py-1.5 text-[13px] transition-colors'
const on = 'bg-accent border-accent text-white'
const off = 'bg-surface-2 border-border text-text hover:border-accent'

/**
 * Bedienelemente für Stapel in Vollbild-Ansichten: Werkzeug „Blättern“ (B) /
 * „Verschieben“ (V) und — in Großansicht und Diashow — der Schalter „Stapel
 * durchblättern“ (S), der das Mausrad bei Stapeln aufs Blättern umstellt.
 */
export function StackTools({
  tool,
  onTool,
  wheel,
}: {
  /** Werkzeug (fehlt = nicht anzeigen, z. B. wenn die aktuelle Serie kein Stapel ist). */
  tool?: StackTool
  onTool?: (tool: StackTool) => void
  /** Schalter „Stapel durchblättern“ (fehlt in der Übung: dort blättert das Rad immer). */
  wheel?: { on: boolean; onToggle: () => void }
}) {
  const t = useT()
  return (
    <div className="flex items-center gap-2">
      {wheel && (
        <button
          type="button"
          onClick={wheel.onToggle}
          aria-pressed={wheel.on}
          title={t('stack.wheelTitle')}
          className={[base, 'rounded-[var(--radius-card)]', wheel.on ? on : off].join(' ')}
        >
          <StackIcon />
          <span className="hidden md:inline">{t('stack.wheel')}</span>
        </button>
      )}
      {tool && onTool && (
      <div className="flex" role="group" aria-label={t('stack.tools')}>
        <button
          type="button"
          onClick={() => onTool('scroll')}
          aria-pressed={tool === 'scroll'}
          title={t('stack.toolScrollTitle')}
          className={[base, 'rounded-l-[var(--radius-card)]', tool === 'scroll' ? on : off].join(' ')}
        >
          ↕<span className="hidden lg:inline">{t('stack.toolScroll')}</span>
        </button>
        <button
          type="button"
          onClick={() => onTool('pan')}
          aria-pressed={tool === 'pan'}
          title={t('stack.toolPanTitle')}
          className={[base, '-ml-px rounded-r-[var(--radius-card)]', tool === 'pan' ? on : off].join(' ')}
        >
          ✥<span className="hidden lg:inline">{t('stack.toolPan')}</span>
        </button>
      </div>
      )}
    </div>
  )
}

export function StackIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
      <rect x="4.5" y="1.5" width="10" height="10" rx="1" />
      <path d="M2.5 4v9.5a1 1 0 0 0 1 1H12" />
    </svg>
  )
}

/** Stapel-Abzeichen (unten Mitte): Schichtzahl des ersten Stapels, bei mehreren Serien deren Zahl. */
export function StackBadge({ slices, series }: { slices: number; series: number }) {
  const t = useT()
  const text = series > 1 ? t('stack.badgeSeries', { n: series }) : t('stack.badge', { n: slices })
  return (
    <span
      className="pointer-events-none absolute bottom-1.5 left-1/2 flex h-5 -translate-x-1/2 items-center gap-1 rounded-full bg-black/60 px-2 text-[11px] whitespace-nowrap text-white tabular-nums ring-1 ring-white/70"
      title={text}
    >
      <StackIcon size={11} />
      {series > 1 ? series : slices}
    </span>
  )
}
