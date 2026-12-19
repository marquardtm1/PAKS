import { useEffect, useRef, useState } from 'react'
import type { MediaItem } from '@/lib/types'
import { coverSliceIndex } from '@/lib/caseMedia'
import { useStackUrls } from '@/hooks/useStackUrls'
import { WheelStepper, stackKey, applySliceNav } from '@/lib/stack/navigation'
import { useT } from '@/i18n/useT'

/**
 * Stapel eingebettet in einen scrollenden Bereich (Formular): Blättern erst nach
 * einem Klick hinein (wie bei Radiopaedia). Verlässt die Maus den Stapel oder
 * geht der Fokus weg, scrollt das Rad wieder die Seite.
 */
export function StackPreview({
  item,
  className = 'h-[160px] w-[160px]',
}: {
  item: MediaItem
  className?: string
}) {
  const t = useT()
  const slices = item.slices ?? []
  const count = slices.length
  const [slice, setSlice] = useState(() => coverSliceIndex(item))
  const [active, setActive] = useState(false)
  const url = useStackUrls(
    slices.map((s) => s.media),
    Math.min(slice, Math.max(0, count - 1)),
  )
  const ref = useRef<HTMLDivElement>(null)
  const stepper = useRef(new WheelStepper())

  useEffect(() => {
    const el = ref.current
    if (!el || !active) return
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return
      e.preventDefault()
      const steps = stepper.current.push(e.deltaY, e.deltaMode)
      if (steps) setSlice((s) => Math.min(count - 1, Math.max(0, s + steps)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [active, count])

  return (
    <div
      ref={ref}
      tabIndex={0}
      role="slider"
      aria-label={t('stack.sliderLabel')}
      aria-valuemin={1}
      aria-valuemax={count}
      aria-valuenow={slice + 1}
      onClick={() => {
        setActive(true)
        ref.current?.focus()
      }}
      onMouseLeave={() => setActive(false)}
      onBlur={() => setActive(false)}
      onKeyDown={(e) => {
        const nav = stackKey(e.nativeEvent)
        if (!nav || nav.kind === 'series') return
        e.preventDefault()
        e.stopPropagation()
        setActive(true)
        setSlice((s) => applySliceNav(nav, s, count))
      }}
      className={[
        'relative shrink-0 overflow-hidden rounded-[var(--radius-card)] bg-black outline-none',
        active ? 'ring-accent ring-2' : 'ring-border ring-1',
        className,
      ].join(' ')}
      title={active ? t('stack.previewActive') : t('stack.previewClick')}
    >
      {url && (
        <img
          src={url}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full object-contain select-none"
        />
      )}
      <span className="absolute right-1 bottom-1 rounded bg-black/65 px-1.5 text-[11px] text-white tabular-nums">
        {t('stack.counter', { n: slice + 1, total: count })}
      </span>
      {!active && (
        <span className="absolute inset-x-0 top-1 text-center text-[10px] text-white/80">
          {t('stack.previewClickShort')}
        </span>
      )}
    </div>
  )
}
