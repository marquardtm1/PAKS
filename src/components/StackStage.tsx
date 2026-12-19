import { useRef, useState, type Ref } from 'react'
import type { Annotation, MediaItem } from '@/lib/types'
import { clampSlice, isStack, sliceMarks, type SliceMark } from '@/lib/caseMedia'
import { colorHex, swatchEdge } from '@/lib/annotations'
import { pixelsPerSlice, sliceFromRatio } from '@/lib/stack/navigation'
import { useStackUrls } from '@/hooks/useStackUrls'
import { useT } from '@/i18n/useT'
import { MediaStage, type MediaStageEditing, type MediaStageHandle } from './MediaStage'

/** Werkzeug fürs Ziehen auf der Bühne: Schichten blättern oder (bei Zoom) verschieben. */
export type StackTool = 'scroll' | 'pan'

/**
 * Bühne für einen Stapel (#41): zeigt die aktuelle Schicht samt ihren
 * Markierungen, blättert per Ziehen (Werkzeug „Blättern“) und Schieberegler,
 * zeigt „12 / 48“. Mausrad und Tasten behandelt der Aufrufer (Großansicht,
 * Übung, Diashow, Formular) — dort entscheidet sich, ob das Rad blättert oder
 * den Fall wechselt. Zoom (Strg+Rad) und Verschieben liefert MediaStage; der
 * Zoom bleibt beim Blättern erhalten (resetKey = Serie, nicht Schicht).
 */
export function StackStage({
  item,
  slice,
  onSliceChange,
  tool,
  alt,
  resetKey,
  annotations,
  annotationsVisible,
  indices,
  editing,
  className,
  compact = false,
  sliderClassName,
  ref,
}: {
  item: MediaItem
  slice: number
  onSliceChange: (slice: number) => void
  tool: StackTool
  alt: string
  resetKey: string
  annotations: Annotation[]
  annotationsVisible: boolean
  indices: Map<string, number | null>
  editing?: MediaStageEditing
  className?: string
  /** Eingebettet (Formular): kleinere Anzeige, kein Regler-Abstand. */
  compact?: boolean
  /** Lage des Schiebereglers (absolut im Bühnenbereich), sonst Vorgabe. */
  sliderClassName?: string
  ref?: Ref<MediaStageHandle>
}) {
  const t = useT()
  const slices = isStack(item) ? item.slices : []
  const count = slices.length
  const current = clampSlice(item, slice)
  const hashes = slices.map((s) => s.media)
  const src = useStackUrls(hashes, current)
  // Marken nur, wenn Markierungen gezeigt werden (Übung: erst nach dem Aufdecken).
  const marks = annotationsVisible ? sliceMarks(item) : []

  // Ziehen mit „Blättern“: senkrecht, ganzer Stapel ≈ Bühnenhöhe.
  const rootRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ y: number; start: number; moved: boolean } | null>(null)
  const suppressClick = useRef(false)
  const [dragging, setDragging] = useState(false)
  const scrollDrag = tool === 'scroll' && !editing?.drawMode && count > 1

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!scrollDrag || e.button !== 0) return
    if ((e.target as HTMLElement).closest('[data-stack-slider]')) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { y: e.clientY, start: current, moved: false }
    setDragging(true)
  }
  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current
    if (!d) return
    const height = rootRef.current?.clientHeight ?? 600
    const dy = e.clientY - d.y
    if (Math.abs(dy) > 3) d.moved = true
    const next = Math.min(count - 1, Math.max(0, d.start + Math.round(dy / pixelsPerSlice(height, count))))
    if (next !== current) onSliceChange(next)
  }
  function onPointerUp() {
    const d = dragRef.current
    if (!d) return
    suppressClick.current = d.moved
    dragRef.current = null
    setDragging(false)
  }

  return (
    <div
      ref={rootRef}
      data-lb-backdrop
      className="absolute inset-0"
      onPointerDownCapture={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      // Ein Zieh-Ende ist kein Klick (sonst schlösse die Großansicht beim Leerklick).
      onClickCapture={(e) => {
        if (suppressClick.current) {
          suppressClick.current = false
          e.stopPropagation()
          e.preventDefault()
        }
      }}
      style={{ cursor: scrollDrag ? (dragging ? 'ns-resize' : 'row-resize') : undefined }}
    >
      <MediaStage
        ref={ref}
        src={src}
        alt={alt}
        resetKey={resetKey}
        annotations={annotations}
        annotationsVisible={annotationsVisible}
        indices={indices}
        editing={editing}
        className={className}
        panEnabled={tool === 'pan' || !!editing?.drawMode}
        keepSizeWhileLoading
      />
      {count > 1 && (
        <StackSlider
          count={count}
          value={current}
          marks={marks}
          onChange={onSliceChange}
          compact={compact}
          className={sliderClassName}
          label={t('stack.sliderLabel')}
        />
      )}
      <div
        className={[
          'pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full bg-black/65 px-2.5 py-0.5 text-white tabular-nums',
          compact ? 'bottom-1.5 text-[11px]' : 'bottom-2 text-xs',
        ].join(' ')}
      >
        {item.label ? `${item.label} · ` : ''}
        {t('stack.counter', { n: current + 1, total: count })}
      </div>
    </div>
  )
}

