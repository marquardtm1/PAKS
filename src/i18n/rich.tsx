import { Fragment, type ReactNode } from 'react'

/**
 * Übersetzten Text mit <b>…</b>-Markierungen rendern: markierte Abschnitte gehen
 * durch `emphasis` (Standard: <strong>), der Rest bleibt reiner Text. So bleiben
 * ganze Sätze in den Sprachdateien zusammen, auch wenn Teile hervorgehoben sind.
 */
export function rich(
  text: string,
  emphasis: (chunk: string) => ReactNode = (chunk) => <strong>{chunk}</strong>,
): ReactNode {
  return text.split(/<b>(.*?)<\/b>/g).map((part, i) =>
    i % 2 === 1 ? <Fragment key={i}>{emphasis(part)}</Fragment> : part,
  )
}
