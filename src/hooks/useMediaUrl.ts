import { useEffect, useState } from 'react'
import { MediaUrlCache } from '@/lib/mediaUrls'
import { mediaService } from '@/lib/persistence/mediaService'

/** Gemeinsamer URL-Speicher (auch für das Vorladen von Stapel-Schichten). */
export const mediaUrlCache = new MediaUrlCache((hash) => mediaService.get(hash))
const cache = mediaUrlCache

/**
 * Object-URL zu einem gespeicherten Bild/Video (per SHA-256). Liefert null,
 * solange geladen wird, wenn kein Schlüssel angegeben ist oder die Datei fehlt.
 */
export function useMediaUrl(hash: string | undefined | null): string | null {
  const [state, setState] = useState<{ hash: string; url: string | null } | null>(null)

  useEffect(() => {
    if (!hash) return
    let active = true
    void cache.acquire(hash).then((url) => {
      if (active) setState({ hash, url })
    })
    return () => {
      active = false
      cache.release(hash)
    }
  }, [hash])

  // Nur die URL zum AKTUELLEN Schlüssel zeigen (kein kurzes Altbild beim Wechsel).
  return hash && state?.hash === hash ? state.url : null
}
