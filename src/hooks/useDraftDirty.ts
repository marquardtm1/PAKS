import { useState } from 'react'
import { draftFingerprint } from '@/lib/dialogDismiss'

/**
 * Hat sich der Entwurf eines Dialogs seit dem Öffnen geändert? Vergleicht den
 * Fingerabdruck mit dem beim ersten Rendern (lib/dialogDismiss.ts). Für
 * `<Modal dirty>`: dann fragt der Dialog vor dem Schließen.
 */
export function useDraftDirty(draft: unknown): boolean {
  const print = draftFingerprint(draft)
  const [base] = useState(print)
  return print !== base
}
