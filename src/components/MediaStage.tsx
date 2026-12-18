import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from 'react'
import { fitSize } from '@/lib/fitSize'
import type { Annotation, AnnotationColor } from '@/lib/types'
import { AnnotationLayer, type TextEditing, type ToolKind } from './AnnotationLayer'

// Zoom-Grenzen + Schritt pro Rad-Rasterung (nicht endlos rein/raus).
const MAX_ZOOM = 4
const ZOOM_STEP = 1.2
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Von außen auslösbare Bühnen-Aktionen. */
export interface MediaStageHandle {
  /**
   * Strg/Cmd+Rad: zoomt zum Cursor und unterdrückt den Seiten-Zoom des Browsers.
   * Liefert false, wenn (noch) kein Bild da ist — dann bleibt das Ereignis unberührt.
   */
  zoomWheel(e: WheelEvent): boolean
}

/** Nur nötig, wenn auf der Bühne gezeichnet werden kann (Lightbox). */
export interface MediaStageEditing {
  drawMode: boolean
  tool: ToolKind
  color: AnnotationColor
  strokeWidth: number
  selectedIds: string[]
  onSelect: (id: string | null) => void
  onCreate: (a: Annotation) => void
  /** Text-Markierungen setzen, bearbeiten, verschieben. */
  text?: TextEditing
  /** Klick auf eine Markierung außerhalb des Zeichen-Modus (#47). */
  onActivate?: (id: string) => void
}

/**
 * Bildbühne: ein Bild mit Markierungs-Overlay, Zoom (über `zoomWheel`),
 * Verschieben bei Zoom und Doppelklick zurück auf 100 %. Optional mit Zeichnen
 * (`editing`). Genutzt von der Lightbox (mit Zeichnen) und dem Übungsmodus
 * (nur Ansehen).
 *
 * Layout: Die Bühne ist ein absolut positionierter Wrapper (Klasse vom
 * Aufrufer), der Bild und Overlay im selben Grid-Feld stapelt; der Elternknoten
 * ist die sichtbare Fläche, an der der Verschiebe-Versatz begrenzt wird.
 *
 * grid-template-rows/-cols: minmax(0,1fr) — KRITISCH für hohe Bilder: ein
 * auto-Track würde sich an der intrinsischen Bildhöhe bemessen und max-height
 * ignorieren (zirkulär), das Bild liefe unten aus der Bühne. Der 1fr-Track ist
 * an die definite Bühnenhöhe gebunden → max-h/max-w-full greifen, das Bild
 * passt vollständig hinein, Bild und SVG schrumpfen aspektgetreu auf dieselbe
 * Box (Overlay bleibt deckungsgleich).
 *
 * Einpassen: Sobald die natürlichen Maße bekannt sind, bekommt das Bild die
 * eingepasste Größe ausdrücklich (fitSize) — kleine Bilder werden also auch
 * hochskaliert; Zoom 100 % = eingepasst. Das Overlay folgt der Bildbox.
 *
 * Zoom/Verschieben gehen bei jedem Wechsel von `resetKey` (z. B. Fall-ID)
 * zurück auf 100 %.
 */
