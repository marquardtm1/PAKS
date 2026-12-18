import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Annotation, AnnotationColor } from '@/lib/types'
import { uid } from '@/lib/id'
import { useT } from '@/i18n/useT'
import {
  annotationAnchor,
  buildAnnotation,
  clamp01,
  arrowHeadPoints,
  colorHex,
  contourColor,
  contrastInk,
  swatchEdge,
  resolveStrokePx,
  resolveTextSize,
  CONTOUR_PX,
} from '@/lib/annotations'

/** Zeichen-Werkzeuge (legen eine Form an). `text` setzt per Klick einen Text. */
export type AnnotationTool = 'arrow' | 'circle' | 'rect' | 'text'

/** Ein gerade getippter bzw. bearbeiteter Text (Eingabefeld am Ort im Bild). */
export interface TextEdit {
  id: string
  x: number
  y: number
  /** Schrifthöhe als Anteil der langen Bildkante. */
  size: number
  color: AnnotationColor
  value: string
}

/** Bearbeiten von Text-Markierungen (nur Großansicht im Zeichen-Modus). */
export interface TextEditing {
  edit: TextEdit | null
  onPlace: (p: { x: number; y: number }) => void
  onEdit: (id: string) => void
  onChange: (value: string) => void
  onCommit: () => void
  onCancel: () => void
  /** Text verschieben (Versatz 0..1, ein Rückgängig-Schritt beim Loslassen). */
  onMove: (id: string, dx: number, dy: number) => void
}

/**
 * Lesbarkeit von Text auf jedem Bildinhalt: dunkle Kontur um die Buchstaben
 * (`outline`) oder halbtransparenter dunkler Kasten dahinter (`box`).
 */
export const TEXT_BACKDROP: 'outline' | 'box' = 'outline'

/**
 * Aktives Werkzeug im Zeichen-Modus: ein Zeichen-Werkzeug ODER 'select'
 * (Auswahl/Bewegen). Bei 'select' wird NICHT gezeichnet — stattdessen lässt das
 * Overlay Hintergrund-Gesten zu Zoom/Pan durch und Formen bleiben anklickbar.
 */
export type ToolKind = AnnotationTool | 'select'

/**
 * SVG-Overlay über dem Bild: rendert die Annotationen und — im Zeichen-Modus —
 * das Anlegen neuer sowie das Auswählen bestehender Formen.
 *
 * Liegt INNERHALB des transformierten Stage-Wrappers (zoomt/pant also mit dem
 * Bild mit). Die viewBox entspricht den natürlichen Bildmaßen, die Box wird vom
 * Aufrufer EXAKT auf die gemessene Bildgröße gesetzt (boxW/boxH). Dadurch hat
 * das Overlay immer das Seitenverhältnis des Bildes → die Abbildung viewBox→Box
 * ist in x und y gleich (Kreise bleiben rund, Strichstärken gleichmäßig,
 * Pfeilspitzen in jedem Winkel korrekt).
 *
 * WICHTIG: Die Größe NICHT über width/height-Attribute + max-width/max-height
 * bestimmen — feste Maße werden von max-* je Achse unabhängig gekappt, das SVG
 * bekäme ein anderes Seitenverhältnis als das Bild (verzerrte Formen, auf die
 * Bühne statt aufs Bild bezogene Koordinaten).
 *
 * Pointer-Koordinaten werden über das gemessene on-screen-Rect normiert; das
 * spiegelt Zoom/Pan wider, daher funktioniert Zeichnen auf jeder Zoomstufe.
 */
