import { useEffect, useRef } from 'react'
import { cineFrame, cineResumeMs } from '@/lib/slideshow/cine'
import type { CineMode } from '@/lib/slideshow/settings'

/**
 * Film eines Stapels (#36): solange `running`, meldet der Hook in jedem
 * Bild die Schicht (`onFrame`). Beim Wechsel von `resetKey` (Serie) beginnt
 * der Film neu bei Schicht 1; nach einer Pause geht er ab der gezeigten
 * Schicht weiter (`cineResumeMs`).
 */
export function useCine({
  running,
  count,
  fps,
  mode,
  current,
  onFrame,
  resetKey,
}: {
  running: boolean
  count: number
  fps: number
  mode: CineMode
  /** Gerade gezeigte Schicht (für das Fortsetzen). */
  current: number
  onFrame: (slice: number) => void
  resetKey: unknown
}) {
  const elapsed = useRef<number | null>(null)
  const currentRef = useRef(current)
  currentRef.current = current
  const onFrameRef = useRef(onFrame)
  onFrameRef.current = onFrame

  useEffect(() => {
    elapsed.current = null
  }, [resetKey])

  useEffect(() => {
    if (!running || count <= 1) return
    elapsed.current =
      elapsed.current === null ? 0 : cineResumeMs(elapsed.current, currentRef.current, count, fps, mode)
    let last = performance.now()
    let raf = 0
    const step = (now: number) => {
      // Ausgebremster Hintergrund-Tab springt nicht weit.
      elapsed.current = (elapsed.current ?? 0) + Math.min(now - last, 250)
      last = now
      onFrameRef.current(cineFrame(elapsed.current, count, fps, mode, true))
      raf = requestAnimationFrame(step)
    }
    onFrameRef.current(cineFrame(elapsed.current, count, fps, mode, true))
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [running, count, fps, mode, resetKey])
}
