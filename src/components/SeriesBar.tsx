import type { MediaItem } from '@/lib/types'
import { isStack, itemCoverHash } from '@/lib/caseMedia'
import { useMediaUrl } from '@/hooks/useMediaUrl'
import { useT } from '@/i18n/useT'

/**
 * Serienleiste (#41): ein Fall mit mehreren Serien (Stapel, Einzelbilder,
 * Videos) zeigt links je Serie ein Vorschaubild mit Name und Schichtzahl.
 * Klick oder Bild↑/Bild↓ wechselt die Serie. Nur bei mehr als einer Serie.
 */
export function SeriesBar({
  items,
  active,
  onSelect,
  className = '',
}: {
  items: MediaItem[]
  active: number
  onSelect: (index: number) => void
  className?: string
}) {
  const t = useT()
  return (
    <div
      data-scrollable
      role="listbox"
      aria-label={t('stack.seriesBar')}
      title={t('stack.seriesBarTitle')}
      className={`flex flex-col gap-2 overflow-y-auto ${className}`}
    >
      {items.map((it, i) => (
        <SeriesThumb key={it.id} item={it} index={i} active={i === active} onSelect={() => onSelect(i)} />
      ))}
    </div>
  )
}

function SeriesThumb({
  item,
  index,
  active,
  onSelect,
}: {
  item: MediaItem
  index: number
  active: boolean
  onSelect: () => void
}) {
  const t = useT()
  const url = useMediaUrl(itemCoverHash(item))
  const kindLabel = isStack(item)
    ? t('stack.badge', { n: item.slices.length })
    : item.kind === 'image'
      ? t('stack.seriesImage')
      : t('stack.seriesVideo')
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      onClick={onSelect}
      className={[
        'flex w-full shrink-0 flex-col overflow-hidden rounded-[var(--radius-card)] border-2 text-left transition-colors',
        active ? 'border-accent' : 'border-border hover:border-text-muted',
      ].join(' ')}
    >
      <div className="relative aspect-square w-full bg-black">
        {url && <img src={url} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />}
        {item.kind !== 'image' && !isStack(item) && (
          <span className="absolute inset-0 flex items-center justify-center text-lg text-white/80">▶</span>
        )}
      </div>
      <div className="bg-surface-2 px-1.5 py-1">
        <div className="text-text truncate text-[11px] font-medium">
          {item.label || t('stack.seriesN', { n: index + 1 })}
        </div>
        <div className="text-text-muted truncate text-[10px]">{kindLabel}</div>
      </div>
    </button>
  )
}
