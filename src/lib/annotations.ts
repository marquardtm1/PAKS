/**
 * Helfer für Bild-Annotationen (Backlog #17). Reine Daten/Geometrie, keine UI —
 * damit Lightbox und Annotation-Layer dieselbe Quelle teilen und es testbar bleibt.
 *
 * Koordinaten sind durchweg **0..1, relativ zum Bild** (siehe Annotation in
 * types.ts). Das Rendern skaliert sie erst in die natürlichen Bildmaße, damit
 * die Abbildung viewBox→Bildbox uniform bleibt (kein Verzerren).
 */
import type { Annotation, AnnotationColor } from '@/lib/types'
import type { MessageKey } from '@/i18n/de'

/** Die wenigen festen Auswahlfarben, in Reihenfolge der Werkzeugleiste.
 *  `labelKey` = Sprachschlüssel des Farbnamens (die Oberfläche übersetzt ihn). */
export const ANNOTATION_COLORS: {
  key: AnnotationColor
  hex: string
  labelKey: MessageKey
}[] = [
  { key: 'red', hex: '#ef4444', labelKey: 'annotation.color.red' },
  { key: 'yellow', hex: '#eab308', labelKey: 'annotation.color.yellow' },
  { key: 'green', hex: '#22c55e', labelKey: 'annotation.color.green' },
  { key: 'blue', hex: '#3b82f6', labelKey: 'annotation.color.blue' },
  { key: 'white', hex: '#ffffff', labelKey: 'annotation.color.white' },
  { key: 'black', hex: '#000000', labelKey: 'annotation.color.black' },
]

/** Hex-Wert einer Annotations-Farbe (Fallback Rot). */
export function colorHex(c: AnnotationColor): string {
  return ANNOTATION_COLORS.find((x) => x.key === c)?.hex ?? '#ef4444'
}

/**
 * Wählbare Strichstärken als ZIEL-Bildschirmstärke in CSS-Pixeln (siehe
 * Annotation.strokeWidth). Der Strich wird beim Rendern an die DARGESTELLTE
 * Bildgröße angelegt (nicht an die native Auflösung), damit „Dünn/Mittel/Dick"
 * auf jedem Bild gleich dick wirken. Werte grob so gewählt, dass sie auf einem
 * bühnenfüllenden Bild den früheren Bruchteil-Presets entsprechen (kleiner
 * Sprung für Normalfälle).
 */
export const STROKE_WIDTHS: {
  key: 'thin' | 'medium' | 'thick'
  px: number
  /** Sprachschlüssel der Stufe (die Oberfläche übersetzt ihn). */
  labelKey: MessageKey
}[] = [
  { key: 'thin', px: 1.8, labelKey: 'annotation.width.thin' },
  { key: 'medium', px: 3, labelKey: 'annotation.width.medium' },
  { key: 'thick', px: 5, labelKey: 'annotation.width.thick' },
]

/**
 * Schriftgrößen der Text-Markierung als Anteil der LANGEN Bildkante — bezogen
 * aufs Bild, damit der Text beim Zoomen mitwächst und auf jedem Bild gleich
 * groß im Verhältnis zum Befund wirkt.
 */
export const TEXT_SIZES: {
  key: 'small' | 'medium' | 'large'
  size: number
  labelKey: MessageKey
}[] = [
  { key: 'small', size: 0.022, labelKey: 'annotation.textSize.small' },
  { key: 'medium', size: 0.035, labelKey: 'annotation.textSize.medium' },
  { key: 'large', size: 0.055, labelKey: 'annotation.textSize.large' },
]

/** Schriftgröße einer Text-Markierung (fehlt = mittel). */
export function resolveTextSize(size?: number): number {
  return size && size > 0 ? size : TEXT_SIZES[1].size
}

/** Text-Markierung verschieben, innerhalb des Bildes. Andere Formen bleiben unverändert. */
export function moveText(a: Annotation, dx: number, dy: number): Annotation {
  if (a.type !== 'text') return a
  return { ...a, x: clamp01(a.x + dx), y: clamp01(a.y + dy) }
}

