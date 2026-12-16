/**
 * Was liegt nur auf einer Seite zweier Stände (Ordner ↔ Browser)? Grundlage des
 * Konflikt-Dialogs: Übernimmt der Nutzer die andere Seite, geht genau das
 * verloren. Bewusst grob und schnell (IDs, Zeitstempel) — kein Inhaltsvergleich.
 */
import type { Snapshot } from './persistence/format'

export interface PackageOnSide {
  name: string
  version: string
  /** Paket-Fälle dieses Pakets auf dieser Seite. */
  caseCount: number
  /** Auf der anderen Seite in anderer Version installiert (sonst gar nicht). */
  otherVersion?: string
}

export interface SideOnly {
  /** Eigene Fälle, die es auf der anderen Seite nicht gibt. */
  ownCases: number
  /** Eigene Fälle, die es auf beiden Seiten gibt, hier aber später bearbeitet. */
  ownCasesNewer: number
  /** Pakete, die nur hier (oder hier in anderer Version) installiert sind. */
  packages: PackageOnSide[]
  /** Übungsergebnisse (einzelne Antworten), die nur hier verzeichnet sind. */
  reviews: number
}

/** Was `side` hat und `other` nicht — geht verloren, wenn `other` übernommen wird. */
export function onlyOnSide(side: Snapshot, other: Snapshot): SideOnly {
  const otherCases = new Map(other.cases.map((c) => [c.id, c]))
  let ownCases = 0
  let ownCasesNewer = 0
  for (const c of side.cases) {
    if (c.origin.kind !== 'own') continue
    const counterpart = otherCases.get(c.id)
    if (!counterpart) ownCases++
    else if (c.updated > counterpart.updated) ownCasesNewer++
  }

  const otherPackages = new Map(other.packages.map((p) => [p.id, p]))
  const packages: PackageOnSide[] = []
  for (const p of side.packages) {
    const counterpart = otherPackages.get(p.id)
    if (counterpart && counterpart.version === p.version) continue
    packages.push({
      name: p.name,
      version: p.version,
      caseCount: side.cases.filter(
        (c) => c.origin.kind === 'package' && c.origin.packageId === p.id,
      ).length,
      otherVersion: counterpart?.version,
    })
  }

  let reviews = 0
  for (const [caseId, state] of Object.entries(side.learning)) {
    const otherTimes = new Set((other.learning[caseId]?.reviews ?? []).map((r) => r.at))
    reviews += state.reviews.filter((r) => !otherTimes.has(r.at)).length
  }

  return { ownCases, ownCasesNewer, packages, reviews }
}

/** true, wenn auf dieser Seite nichts liegt, was die andere nicht auch hat. */
export function isEmptySideOnly(only: SideOnly): boolean {
  return (
    only.ownCases === 0 &&
    only.ownCasesNewer === 0 &&
    only.packages.length === 0 &&
    only.reviews === 0
  )
}
