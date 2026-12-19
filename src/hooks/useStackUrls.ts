import { useEffect, useRef, useState } from 'react'
import { mediaUrlCache } from './useMediaUrl'

/** Wie viele Schichten vor und hinter der aktuellen vorgeladen werden. */
export const PRELOAD_RADIUS = 15

/**
 * Object-URLs für die Schichten eines Stapels rund um die aktuelle Schicht.
 * Hält ein Fenster (±PRELOAD_RADIUS) geladen und dekodiert vor, gibt Schichten
 * außerhalb frei. Bis die URL der aktuellen Schicht da ist, bleibt die zuletzt
 * gezeigte stehen (kein Flackern beim schnellen Blättern).
 */
export function useStackUrls(hashes: readonly string[], index: number): string | null {
  const [urls, setUrls] = useState<Map<string, string | null>>(() => new Map())
  const held = useRef(new Set<string>())
  const lastShown = useRef<string | null>(null)
  const key = hashes.join(',')

  useEffect(() => {
    const want = new Set<string>()
    const from = Math.max(0, index - PRELOAD_RADIUS)
    const to = Math.min(hashes.length - 1, index + PRELOAD_RADIUS)
    // Aktuelle zuerst, dann nach Abstand — so ist das Sichtbare am schnellsten da.
    const order = [index]
    for (let d = 1; d <= PRELOAD_RADIUS; d++) order.push(index + d, index - d)
    for (const i of order) if (i >= from && i <= to) want.add(hashes[i])

    for (const h of want) {
      if (held.current.has(h)) continue
      held.current.add(h)
      void mediaUrlCache.acquire(h).then((url) => {
        if (!held.current.has(h)) return
        setUrls((m) => new Map(m).set(h, url))
        if (url) {
          const img = new Image()
          img.src = url
          void img.decode().catch(() => {})
        }
      })
    }
    for (const h of [...held.current]) {
      if (want.has(h)) continue
      held.current.delete(h)
      mediaUrlCache.release(h)
      setUrls((m) => {
        if (!m.has(h)) return m
        const n = new Map(m)
        n.delete(h)
        return n
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key fasst hashes zusammen
  }, [key, index])

  // Beim Verlassen alles freigeben.
  useEffect(() => {
    const set = held.current
    return () => {
      for (const h of set) mediaUrlCache.release(h)
      set.clear()
    }
  }, [])

  const current = urls.get(hashes[index])
  if (current) lastShown.current = current
  return current ?? lastShown.current
}
