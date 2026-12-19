import { useEffect, useRef, useState } from 'react'

/**
 * Bedienelemente ausblenden, wenn die Maus eine Weile still steht (#36, wie
 * bei einem Videoplayer). Jede Mausbewegung oder ein Klick zeigt sie wieder.
 * Steht die Maus über einem Element mit `data-keep-controls` (Kopf-/Fußleiste),
 * bleiben sie sichtbar; ebenso, solange `enabled` falsch ist (z. B. pausiert).
 */
export function useIdleHide(enabled: boolean, delayMs = 2500): boolean {
  const [hidden, setHidden] = useState(false)
  const timer = useRef(0)
  const overControls = useRef(false)

  useEffect(() => {
    if (!enabled) {
      setHidden(false)
      return
    }
    const arm = () => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        if (!overControls.current) setHidden(true)
      }, delayMs)
    }
    const onActivity = (e: PointerEvent) => {
      overControls.current = !!(e.target as Element | null)?.closest?.('[data-keep-controls]')
      setHidden(false)
      arm()
    }
    arm()
    window.addEventListener('pointermove', onActivity)
    window.addEventListener('pointerdown', onActivity)
    return () => {
      window.clearTimeout(timer.current)
      window.removeEventListener('pointermove', onActivity)
      window.removeEventListener('pointerdown', onActivity)
    }
  }, [enabled, delayMs])

  return enabled && hidden
}