/**
 * Senkrechter Schieberegler (oben = erste Schicht) mit Marken an Schichten,
 * die Markierungen haben — in der Farbe der Markierung (mehrere Farben einer
 * Schicht nebeneinander). Nicht per Tab erreichbar: ↑/↓ blättern ohnehin, ein
 * fokussierter Regler würde sonst doppelt blättern.
 */
export function StackSlider({
  count,
  value,
  marks,
  onChange,
  compact = false,
  className,
  label,
}: {
  count: number
  value: number
  marks: SliceMark[]
  onChange: (slice: number) => void
  compact?: boolean
  className?: string
  label: string
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const active = useRef(false)
  const ratioOf = (i: number) => (count <= 1 ? 0 : i / (count - 1))
  const pick = (clientY: number) => {
    const r = trackRef.current?.getBoundingClientRect()
    if (!r || r.height <= 0) return
    onChange(sliceFromRatio((clientY - r.top) / r.height, count))
  }
  return (
    <div
      data-stack-slider
      role="slider"
      aria-label={label}
      aria-valuemin={1}
      aria-valuemax={count}
      aria-valuenow={value + 1}
      aria-orientation="vertical"
      tabIndex={-1}
      className={[
        'absolute flex w-6 cursor-pointer justify-center',
        className ?? (compact ? 'top-3 right-1 bottom-8' : 'top-[8%] right-3 bottom-[12%]'),
      ].join(' ')}
      onPointerDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
        e.currentTarget.setPointerCapture(e.pointerId)
        active.current = true
        pick(e.clientY)
      }}
      onPointerMove={(e) => active.current && pick(e.clientY)}
      onPointerUp={() => (active.current = false)}
      onPointerCancel={() => (active.current = false)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div ref={trackRef} className="relative h-full w-1 rounded-full bg-white/25">
        {marks.map((m) => (
          <span
            key={m.slice}
            className="absolute left-1/2 flex h-[3px] -translate-x-1/2 -translate-y-1/2 gap-px"
            style={{ top: `${ratioOf(m.slice) * 100}%` }}
          >
            {m.colors.map((c) => (
              <span
                key={c}
                className="h-full rounded-[1px] shadow-[0_0_0_1px_rgba(0,0,0,0.55)]"
                style={{
                  width: m.colors.length > 1 ? 6 : 12,
                  background: colorHex(c),
                  boxShadow: swatchEdge(c) ? `0 0 0 1px ${swatchEdge(c)}` : undefined,
                }}
              />
            ))}
          </span>
        ))}
        <span
          className="bg-accent absolute left-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white/80"
          style={{ top: `${ratioOf(value) * 100}%` }}
        />
      </div>
    </div>
  )
}
