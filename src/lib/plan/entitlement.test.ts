import { describe, expect, it } from 'vitest'
import {
  effectivePlan,
  GRACE_DAYS,
  parseFirstSeen,
  parseHubEntitlement,
  parseStored,
  serializeStored,
  storedExpiry,
  toStored,
  unsettledUntil,
  type HubEntitlement,
} from './entitlement'

const DAY = 86_400_000
const T0 = Date.UTC(2027, 0, 10, 12)

function hub(partial: Partial<HubEntitlement> = {}): HubEntitlement {
  return {
    version: 1,
    angemeldet: true,
    email: 'a@b.ch',
    tarif: { key: 'plus', name: 'Plus', rang: 2 },
    gueltigBis: null,
    geprueftAm: new Date(T0).toISOString(),
    ...partial,
  }
}

describe('parseHubEntitlement', () => {
  it('nimmt eine gültige Antwort an', () => {
    expect(parseHubEntitlement(JSON.parse(JSON.stringify(hub())))).toEqual(hub())
  })

  it('lehnt Unbrauchbares ab', () => {
    expect(parseHubEntitlement(null)).toBeNull()
    expect(parseHubEntitlement({ fehler: 'x' })).toBeNull()
    expect(parseHubEntitlement({ ...hub(), tarif: { key: 'plus', name: 'Plus', rang: -1 } })).toBeNull()
    expect(parseHubEntitlement({ ...hub(), gueltigBis: 'morgen' })).toBeNull()
    expect(parseHubEntitlement({ ...hub(), version: 0 })).toBeNull()
  })

  it('akzeptiert spätere Versionen mit zusätzlichen Feldern', () => {
    const v2 = { ...hub(), version: 2, neu: true }
    expect(parseHubEntitlement(v2)?.tarif.rang).toBe(2)
  })
})

describe('effectivePlan', () => {
  it('ohne Prüfung: Gratis', () => {
    const p = effectivePlan(null, T0)
    expect(p.rank).toBe(0)
    expect(p.reason).toBe('none')
  })

  it('nicht angemeldet: sofort Gratis', () => {
    const p = effectivePlan(toStored(hub({ angemeldet: false }), T0), T0)
    expect(p).toMatchObject({ rank: 0, loggedIn: false, reason: 'current' })
  })

  it('angemeldet mit Gratis-Tarif: Rang 0, aber angemeldet', () => {
    const p = effectivePlan(
      toStored(hub({ tarif: { key: 'free', name: 'Kostenlos', rang: 0 } }), T0),
      T0,
    )
    expect(p).toMatchObject({ rank: 0, loggedIn: true, email: 'a@b.ch' })
  })

  it('Abo: gilt 14 Tage nach der letzten Prüfung, dann Gratis', () => {
    const s = toStored(hub(), T0)
    expect(storedExpiry(s)).toBe(T0 + GRACE_DAYS * DAY)
    expect(effectivePlan(s, T0 + 13 * DAY).rank).toBe(2)
    const spaeter = effectivePlan(s, T0 + 14 * DAY)
    expect(spaeter).toMatchObject({
      rank: 0,
      reason: 'expired',
      loggedIn: true,
      expiredBy: 'grace',
      lapsedTierKey: 'plus',
    })
  })

  it('Freischaltung: endet spätestens mit gueltigBis', () => {
    const bis = new Date(T0 + 3 * DAY).toISOString()
    const s = toStored(hub({ gueltigBis: bis }), T0)
    expect(effectivePlan(s, T0 + 3 * DAY - 1)).toMatchObject({ rank: 2, validUntil: T0 + 3 * DAY })
    expect(effectivePlan(s, T0 + 3 * DAY)).toMatchObject({ rank: 0, expiredBy: 'validUntil' })
  })

  it('gueltigBis nach der Karenz ändert nichts an der Karenz', () => {
    const bis = new Date(T0 + 60 * DAY).toISOString()
    expect(storedExpiry(toStored(hub({ gueltigBis: bis }), T0))).toBe(T0 + GRACE_DAYS * DAY)
  })

  it('Prüfzeit weit in der Zukunft (Uhr zurückgestellt): nicht gültig', () => {
    const s = toStored(hub(), T0 + 5 * DAY)
    expect(effectivePlan(s, T0).rank).toBe(0)
  })
})

describe('Ablage', () => {
  it('Round-trip', () => {
    const s = toStored(hub({ gueltigBis: new Date(T0 + DAY).toISOString() }), T0)
    expect(parseStored(serializeStored(s))).toEqual(s)
  })

  it('verwirft Beschädigtes', () => {
    expect(parseStored(null)).toBeNull()
    expect(parseStored('{kaputt')).toBeNull()
    expect(parseStored(JSON.stringify({ rank: 2 }))).toBeNull()
  })
})

describe('Bevor der Hub je geantwortet hat', () => {
  it('ohne Grenze bis 14 Tage nach dem ersten Start, danach nicht mehr', () => {
    expect(unsettledUntil(null, T0, T0 + DAY)).toBe(T0 + GRACE_DAYS * DAY)
    expect(unsettledUntil(null, T0, T0 + GRACE_DAYS * DAY)).toBeNull()
  })

  it('mit gespeicherter Antwort gilt der Tarif, nicht diese Frist', () => {
    expect(unsettledUntil(toStored(hub(), T0), T0, T0 + DAY)).toBeNull()
  })

  it('unbekannter oder zukünftiger erster Start zählt nicht', () => {
    expect(unsettledUntil(null, null, T0)).toBeNull()
    expect(unsettledUntil(null, T0 + 5 * DAY, T0)).toBeNull()
  })

  it('liest den ersten Start aus der Ablage', () => {
    expect(parseFirstSeen(String(T0))).toBe(T0)
    expect(parseFirstSeen(null)).toBeNull()
    expect(parseFirstSeen('kaputt')).toBeNull()
  })
})