/** Default-Strichstärke (CSS-px) für NEUE Annotationen (dünn). */
export const DEFAULT_STROKE_PX = STROKE_WIDTHS[0].px

/**
 * Frühere Bruchteil-Presets (Anteil der langen Bildkante), wie sie KURZZEITIG
 * gespeichert wurden, bevor auf CSS-px umgestellt wurde. Nur zum Zurückmappen
 * solcher Alt-Werte auf die heutigen px-Stufen.
 */
const LEGACY_FRAC_PRESETS: { frac: number; px: number }[] = [
  { frac: 0.0022, px: STROKE_WIDTHS[0].px },
  { frac: 0.0036, px: STROKE_WIDTHS[1].px },
  { frac: 0.0052, px: STROKE_WIDTHS[2].px },
]

/**
 * Gespeicherte Strichstärke einer Annotation als ZIEL-px auflösen.
 *
 * Die Bedeutung des Feldes hat sich geändert (Bruchteil → CSS-px); die Wert-
 * bereiche überschneiden sich NICHT (Bruchteile ≤ ~0,0052, px ≥ ~1,8), daher
 * lässt sich der Alt-Wert an der Größenordnung erkennen — keine Datenmigration.
 *  - undefined: vor dem Pro-Annotation-Width-Feature gezeichnet (alter fixer
 *    Default 0,005 ≈ „Dick") → Dick, damit sie ihrem alten Aussehen treu bleiben.
 *  - < 1: alter Bruchteil-Preset → auf die nächstgelegene heutige px-Stufe.
 *  - ≥ 1: bereits px → unverändert.
 */
export function resolveStrokePx(stored?: number): number {
  if (stored == null) return STROKE_WIDTHS[2].px
  if (stored < 1) {
    let best = LEGACY_FRAC_PRESETS[0]
    let bestDist = Infinity
    for (const p of LEGACY_FRAC_PRESETS) {
      const d = Math.abs(p.frac - stored)
      if (d < bestDist) {
        bestDist = d
        best = p
      }
    }
    return best.px
  }
  return stored
}

/** Ob eine Annotation ein nicht-leeres Label trägt. */
export function hasLabel(a: Annotation): boolean {
  return !!a.label && a.label.trim() !== ''
}

/**
 * Sinntragender Anker einer Annotation (normiert 0..1) — für die Position des
 * Label-Eingabefelds und des Nummern-Badges. Pfeil → Schaft-Ende (Start `x1,y1`,
 * damit die Spitze/der Befund frei bleibt); Kreis/Rechteck → obere rechte Ecke.
 */
export function annotationAnchor(a: Annotation): { x: number; y: number } {
  if (a.type === 'arrow') return { x: a.x1, y: a.y1 }
  if (a.type === 'text') return { x: a.x, y: a.y }
  return { x: a.x + a.w, y: a.y }
}

/**
 * Index pro BESCHRIFTETER Annotation für die eindeutige Zuordnung Bild ↔ Liste.
 * Beschriftete Annotationen werden nach Form+Farbe (`type:color`) in Array-/
 * Erstellreihenfolge gruppiert: kommt eine Kombination nur einmal vor → `null`
 * (kein Index, im Bild keine Nummer); ab zwei → fortlaufend `1,2,3 …`.
 * Unbeschriftete erscheinen NICHT in der Map. Text-Markierungen bekommen nie
 * einen Index (ihr Text steht schon im Bild).
 */
export function computeAnnotationIndices(
  annotations: Annotation[],
): Map<string, number | null> {
  const groups = new Map<string, Annotation[]>()
  const result = new Map<string, number | null>()
  for (const a of annotations) {
    if (!hasLabel(a)) continue
    if (a.type === 'text') {
      result.set(a.id, null)
      continue
    }
    const key = `${a.type}:${a.color}`
    const list = groups.get(key)
    if (list) list.push(a)
    else groups.set(key, [a])
  }
  for (const list of groups.values()) {
    if (list.length <= 1) result.set(list[0].id, null)
    else list.forEach((a, i) => result.set(a.id, i + 1))
  }
  return result
}

/** Breite der Kontur um Formen auf dem Bildschirm (CSS-px je Seite, #46). */
export const CONTOUR_PX = 0.75

