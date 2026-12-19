/**
 * Gleiche aufeinanderfolgende Bilder erkennen (Scroll-Videos aus dem PACS
 * wiederholen oft Bilder). Verglichen wird ein kleiner Graustufen-Fingerabdruck
 * des ZUGESCHNITTENEN Bildes — Zähler oder Uhrzeit im Overlay außerhalb des
 * Ausschnitts stören so nicht. Eine kleine Toleranz fängt Kompressionsrauschen.
 */

/** Kantenlänge des Fingerabdrucks. */
export const FINGERPRINT_SIZE = 32

/** Mittlere Abweichung je Pixel (0–255), bis zu der zwei Bilder als gleich gelten. */
export const DEFAULT_TOLERANCE = 1.5

/**
 * Fingerabdruck aus RGBA-Pixeln (Länge w·h·4): Mittelwert-Verkleinerung auf
 * FINGERPRINT_SIZE², Graustufen.
 */
export function fingerprint(rgba: ArrayLike<number>, width: number, height: number): Uint8Array {
  const n = FINGERPRINT_SIZE
  const out = new Uint8Array(n * n)
  for (let fy = 0; fy < n; fy++) {
    const y0 = Math.floor((fy * height) / n)
    const y1 = Math.max(y0 + 1, Math.floor(((fy + 1) * height) / n))
    for (let fx = 0; fx < n; fx++) {
      const x0 = Math.floor((fx * width) / n)
      const x1 = Math.max(x0 + 1, Math.floor(((fx + 1) * width) / n))
      let sum = 0
      let count = 0
      for (let y = y0; y < y1 && y < height; y++) {
        for (let x = x0; x < x1 && x < width; x++) {
          const i = (y * width + x) * 4
          sum += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]
          count++
        }
      }
      out[fy * n + fx] = count ? Math.round(sum / count) : 0
    }
  }
  return out
}

/** Mittlere absolute Abweichung zweier Fingerabdrücke. */
export function fingerprintDistance(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) return Infinity
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length
}

/**
 * Welche Bilder einer Folge bleiben? Ein Bild fällt weg, wenn es dem zuletzt
 * BEHALTENEN gleicht (sonst könnte eine langsame Bewegung schleichend
 * verschwinden). Liefert die Indizes der behaltenen Bilder.
 */
export function keepDistinct(prints: readonly Uint8Array[], tolerance = DEFAULT_TOLERANCE): number[] {
  const kept: number[] = []
  let last: Uint8Array | null = null
  prints.forEach((p, i) => {
    if (last && fingerprintDistance(last, p) <= tolerance) return
    kept.push(i)
    last = p
  })
  return kept
}
