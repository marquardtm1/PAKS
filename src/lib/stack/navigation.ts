/**
 * Bedienung von Stapeln wie am PACS (#41), rein und testbar:
 *  - ↑/↓ eine Schicht, Pos1/Ende erste/letzte, Bild↑/Bild↓ Serie wechseln
 *  - Mausrad in Schritten (Trackpads liefern viele kleine Werte → sammeln)
 *  - Ziehen mit dem Werkzeug „Blättern“: Pixel je Schicht nach Bühnenhöhe
 */

export type StackNav =
  | { kind: 'slice'; delta: number }
  | { kind: 'sliceTo'; to: 'first' | 'last' }
  | { kind: 'series'; delta: number }

interface KeyLike {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
}

/** Taste → Stapel-Aktion (oder null). Mit Strg/Cmd/Alt nie. */
export function stackKey(e: KeyLike): StackNav | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null
  switch (e.key) {
    case 'ArrowUp':
      return { kind: 'slice', delta: -1 }
    case 'ArrowDown':
      return { kind: 'slice', delta: 1 }
    case 'Home':
      return { kind: 'sliceTo', to: 'first' }
    case 'End':
      return { kind: 'sliceTo', to: 'last' }
    case 'PageUp':
      return { kind: 'series', delta: -1 }
    case 'PageDown':
      return { kind: 'series', delta: 1 }
    default:
      return null
  }
}

/** Neue Schicht nach einer Aktion (begrenzt, hält an den Enden an). */
export function applySliceNav(nav: StackNav, slice: number, count: number): number {
  if (nav.kind === 'sliceTo') return nav.to === 'first' ? 0 : Math.max(0, count - 1)
  if (nav.kind === 'slice') return Math.min(Math.max(0, slice + nav.delta), Math.max(0, count - 1))
  return slice
}

/** Pixel je Rad-Schritt; Zeilen-/Seiten-Modus zählt je Ereignis einen Schritt. */
export const WHEEL_STEP_PX = 50

/**
 * Sammelt Rad-Bewegungen zu ganzen Schichten. Eine Maus-Rasterung (≈ 100 px)
 * ergibt einen Schritt, Trackpad-Bewegungen werden aufaddiert. Richtungswechsel
 * verwirft den Rest.
 */
export class WheelStepper {
  private acc = 0

  push(deltaY: number, deltaMode = 0): number {
    if (deltaMode !== 0) {
      this.acc = 0
      return Math.sign(deltaY)
    }
    if (Math.sign(deltaY) !== Math.sign(this.acc)) this.acc = 0
    // Große Ausschläge (Maus) auf einen Schritt begrenzen, sonst springt eine Rasterung zwei Schichten.
    this.acc += Math.max(-WHEEL_STEP_PX, Math.min(WHEEL_STEP_PX, deltaY))
    const steps = Math.trunc(this.acc / WHEEL_STEP_PX)
    this.acc -= steps * WHEEL_STEP_PX
    return steps
  }

  reset(): void {
    this.acc = 0
  }
}

/** Pixel je Schicht beim Ziehen: ganzer Stapel ≈ Bühnenhöhe, 3–12 px. */
export function pixelsPerSlice(stageHeight: number, count: number): number {
  if (count <= 1) return Infinity
  return Math.min(12, Math.max(3, stageHeight / count))
}

/** Schicht aus einer Position auf dem Schieberegler (0 = oben). */
export function sliceFromRatio(ratio: number, count: number): number {
  if (count <= 1) return 0
  return Math.min(count - 1, Math.max(0, Math.round(ratio * (count - 1))))
}
