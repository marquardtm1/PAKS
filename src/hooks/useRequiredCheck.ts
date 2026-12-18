import { useRef, useState } from 'react'

/**
 * Pflicht-Häkchen (Muster für ganz PAKS): Der Knopf, den das Häkchen freigibt,
 * wird NICHT deaktiviert, sondern grau, aber anklickbar (`ModalButton muted`).
 * Klick ohne Häkchen → Hinweis direkt am Häkchen, Fokus springt dorthin. Mit
 * Häkchen ist der Knopf farbig und führt die Aktion aus.
 *
 * Verwendung: `const check = useRequiredCheck()`; Häkchen als
 * `<RequiredCheckbox check={check}>…</RequiredCheckbox>`; Knopf mit
 * `muted={!check.checked} onClick={check.guard(aktion)}`.
 */
export function useRequiredCheck() {
  const [checked, setChecked] = useState(false)
  /** Zähler der Klicks ohne Häkchen (0 = kein Hinweis); neu > 0 lässt den Hinweis aufblinken. */
  const [nudge, setNudge] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  /** Aktion nur mit Häkchen; sonst Hinweis am Häkchen und Fokus dorthin. */
  const guard =
    <A extends unknown[]>(action: (...args: A) => void) =>
    (...args: A) => {
      if (checked) {
        action(...args)
        return
      }
      setNudge((n) => n + 1)
      const input = inputRef.current
      input?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      input?.focus({ preventScroll: true })
    }

  const set = (value: boolean) => {
    setChecked(value)
    if (value) setNudge(0)
  }

  return { checked, setChecked: set, nudge, inputRef, guard }
}

export type RequiredCheck = ReturnType<typeof useRequiredCheck>
