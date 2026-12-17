import { useRef, useState } from 'react'
import {
  moveRect,
  rectFromPoints,
  resizeRect,
  toPixelRect,
  type CropRect,
  type Handle,
} from '@/lib/stack/crop'
import { useT } from '@/i18n/useT'

const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

const handlePos: Record<Handle, string> = {
  nw: 'left-0 top-0 cursor-nwse-resize',
  n: 'left-1/2 top-0 cursor-ns-resize',
  ne: 'left-full top-0 cursor-nesw-resize',
  e: 'left-full top-1/2 cursor-ew-resize',
  se: 'left-full top-full cursor-nwse-resize',
  s: 'left-1/2 top-full cursor-ns-resize',
  sw: 'left-0 top-full cursor-nesw-resize',
  w: 'left-0 top-1/2 cursor-ew-resize',
}

type Drag =
  | { kind: 'new'; ax: number; ay: number }
  | { kind: 'move'; sx: number; sy: number; start: CropRect }
  | { kind: 'resize'; handle: Handle }

/**
 * Zuschnitt (#41): Rechteck über dem Bild aufziehen, verschieben und an acht
 * Anfassern ändern. Außerhalb abgedunkelt. Koordinaten relativ (0..1), damit
 * derselbe Ausschnitt für alle Schichten eines Stapels gilt.
 */
export function CropEditor({
  url,
  width,
  height,
  rect,
  onChange,
  maxHeight = 420,
}: {
  /** Vorschau (Original nur im Speicher, nie abgelegt). */
  url: string | null
  width: number
  height: number
  rect: CropRect
  onChange: (rect: CropRect) => void
  maxHeight?: number
}) {
  const t = useT()
  const boxRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)

  const point = (e: React.PointerEvent) => {
    const r = boxRef.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }

  const onDown = (e: React.PointerEvent, d: Drag | 'auto') => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    boxRef.current?.setPointerCapture(e.pointerId)
    const p = point(e)
    setDrag(d === 'auto' ? { kind: 'new', ax: p.x, ay: p.y } : d)
  }
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return
    const p = point(e)
    if (drag.kind === 'new') {
      const next = rectFromPoints(drag.ax, drag.ay, p.x, p.y)
      if (next) onChange(next)
    } else if (drag.kind === 'move') {
      onChange(moveRect(drag.start, p.x - drag.sx, p.y - drag.sy))
    } else {
      onChange(resizeRect(rect, drag.handle, p.x, p.y))
    }
  }
  const onUp = () => setDrag(null)

  const px = toPixelRect(rect, width, height)
  const aspect = width > 0 && height > 0 ? width / height : 1

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        ref={boxRef}
        onPointerDown={(e) => onDown(e, 'auto')}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="relative cursor-crosshair touch-none overflow-hidden bg-black select-none"
        style={{
          aspectRatio: `${aspect}`,
          width: `min(100%, ${Math.round(maxHeight * aspect)}px)`,
        }}
        role="application"
        aria-label={t('crop.label')}
      >
        {url && (
          <img
            src={url}
            alt=""
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
        )}
        <div
          onPointerDown={(e) => {
            const p = point(e)
            onDown(e, { kind: 'move', sx: p.x, sy: p.y, start: rect })
          }}
          className="absolute cursor-move border-2 border-white"
          style={{
            left: `${rect.x * 100}%`,
            top: `${rect.y * 100}%`,
            width: `${rect.w * 100}%`,
            height: `${rect.h * 100}%`,
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.6)',
          }}
        >
          {HANDLES.map((h) => (
            <span
              key={h}
              onPointerDown={(e) => onDown(e, { kind: 'resize', handle: h })}
              className={`bg-accent absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-sm ring-1 ring-white ${handlePos[h]}`}
            />
          ))}
        </div>
      </div>
      <div className="text-text-muted text-[12px] tabular-nums">
        {t('crop.size', { w: px.w, h: px.h, ow: width, oh: height })}
      </div>
    </div>
  )
}
