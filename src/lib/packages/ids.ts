/**
 * Feste Fall-IDs für Paket-Fälle: aus Paket-ID und Quell-ID (= ID des Falls
 * beim Autor). Dieselbe Quelle ergibt in jeder Paketversion dieselbe ID —
 * daran hängen Lernstand und eigene Notiz, die so jedes Update überstehen.
 */
import type { Case } from '@/lib/types'

const PREFIX = 'pkg:'

export function packageCaseId(packageId: string, sourceId: string): string {
  return `${PREFIX}${packageId}:${sourceId}`
}

/** Gehört der Fall zu diesem Paket? */
export function isFromPackage(c: Case, packageId: string): boolean {
  return c.origin.kind === 'package' && c.origin.packageId === packageId
}