/**
 * Konturfarbe einer Markierung (#46): dunkel um helle und bunte Farben, hell
 * um Schwarz — so bleibt jede Farbe auf hellem wie dunklem Bildgrund sichtbar.
 */
export function contourColor(c: AnnotationColor): string {
  return c === 'black' ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.85)'
}

/**
 * Heller Rand für Farbpunkte, Regler-Marken und Nummern-Abzeichen auf dunklem
 * Grund — nur bei Schwarz nötig (sonst undefined = üblicher Rand).
 */
export function swatchEdge(c: AnnotationColor): string | undefined {
  return c === 'black' ? 'rgba(255,255,255,0.7)' : undefined
}

/**
 * Pfeilspitze als Dreieck in Bild-Einheiten (#46: als Fläche statt SVG-Marker,
 * damit sie dieselbe Kontur bekommt). Maße wie der frühere Marker: Länge 4 und
 * Breite 4 Strichstärken, die Spitze ragt eine Strichstärke über den Endpunkt.
 */
export function arrowHeadPoints(x1: number, y1: number, x2: number, y2: number, sw: number): [number, number][] {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1
  const ux = (x2 - x1) / len
  const uy = (y2 - y1) / len
  const tip: [number, number] = [x2 + ux * sw, y2 + uy * sw]
  const bx = x2 - ux * 3 * sw
  const by = y2 - uy * 3 * sw
  // Normale (−uy, ux), halbe Breite 2 Strichstärken.
  return [tip, [bx - uy * 2 * sw, by + ux * 2 * sw], [bx + uy * 2 * sw, by - ux * 2 * sw]]
}

/**
 * Mitte des Nummern-Abzeichens in Bild-Einheiten (w × h), Radius r: am Anker
 * der Markierung, beim Pfeil entlang des Schafts vom Kopf weg, bei Kreis und
 * Rechteck nach rechts oben aus der Ecke heraus.
 */
export function badgeCenter(ann: Annotation, w: number, h: number, r: number): { x: number; y: number } {
  const anchor = annotationAnchor(ann)
  let cx = anchor.x * w
  let cy = anchor.y * h
  if (ann.type === 'arrow') {
    const dx = (ann.x1 - ann.x2) * w
    const dy = (ann.y1 - ann.y2) * h
    const len = Math.hypot(dx, dy) || 1
    cx += (dx / len) * r * 1.6
    cy += (dy / len) * r * 1.6
  } else if (ann.type !== 'text') {
    cx += r
    cy -= r
  }
  return { x: cx, y: cy }
}

/** Lesbare Schriftfarbe AUF der Annotationsfarbe (für die Badge-Ziffer). */
export function contrastInk(c: AnnotationColor): string {
  return c === 'white' || c === 'yellow' ? '#0d1117' : '#ffffff'
}

/** Auf [0,1] begrenzen — Annotationen bleiben innerhalb des Bildes. */
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

/**
 * Aus zwei (normierten) Eckpunkten eine fertige Annotation bauen. Für arrow ist
 * (a)→(b) die Richtung; für circle/rect wird die Box normalisiert (positive w,h).
 * Gibt null zurück, wenn die Geste zu winzig war (versehentlicher Klick).
 */
export function buildAnnotation(
  type: 'arrow' | 'circle' | 'rect',
  color: AnnotationColor,
  strokeWidth: number,
  id: string,
  a: { x: number; y: number },
  b: { x: number; y: number },
): Annotation | null {
  const ax = clamp01(a.x)
  const ay = clamp01(a.y)
  const bx = clamp01(b.x)
  const by = clamp01(b.y)
  // Mindestgröße, damit ein reiner Klick keine 0-Form anlegt.
  if (Math.abs(bx - ax) < 0.01 && Math.abs(by - ay) < 0.01) return null
  if (type === 'arrow') {
    return { id, type, color, strokeWidth, x1: ax, y1: ay, x2: bx, y2: by }
  }
  return {
    id,
    type,
    color,
    strokeWidth,
    x: Math.min(ax, bx),
    y: Math.min(ay, by),
    w: Math.abs(bx - ax),
    h: Math.abs(by - ay),
  }
}
