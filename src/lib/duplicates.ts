/**
 * Duplikat-Erkennung, Stufe 1: bitweise identische Bilder.
 *
 * Bilder liegen inhaltsadressiert im Bild-Speicher: `MediaItem.media` IST der
 * SHA-256 der Bytes. Zwei bitweise identische Dateien haben also denselben
 * Schlüssel — Dubletten fallen ohne jedes Nachrechnen durch Gruppieren ab. Das
 * deckt den häufigen Fall ab: dieselbe Datei versehentlich mehrfach importiert.
 *
 * Bewusst NICHT hier: ähnliche/fast gleiche Bilder (andere Auflösung, Ausschnitt,
 * Kompression) — das wäre perceptual hashing (Stufe 2, mit Schwellwert/Graubereich).
 */
import type { Case } from '@/lib/types'
import { duplicateKey } from '@/lib/caseMedia'

export interface DuplicateGroup {
  /** Gemeinsamer Schlüssel der Gruppe: SHA-256 der Bilddaten bzw. Schichtfolge (duplicateKey). */
  hash: string
  /** Mindestens zwei Fälle mit identischen Bilddaten, in Bestandsreihenfolge. */
  cases: Case[]
}

/**
 * Findet Gruppen bitweise identischer Bilder im Bestand. Textfälle (ohne
 * Bild) werden ignoriert. Ergebnis: nur echte Gruppen (>= 2 Fälle), die
 * größten zuerst, damit die lohnendsten Aufräum-Fälle oben stehen.
 */
export async function findDuplicateGroups(
  cases: Case[],
): Promise<DuplicateGroup[]> {
  // Bilder und eingebettete Videos; Textfälle und Pfad-Videos haben keine Bytes.
  const byHash = new Map<string, Case[]>()
  for (const c of cases) {
    const hash = duplicateKey(c)
    if (!hash) continue
    const list = byHash.get(hash)
    if (list) list.push(c)
    else byHash.set(hash, [c])
  }

  return Array.from(byHash.entries())
    .filter(([, group]) => group.length >= 2)
    .map(([hash, group]) => ({ hash, cases: group }))
    .sort((a, b) => b.cases.length - a.cases.length)
}

/** Anzahl zugewiesener Tags (alle Gruppen-Werte + freie Tags). */
export function tagCount(c: Case): number {
  let n = c.freeTags.length
  for (const values of Object.values(c.groupValues)) n += values.length
  return n
}

/** Hat der Fall irgendeinen Feldtext (auch in ausgeblendeten Feldern)? */
const hasText = (c: Case): boolean => Object.values(c.fields).some((t) => t.trim() !== '')

/** Datum für den Tie-Break: echtes Dateidatum, sonst Anlagezeit (älter = kleiner). */
const ageKey = (c: Case): number => c.fileModified ?? c.created

/** Alle Tag-Labels eines Falls (Gruppen-Werte + freie Tags) — für Verlust-Anzeige. */
function tagLabels(c: Case): string[] {
  const labels = [...c.freeTags]
  for (const values of Object.values(c.groupValues)) labels.push(...values)
  return labels
}

/**
 * „Bestpflege"-Reihenfolge: meiste Tags zuerst, dann mit Text, bei Gleichstand
 * der mit dem älteren Datum. Liefert den Default-Behalten-Fall einer Gruppe.
 */
export function defaultKeepId(group: DuplicateGroup): string {
  return [...group.cases].sort((a, b) => {
    const ta = tagCount(a)
    const tb = tagCount(b)
    if (ta !== tb) return tb - ta
    const na = hasText(a) ? 1 : 0
    const nb = hasText(b) ? 1 : 0
    if (na !== nb) return nb - na
    return ageKey(a) - ageKey(b)
  })[0].id
}

/** Was beim Löschen verloren ginge, wenn `keep` behalten und `others` gelöscht werden. */
export interface MetadataLoss {
  /** Tag-Labels, die nur die zu löschenden Fälle tragen. */
  tags: string[]
  /**
   * true, wenn ein zu löschender Fall in irgendeinem Feld Text hat, den der
   * Behaltene im selben Feld nicht enthält.
   */
  texts: boolean
}

export function metadataLoss(keep: Case, others: Case[]): MetadataLoss {
  const keepTags = new Set(tagLabels(keep))
  const lostTags = new Set<string>()
  let texts = false
  for (const o of others) {
    for (const t of tagLabels(o)) if (!keepTags.has(t)) lostTags.add(t)
    for (const [fieldId, raw] of Object.entries(o.fields)) {
      const text = raw.trim()
      if (text && !(keep.fields[fieldId] ?? '').includes(text)) texts = true
    }
  }
  return { tags: Array.from(lostTags), texts }
}

const hasLoss = (loss: MetadataLoss): boolean => loss.tags.length > 0 || loss.texts

/**
 * Vereinigt Tags + Feldtexte der `others` in `keep`: Gruppen-Werte und freie
 * Tags werden vereinigt (keine Dubletten), Texte feldweise aneinandergehängt
 * (durch Leerzeile getrennt, identischer Text nicht doppelt) — in ALLEN Feldern,
 * auch ausgeblendeten, damit nichts verloren geht. Überschreibt nichts am
 * Behaltenen, nur Ergänzungen. `updated` wird aufgefrischt.
 */
export function mergeInto(keep: Case, others: Case[]): Case {
  const groupValues: Record<string, string[]> = {}
  for (const [gid, vals] of Object.entries(keep.groupValues)) {
    groupValues[gid] = [...vals]
  }
  const freeTags = [...keep.freeTags]
  const parts: Record<string, string[]> = {}
  for (const [fieldId, raw] of Object.entries(keep.fields)) {
    if (raw.trim()) parts[fieldId] = [raw.trim()]
  }

  for (const o of others) {
    for (const [gid, vals] of Object.entries(o.groupValues)) {
      const target = groupValues[gid] ?? (groupValues[gid] = [])
      for (const v of vals) if (!target.includes(v)) target.push(v)
    }
    for (const t of o.freeTags) if (!freeTags.includes(t)) freeTags.push(t)
    for (const [fieldId, raw] of Object.entries(o.fields)) {
      const text = raw.trim()
      if (!text) continue
      const target = parts[fieldId] ?? (parts[fieldId] = [])
      // Übernommenen Text mit Quell-Titel als Präfix versehen, damit später
      // nachvollziehbar bleibt, von welchem Duplikat der Teil stammt.
      if (!target.some((p) => p.includes(text))) {
        const source = o.title.trim() || '(ohne Titel)'
        target.push(`[aus „${source}"]\n${text}`)
      }
    }
  }

  const fields: Record<string, string> = {}
  for (const [fieldId, list] of Object.entries(parts)) fields[fieldId] = list.join('\n\n')
  return { ...keep, groupValues, freeTags, fields, updated: Date.now() }
}

export { hasText, hasLoss }