export function AnnotationLayer({
  annotations,
  visible,
  naturalW,
  naturalH,
  boxW,
  boxH,
  zoomScale,
  drawMode,
  tool,
  color,
  strokeWidth,
  selectedIds,
  indices,
  onSelect,
  onCreate,
  text,
  onActivate,
  className,
}: {
  annotations: Annotation[]
  visible: boolean
  naturalW: number
  naturalH: number
  /** Dargestellte Bildgröße in CSS-px (ohne Zoom) — das Overlay wird exakt so groß. */
  boxW: number
  boxH: number
  /** Aktuelle Zoomstufe des Stage-Wrappers — der Strich wird dadurch geteilt,
   *  damit er beim Zoomen optisch konstant bleibt (non-scaling-stroke-Effekt). */
  zoomScale: number
  drawMode: boolean
  tool: ToolKind
  color: AnnotationColor
  /** Ziel-Strichstärke in CSS-px für NEU gezeichnete Formen. */
  strokeWidth: number
  /** IDs der aktuell ausgewählten Formen (Mehrfachauswahl möglich). */
  selectedIds: string[]
  /** Index pro beschrifteter Annotation (id → Nummer|null); Nummer ⇒ Badge im Bild. */
  indices: Map<string, number | null>
  onSelect: (id: string | null) => void
  onCreate: (a: Annotation) => void
  /** Text setzen, bearbeiten, verschieben (fehlt = Texte nur anzeigen). */
  text?: TextEditing
  /**
   * Außerhalb des Zeichen-Modus: Klick ohne Ziehen auf eine Markierung (#47,
   * nur Großansicht). Fehlt = Markierungen sind dort nicht anklickbar.
   */
  onActivate?: (id: string) => void
  /** Wird auf das <svg> gelegt — vom Aufrufer zum Stapeln über dem Bild genutzt. */
  className?: string
}) {
  const svgRef = useRef<SVGSVGElement>(null)
  // #47: Druck auf eine Markierung merken; beim Loslassen ohne nennenswerte
  // Bewegung zählt es als Klick. Am Fenster gelauscht, weil Verschieben bei
  // Zoom bzw. Blättern im Stapel den Zeiger auf die Bühne umlenkt.
  const armed = useRef<{ id: string; x: number; y: number } | null>(null)
  const onActivateRef = useRef(onActivate)
  onActivateRef.current = onActivate
  useEffect(() => {
    const up = (e: PointerEvent) => {
      const a = armed.current
      armed.current = null
      if (a && Math.hypot(e.clientX - a.x, e.clientY - a.y) <= 4) onActivateRef.current?.(a.id)
    }
    const cancel = () => {
      armed.current = null
    }
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    return () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
    }
  }, [])
  // Trefferfläche außerhalb des Zeichen-Modus: Zeiger als Hand, Druck merken,
  // aber nicht abfangen — Verschieben und Blättern laufen weiter.
  const activateProps = (id: string): HitProps | undefined =>
    !drawMode && onActivate
      ? {
          onPointerDown: (e: React.PointerEvent) => {
            if (e.button === 0) armed.current = { id, x: e.clientX, y: e.clientY }
          },
          style: { cursor: 'pointer', pointerEvents: 'visiblePainted' },
          fill: 'none',
        }
      : undefined
  const [draft, setDraft] = useState<{ a: Point; b: Point } | null>(null)
  // Ziehen einer Text-Markierung: Vorschau-Versatz bis zum Loslassen.
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; dx: number; dy: number } | null>(null)
  // Dargestellte (un-gezoomte) lange Kante in CSS-px — daran wird die
  // px-Ziel-Strichstärke angelegt (auflösungsunabhängig); die Zoomstufe wird
  // separat herausgerechnet.
  const displayedLong = Math.max(boxW, boxH)

  if (!naturalW || !naturalH) return null
  // Im Zeichen-Modus immer rendern; sonst nur, wenn der Anzeige-Schalter an ist.
  if (!visible && !drawMode) return null

  // Ziel-px → SVG-Nutzereinheiten: an die dargestellte Größe anlegen und die
  // Zoomstufe herausrechnen. Eingesetzt ergibt die on-screen-Stärke exakt die
  // Ziel-px — konstant über native Auflösung UND Zoom. Die Pfeilspitze wird aus
  // der Strichstärke berechnet → auch sie bleibt optisch konstant.
  const maxNatural = Math.max(naturalW, naturalH)
  const swUser = (px: number) =>
    displayedLong > 0 ? (px * maxNatural) / (displayedLong * (zoomScale || 1)) : 0

  function toNorm(e: React.PointerEvent): Point {
    const r = svgRef.current!.getBoundingClientRect()
    return {
      x: clamp01((e.clientX - r.left) / r.width),
      y: clamp01((e.clientY - r.top) / r.height),
    }
  }

  // Auswahl/Bewegen-Modus: nicht zeichnen, Overlay-Hintergrund durchlässig für
  // Zoom/Pan des Stage-Wrappers (Formen bleiben über ihre Trefferflächen klickbar).
  const selectMode = drawMode && tool === 'select'

  function onBgPointerDown(e: React.PointerEvent) {
    if (!drawMode || selectMode || e.button !== 0) return
    // Auf leere Fläche → neue Form beginnen (Klick auf eine Form wird vom Shape-
    // Handler abgefangen und selektiert stattdessen).
    e.preventDefault()
    onSelect(null)
    const p = toNorm(e)
    if (tool === 'text') {
      // Klick setzt einen Text (Eingabefeld erscheint an der Stelle).
      text?.onPlace(p)
      return
    }
    setDraft({ a: p, b: p })
    svgRef.current?.setPointerCapture(e.pointerId)
  }
  function onBgPointerMove(e: React.PointerEvent) {
    if (!draft) return
    const p = toNorm(e)
    setDraft((d) => (d ? { a: d.a, b: p } : d))
  }
  function onBgPointerUp(e: React.PointerEvent) {
    if (!draft) return
    try {
      svgRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      // Capture kann bereits verloren sein.
    }
    // Im Select-Modus wird nie ein Draft begonnen → tool ist hier ein Zeichen-Tool.
    const built =
      tool === 'select' || tool === 'text'
        ? null
        : buildAnnotation(tool, color, strokeWidth, uid(), draft.a, draft.b)
    setDraft(null)
    if (built) onCreate(built)
  }

  const draftAnn =
    draft && tool !== 'select' && tool !== 'text'
      ? draftToAnnotation(draft, tool, color, strokeWidth)
      : null

  // Text-Markierung ziehen: Versatz in Bild-Anteilen (0..1) über das gemessene Rect.
  const textDrag = {
    start: (id: string, e: React.PointerEvent) => {
      if (!text || e.button !== 0) return
      e.stopPropagation()
      onSelect(id)
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      setDrag({ id, x: e.clientX, y: e.clientY, dx: 0, dy: 0 })
    },
    move: (e: React.PointerEvent) => {
      if (!drag) return
      const r = svgRef.current!.getBoundingClientRect()
      setDrag({ ...drag, dx: (e.clientX - drag.x) / r.width, dy: (e.clientY - drag.y) / r.height })
    },
    end: () => {
      if (!drag) return
      setDrag(null)
      // Kleine Bewegungen sind ein Klick (Auswahl), kein Verschieben.
      const r = svgRef.current?.getBoundingClientRect()
      const px = r ? Math.hypot(drag.dx * r.width, drag.dy * r.height) : 0
      if (px > 3) text?.onMove(drag.id, drag.dx, drag.dy)
    },
  }
  const long = Math.max(naturalW, naturalH)
  const edit = text?.edit ?? null

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${naturalW} ${naturalH}`}
      preserveAspectRatio="none"
      className={className}
      style={{
        width: boxW,
        height: boxH,
        // Select-Modus: Overlay durchlässig → Hintergrund-Gesten (Pan) fallen auf
        // den Stage-Wrapper durch; Form-Trefferflächen re-aktivieren sich selbst.
        pointerEvents: drawMode && !selectMode ? 'auto' : 'none',
        cursor: selectMode ? 'default' : drawMode ? (tool === 'text' ? 'text' : 'crosshair') : 'default',
        touchAction: 'none',
        // Verborgen-Zustand: ausblenden, aber im Zeichen-Modus gedimmt zeigen
        // (Layer rendert dann weiter, siehe Render-Guard oben).
        opacity: visible ? 1 : drawMode ? 1 : 0,
      }}
      onPointerDown={onBgPointerDown}
      onPointerMove={onBgPointerMove}
      onPointerUp={onBgPointerUp}
      onPointerCancel={onBgPointerUp}
    >
      {/* Verborgen-aber-im-Zeichen-Modus: gedimmt zeigen, damit man weiß, wo schon
          markiert ist, ohne den „verborgen"-Zustand zu verlieren. */}
      <g opacity={!visible && drawMode ? 0.35 : 1}>
        {annotations.map((a) =>
          a.type === 'text' ? (
            // Während der Bearbeitung steht dort das Eingabefeld.
            edit?.id === a.id ? null : (
              <TextShape
                key={a.id}
                ann={drag?.id === a.id ? { ...a, x: a.x + drag.dx, y: a.y + drag.dy } : a}
                w={naturalW}
                h={naturalH}
                long={long}
                halo={swUser(1.5)}
                contour={swUser(CONTOUR_PX)}
                selected={selectedIds.includes(a.id)}
                interactive={drawMode && !!text}
                activate={activateProps(a.id)}
                onPointerDown={(e) => textDrag.start(a.id, e)}
                onPointerMove={textDrag.move}
                onPointerUp={textDrag.end}
                onDoubleClick={() => text?.onEdit(a.id)}
              />
            )
          ) : (
            <Shape
              key={a.id}
              ann={a}
              w={naturalW}
              h={naturalH}
              sw={swUser(resolveStrokePx(a.strokeWidth))}
              contour={swUser(CONTOUR_PX)}
              selected={selectedIds.includes(a.id)}
              interactive={drawMode}
              activate={activateProps(a.id)}
              onSelect={onSelect}
            />
          ),
        )}
        {/* Nummern-Badges: nur für indizierte (beschriftete) Annotationen — also
            ab der 2. gleichen Form+Farbe. Bildschirm-konstant über swUser. */}
        {annotations.map((a) => {
          const n = indices.get(a.id)
          if (typeof n !== 'number') return null
          return (
            <IndexBadge
              key={`badge-${a.id}`}
              ann={a}
              w={naturalW}
              h={naturalH}
              r={swUser(8)}
              fontSize={swUser(11)}
              n={n}
            />
          )
        })}
      </g>

      {edit && text && (
        <TextInput edit={edit} w={naturalW} h={naturalH} long={long} text={text} />
      )}

      {draftAnn && (
        <Shape
          ann={draftAnn}
          w={naturalW}
          h={naturalH}
          sw={swUser(resolveStrokePx(draftAnn.strokeWidth))}
          contour={swUser(CONTOUR_PX)}
          selected={false}
          interactive={false}
          onSelect={onSelect}
        />
      )}
    </svg>
  )
}

interface Point {
  x: number
  y: number
}

/** Ereignisse und Stil einer Trefferfläche. */
interface HitProps {
  onPointerDown: (e: React.PointerEvent) => void
  style: React.CSSProperties
  /** 'none' = nur der Rand trifft (Kreis/Rechteck außerhalb des Zeichen-Modus). */
  fill?: string
}

/** Draft (zwei Rohpunkte) → vorläufige Annotation für die Live-Vorschau. */
function draftToAnnotation(
  draft: { a: Point; b: Point },
  tool: 'arrow' | 'circle' | 'rect',
  color: AnnotationColor,
  strokeWidth: number,
): Annotation {
  const { a, b } = draft
  if (tool === 'arrow') {
    return {
      id: '__draft',
      type: 'arrow',
      color,
      strokeWidth,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
    }
  }
  return {
    id: '__draft',
    type: tool,
    color,
    strokeWidth,
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  }
}

/** Eine Form (sichtbarer Strich mit dünner Kontur darunter, #46, + im
 *  Zeichen-Modus eine breite, unsichtbare Trefferfläche zum Anklicken).
 *  Auswahl bekommt einen weißen Halo. */
function Shape({
  ann,
  w,
  h,
  sw,
  contour,
  selected,
  interactive,
  activate,
  onSelect,
}: {
  ann: Annotation
  w: number
  h: number
  sw: number
  /** Konturbreite je Seite (Bild-Einheiten). */
  contour: number
  selected: boolean
  interactive: boolean
  /** Außerhalb des Zeichen-Modus anklickbar (#47). */
  activate?: HitProps
  onSelect: (id: string | null) => void
}) {
  const hex = colorHex(ann.color)
  const ink = contourColor(ann.color)
  const csw = sw + 2 * contour
  const hitProps: Partial<HitProps> = interactive
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          e.stopPropagation()
          onSelect(ann.id)
        },
        // pointerEvents explizit aktiv: im Select-Modus ist das <svg> auf
        // pointer-events:none gesetzt (Hintergrund-Pan) — die Trefferfläche
        // re-aktiviert sich hier, damit Formen weiter anklickbar bleiben.
        style: { cursor: 'pointer' as const, pointerEvents: 'visiblePainted' as const },
      }
    : (activate ?? {})
  const hit = interactive || !!activate

  // Texte zeichnet TextShape.
  if (ann.type === 'text') return null
  // Geometrie in Bild-Pixel (uniforme Abbildung, siehe Layer-Kommentar).
  if (ann.type === 'arrow') {
    const x1 = ann.x1 * w
    const y1 = ann.y1 * h
    const x2 = ann.x2 * w
    const y2 = ann.y2 * h
    const head = arrowHeadPoints(x1, y1, x2, y2, sw)
      .map((p) => p.join(','))
      .join(' ')
    return (
      <g>
        {selected && (
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#ffffff"
            strokeWidth={sw * 2.2}
            strokeLinecap="round"
            opacity={0.85}
          />
        )}
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={ink} strokeWidth={csw} strokeLinecap="round" />
        <polygon points={head} fill={ink} stroke={ink} strokeWidth={2 * contour} strokeLinejoin="round" />
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={hex} strokeWidth={sw} strokeLinecap="round" />
        <polygon points={head} fill={hex} />
        {hit && (
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="transparent"
            strokeWidth={sw * 6}
            strokeLinecap="round"
            {...hitProps}
          />
        )}
      </g>
    )
  }

  const x = ann.x * w
  const y = ann.y * h
  const bw = ann.w * w
  const bh = ann.h * h

  if (ann.type === 'rect') {
    return (
      <g>
        {selected && (
          <rect
            x={x}
            y={y}
            width={bw}
            height={bh}
            fill="none"
            stroke="#ffffff"
            strokeWidth={sw * 2.2}
            opacity={0.85}
          />
        )}
        <rect x={x} y={y} width={bw} height={bh} fill="none" stroke={ink} strokeWidth={csw} />
        <rect x={x} y={y} width={bw} height={bh} fill="none" stroke={hex} strokeWidth={sw} />
        {hit && (
          <rect
            x={x}
            y={y}
            width={bw}
            height={bh}
            fill="transparent"
            stroke="transparent"
            strokeWidth={sw * 6}
            {...hitProps}
          />
        )}
      </g>
    )
  }

  // circle → Ellipse, die die Box füllt
  const cx = x + bw / 2
  const cy = y + bh / 2
  const rx = bw / 2
  const ry = bh / 2
  return (
    <g>
      {selected && (
        <ellipse
          cx={cx}
          cy={cy}
          rx={rx}
          ry={ry}
          fill="none"
          stroke="#ffffff"
          strokeWidth={sw * 2.2}
          opacity={0.85}
        />
      )}
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke={ink} strokeWidth={csw} />
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke={hex} strokeWidth={sw} />
      {hit && (
        <ellipse
          cx={cx}
          cy={cy}
          rx={rx}
          ry={ry}
          fill="transparent"
          stroke="transparent"
          strokeWidth={sw * 6}
          {...hitProps}
        />
      )}
    </g>
  )
}

const TEXT_FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif'

/** Schrift-Eigenschaften einer Text-Markierung in Bild-Einheiten (wächst mit dem Bild). */
function textStyle(size: number, long: number) {
  const fs = resolveTextSize(size) * long
  return { fs, pad: fs * 0.22 }
}

/**
 * Text-Markierung. Lesbar auf jedem Bildinhalt (TEXT_BACKDROP): dunkle Kontur
 * (paint-order: Kontur unter der Füllung) oder halbtransparenter Kasten. Im
 * Zeichen-Modus anklickbar (auswählen), ziehbar (verschieben) und per
 * Doppelklick bearbeitbar.
 */
function TextShape({
  ann,
  w,
  h,
  long,
  halo,
  contour,
  selected,
  interactive,
  activate,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onDoubleClick,
}: {
  ann: Extract<Annotation, { type: 'text' }>
  w: number
  h: number
  long: number
  halo: number
  /** Kontur je Seite in Bild-Einheiten (bildschirm-konstant, wie bei den Formen). */
  contour: number
  selected: boolean
  interactive: boolean
  /** Außerhalb des Zeichen-Modus anklickbar (#47). */
  activate?: HitProps
  onPointerDown: (e: React.PointerEvent) => void
  onPointerMove: (e: React.PointerEvent) => void
  onPointerUp: (e: React.PointerEvent) => void
  onDoubleClick: () => void
}) {
  const textRef = useRef<SVGTextElement>(null)
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  const { fs, pad } = textStyle(ann.size ?? 0, long)
  // paint-order: Kontur unter der Füllung → sichtbar ist die äußere Hälfte.
  const outline = 2 * contour
  const label = ann.label ?? ''
  // Maße des Textes (für Kasten, Auswahl-Rahmen und Trefferfläche).
  useLayoutEffect(() => {
    const el = textRef.current
    if (!el) return
    const b = el.getBBox()
    setBox((prev) => (prev && prev.w === b.width && prev.h === b.height ? prev : { w: b.width, h: b.height }))
  }, [label, fs])
  const x = ann.x * w
  const y = ann.y * h
  const bw = (box?.w ?? 0) + pad * 2
  const bh = (box?.h ?? fs * 1.2) + pad * 2
  const rect = { x: x - pad, y: y - pad, width: bw, height: bh }
  return (
    <g>
      {TEXT_BACKDROP === 'box' && box && (
        <rect {...rect} rx={pad} fill="rgba(0,0,0,0.6)" style={{ pointerEvents: 'none' }} />
      )}
      {selected && box && (
        <rect
          {...rect}
          rx={pad}
          fill="none"
          stroke="#ffffff"
          strokeWidth={halo}
          strokeDasharray={`${halo * 3} ${halo * 2}`}
          opacity={0.9}
          style={{ pointerEvents: 'none' }}
        />
      )}
      <text
        ref={textRef}
        x={x}
        y={y}
        fontSize={fs}
        fontWeight={600}
        dominantBaseline="hanging"
        fill={colorHex(ann.color)}
        stroke={TEXT_BACKDROP === 'outline' ? contourColor(ann.color) : undefined}
        strokeWidth={TEXT_BACKDROP === 'outline' ? outline : undefined}
        strokeLinejoin="round"
        paintOrder="stroke"
        style={{ fontFamily: TEXT_FONT, pointerEvents: 'none', whiteSpace: 'pre' }}
      >
        {label}
      </text>
      {interactive && (
        <rect
          {...rect}
          fill="transparent"
          style={{ cursor: 'move', pointerEvents: 'visiblePainted' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={(e) => {
            e.stopPropagation()
            onDoubleClick()
          }}
        />
      )}
      {!interactive && activate && <rect {...rect} {...activate} fill="transparent" />}
    </g>
  )
}

/**
 * Eingabefeld für einen Text direkt im Bild (gleiche Größe und Farbe wie der
 * fertige Text). Enter oder Klick daneben übernimmt, Esc verwirft.
 */
function TextInput({
  edit,
  w,
  h,
  long,
  text,
}: {
  edit: TextEdit
  w: number
  h: number
  long: number
  text: TextEditing
}) {
  const t = useT()
  const { fs, pad } = textStyle(edit.size, long)
  const x = edit.x * w
  const y = edit.y * h
  // Breite: bis zum rechten Bildrand, mindestens einige Zeichen.
  const width = Math.max(w - x + pad, fs * 6)
  return (
    <foreignObject x={x - pad} y={y - pad} width={width} height={fs * 1.2 + pad * 2} style={{ overflow: 'visible' }}>
      <input
        autoFocus
        value={edit.value}
        placeholder={t('annotation.textPlaceholder')}
        onChange={(e) => text.onChange(e.target.value)}
        onBlur={text.onCommit}
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          // Tasten beim Tippen behalten (kein Löschen der Auswahl, kein Blättern).
          e.stopPropagation()
          if (e.key === 'Enter') {
            e.preventDefault()
            text.onCommit()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            text.onCancel()
          }
        }}
        size={Math.max(edit.value.length, 6) + 1}
        style={{
          font: `600 ${fs}px ${TEXT_FONT}`,
          lineHeight: 1.2,
          color: colorHex(edit.color),
          background: 'rgba(0,0,0,0.6)',
          border: 'none',
          outline: `${Math.max(fs * 0.06, 1)}px dashed rgba(255,255,255,0.8)`,
          borderRadius: pad,
          padding: pad,
          margin: 0,
          maxWidth: width,
          boxSizing: 'border-box',
        }}
      />
    </foreignObject>
  )
}

/**
 * Kleine Nummern-Markierung neben einer indizierten Annotation. Gefüllte Scheibe
 * in der Annotationsfarbe (dünner dunkler Ring für Lesbarkeit auf jedem Grund) +
 * Kontrastziffer. Sitzt am Anker (Pfeil-Schaft / Box-Ecke), vom Befund weg
 * versetzt. Nicht interaktiv (pointerEvents none) — stört die Auswahl nicht.
 */
function IndexBadge({
  ann,
  w,
  h,
  r,
  fontSize,
  n,
}: {
  ann: Annotation
  w: number
  h: number
  r: number
  fontSize: number
  n: number
}) {
  const anchor = annotationAnchor(ann)
  let cx = anchor.x * w
  let cy = anchor.y * h
  if (ann.type === 'arrow') {
    // Vom Pfeilkopf weg, entlang des Schafts nach außen versetzen.
    const dx = (ann.x1 - ann.x2) * w
    const dy = (ann.y1 - ann.y2) * h
    const len = Math.hypot(dx, dy) || 1
    cx += (dx / len) * r * 1.6
    cy += (dy / len) * r * 1.6
  } else if (ann.type !== 'text') {
    // Obere rechte Ecke nach außen (rechts/oben).
    cx += r
    cy -= r
  }
  return (
    <g style={{ pointerEvents: 'none' }}>
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={colorHex(ann.color)}
        stroke={swatchEdge(ann.color) ?? '#0d1117'}
        strokeWidth={r * 0.16}
      />
      <text
        x={cx}
        y={cy}
        fill={contrastInk(ann.color)}
        fontSize={fontSize}
        fontWeight={700}
        textAnchor="middle"
        dominantBaseline="central"
        style={{ fontFamily: 'system-ui, sans-serif' }}
      >
        {n}
      </text>
    </g>
  )
}