export function MediaStage({
  src,
  alt,
  resetKey,
  annotations,
  annotationsVisible,
  indices,
  editing,
  className = 'absolute inset-y-0 inset-x-16',
  panEnabled = true,
  keepSizeWhileLoading = false,
  ref,
}: {
  src: string | null
  alt: string
  resetKey: string
  annotations: Annotation[]
  annotationsVisible: boolean
  indices: Map<string, number | null>
  editing?: MediaStageEditing
  className?: string
  /** Verschieben bei Zoom erlaubt (Stapel: nur mit dem Werkzeug „Verschieben“). */
  panEnabled?: boolean
  /**
   * Beim Bildwechsel die bisherigen Maße behalten, bis das neue Bild geladen
   * ist (Stapel: alle Schichten gleich groß → Markierungen flackern nicht).
   */
  keepSizeWhileLoading?: boolean
  ref?: Ref<MediaStageHandle>
}) {
  const drawMode = editing?.drawMode ?? false
  // Zoom/Pan-Zustand. State rendert das Transform, transformRef hält denselben
  // Wert für Event-Handler bereit (kein Stale-Closure).
  const [transform, setTransform] = useState({ scale: 1, tx: 0, ty: 0 })
  const transformRef = useRef(transform)
  transformRef.current = transform
  const wrapperRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const dragRef = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  // Natürliche Bildmaße aus onLoad — die SVG-viewBox braucht sie (AnnotationLayer).
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null)

  // Pan-Versatz so begrenzen, dass das Bild den sichtbaren Bereich nicht ins
  // Leere verlässt: max. Versatz = halber Überhang über die Fläche.
  const clampOffset = useCallback((tx: number, ty: number, scale: number) => {
    const img = imgRef.current
    const area = wrapperRef.current?.parentElement
    if (!img || !area) return { tx, ty }
    const ir = img.getBoundingClientRect()
    const ar = area.getBoundingClientRect()
    const renderedScale = transformRef.current.scale || 1
    const baseW = ir.width / renderedScale
    const baseH = ir.height / renderedScale
    const ovX = Math.max(0, (baseW * scale - ar.width) / 2)
    const ovY = Math.max(0, (baseH * scale - ar.height) / 2)
    return { tx: clamp(tx, -ovX, ovX), ty: clamp(ty, -ovY, ovY) }
  }, [])

  useEffect(() => {
    setTransform({ scale: 1, tx: 0, ty: 0 })
  }, [resetKey])

  // Natürliche Maße robust pro Bild: ein bereits gecachtes Bild feuert oft KEIN
  // erneutes onLoad — dann ist `complete` schon true und wir lesen direkt.
  useEffect(() => {
    const el = imgRef.current
    if (el?.complete && el.naturalWidth) setNaturalSize({ w: el.naturalWidth, h: el.naturalHeight })
    else if (!keepSizeWhileLoading) setNaturalSize(null)
  }, [src, keepSizeWhileLoading])

  // Größe der Bühne (Layout-Box, vom Zoom-Transform unberührt) fürs Einpassen.
  const [stageSize, setStageSize] = useState<{ w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const el = wrapperRef.current
    if (!el) return
    const apply = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      setStageSize((prev) => (prev && prev.w === w && prev.h === h ? prev : w > 0 && h > 0 ? { w, h } : null))
    }
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const fit = naturalSize && stageSize ? fitSize(naturalSize, stageSize) : null

  // Dargestellte Größe des Bildes (Layout-Box, vom Zoom-Transform unberührt).
  // Das Overlay liegt EXAKT auf dieser Box: gleiches Seitenverhältnis, keine
  // verzerrten Pfeilspitzen, 0..1-Koordinaten beziehen sich wirklich aufs Bild.
  const [imgBox, setImgBox] = useState<{ w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const el = imgRef.current
    if (!el || !naturalSize) {
      setImgBox(null)
      return
    }
    const apply = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      setImgBox((prev) =>
        w > 0 && h > 0 ? (prev && prev.w === w && prev.h === h ? prev : { w, h }) : null,
      )
    }
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(el)
    return () => ro.disconnect()
  }, [src, naturalSize])

  useImperativeHandle(
    ref,
    () => ({
      zoomWheel(e: WheelEvent) {
        const img = imgRef.current
        if (!img) return false
        e.preventDefault() // Browser-Seiten-Zoom unterdrücken
        const cur = transformRef.current
        const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP
        const newScale = clamp(cur.scale * factor, 1, MAX_ZOOM)
        if (newScale === cur.scale) return true
        // Zoom zum Cursor: der Punkt unter der Maus bleibt stehen.
        const ir = img.getBoundingClientRect()
        const vx = e.clientX - (ir.left + ir.width / 2)
        const vy = e.clientY - (ir.top + ir.height / 2)
        const r = newScale / cur.scale
        let tx = cur.tx + (1 - r) * vx
        let ty = cur.ty + (1 - r) * vy
        if (newScale === 1) {
          tx = 0
          ty = 0
        }
        const cl = clampOffset(tx, ty, newScale)
        setTransform({ scale: newScale, tx: cl.tx, ty: cl.ty })
        return true
      },
    }),
    [clampOffset],
  )

  // Verschieben ist im Zeichen-Modus AUS, außer beim Auswahl/Bewegen-Werkzeug.
  const panAllowed = panEnabled && (!drawMode || editing?.tool === 'select')
  const zoomed = transform.scale > 1

  // Bild im gezoomten Zustand mit der Maus verschieben. PointerCapture hält den
  // Drag auch außerhalb des Bildes; bei 100 % bzw. ohne Pan-Erlaubnis aus.
  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!panAllowed || transformRef.current.scale <= 1) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      tx: transformRef.current.tx,
      ty: transformRef.current.ty,
    }
    setDragging(true)
  }
  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current
    if (!d) return
    const cl = clampOffset(d.tx + (e.clientX - d.x), d.ty + (e.clientY - d.y), transformRef.current.scale)
    setTransform((t) => ({ ...t, tx: cl.tx, ty: cl.ty }))
  }
  function onPointerUp() {
    if (!dragRef.current) return
    dragRef.current = null
    setDragging(false)
  }

  return (
    <div
      ref={wrapperRef}
      data-lb-backdrop
      className={`${className} grid [grid-template-columns:minmax(0,1fr)] [grid-template-rows:minmax(0,1fr)] place-items-center`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={() => !drawMode && setTransform({ scale: 1, tx: 0, ty: 0 })}
      style={{
        transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`,
        cursor: panAllowed && zoomed ? (dragging ? 'grabbing' : 'grab') : 'default',
        transition: dragging ? 'none' : 'transform 80ms ease-out',
        willChange: 'transform',
        touchAction: 'none',
      }}
    >
      <img
        ref={imgRef}
        src={src ?? undefined}
        alt={alt}
        draggable={false}
        onLoad={(e) => {
          const w = e.currentTarget.naturalWidth
          const h = e.currentTarget.naturalHeight
          setNaturalSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }))
        }}
        style={fit ? { width: fit.w, height: fit.h } : undefined}
        className="col-start-1 row-start-1 block max-h-full max-w-full object-contain select-none"
      />
      {naturalSize && imgBox && (
        <AnnotationLayer
          className="col-start-1 row-start-1"
          annotations={annotations}
          visible={annotationsVisible}
          naturalW={naturalSize.w}
          naturalH={naturalSize.h}
          boxW={imgBox.w}
          boxH={imgBox.h}
          zoomScale={transform.scale}
          drawMode={drawMode}
          tool={editing?.tool ?? 'select'}
          color={editing?.color ?? 'red'}
          strokeWidth={editing?.strokeWidth ?? 0}
          selectedIds={editing?.selectedIds ?? NO_IDS}
          indices={indices}
          onSelect={editing?.onSelect ?? noop}
          onCreate={editing?.onCreate ?? noop}
          text={editing?.text}
          onActivate={editing?.onActivate}
        />
      )}
    </div>
  )
}

const NO_IDS: string[] = []
const noop = () => {}
