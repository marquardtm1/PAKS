import { useLayoutEffect, useRef, useState } from 'react'
import { headerLayout, type HeaderLayout } from '@/lib/headerLayout'

/** Abstand zwischen Titel und Knopfgruppen (px), passend zu `gap-x-4`. */
export const HEADER_GAP = 16

/**
 * Misst Kopfzeile und beide Knopfgruppen (ResizeObserver) und liefert den
 * Aufbau nach lib/headerLayout.ts. Die Gruppen müssen ihre eigene Breite haben
 * (nicht gestreckt), sonst misst man die Spalte statt der Knöpfe. `active`:
 * ob die Kopfzeile gerade gezeigt wird (neu messen, sobald sie erscheint).
 */
export function useHeaderLayout(active = true) {
  const headRef = useRef<HTMLDivElement>(null)
  const leftRef = useRef<HTMLDivElement>(null)
  const rightRef = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<HeaderLayout>({ stacked: false, side: 0 })

  useLayoutEffect(() => {
    const head = headRef.current
    const left = leftRef.current
    const right = rightRef.current
    if (!head || !left || !right) return
    const measure = () => {
      const cs = getComputedStyle(head)
      const inner = head.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0)
      const next = headerLayout(inner, left.getBoundingClientRect().width, right.getBoundingClientRect().width, HEADER_GAP)
      setLayout((prev) => (prev.stacked === next.stacked && prev.side === next.side ? prev : next))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(head)
    ro.observe(left)
    ro.observe(right)
    return () => ro.disconnect()
  }, [active])

  return { headRef, leftRef, rightRef, layout }
}
