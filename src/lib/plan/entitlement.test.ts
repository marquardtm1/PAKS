import { describe, expect, it } from 'vitest'
import {
  consentNeeded,
  effectivePlan,
  GRACE_DAYS,
  parseHubEntitlement,
  parseStored,
  serializeStored,
  storedExpiry,
  toStored,
  type HubEntitlement,
} from './entitlement'
import { FREE_RANK, GUEST_RANK } from './features'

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
    agb: null,
    ...partial,
  }
}

const abgemeldet = () => hub({ angemeldet: false, email: null, tarif: { key: 'free', name: 'Kostenlos', rang: 0 } })
const gratis = () => hub({ tarif: { key: 'free', name: 'Kostenlos', rang: 0 } })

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

  it('liest die AGB-Zustimmung; fehlt das Feld (älterer Hub) oder ist es unbekannt → null', () => {
    expect(parseHubEntitlement({ ...hub(), agb: 'veraltet' })?.agb).toBe('veraltet')
    expect(parseHubEntitlement({ ...hub(), agb: 'fehlt' })?.agb).toBe('fehlt')
    const { agb: _weg, ...ohneFeld } = hub()
    expect(parseHubEntitlement(ohneFeld)?.agb).toBeNull()
    expect(parseHubEntitlement({ ...hub(), agb: 'vielleicht' })?.agb).toBeNull()
  })
})

describe('Hinweis auf die AGB-Zustimmung', () => {
  it('nur angemeldet und bei älterer oder fehlender Zustimmung', () => {
    expect(consentNeeded(hub({ agb: 'veraltet' }))).toBe(true)
    expect(consentNeeded(hub({ agb: 'fehlt' }))).toBe(true)
    expect(consentNeeded(hub({ agb: 'aktuell' }))).toBe(false)
    expect(consentNeeded(hub({ agb: null }))).toBe(false)
    expect(consentNeeded({ ...abgemeldet(), agb: 'fehlt' })).toBe(false)
    expect(consentNeeded(null)).toBe(false)
  })
})

describe('ohne Konto', () => {
  it('noch nie geprüft: ohne Konto (keine Frist bis zur ersten Antwort)', () => {
    const p = effectivePlan(null, T0)
    expect(p).toMatchObject({ rank: GUEST_RANK, hasAccount: false, tierKey: 'guest', reason: 'none' })
  })

  it('Hub meldet „nicht angemeldet“, nie angemeldet gewesen: ohne Konto', () => {
    const p = effectivePlan(toStored(abgemeldet(), T0), T0)
    expect(p).toMatchObject({ rank: GUEST_RANK, loggedIn: false, hasAccount: false, reason: 'current' })
  })

  it('ohne Hub gibt es kein Konto: Gratis', () => {
    expect(effectivePlan(null, T0, false)).toMatchObject({ rank: FREE_RANK, hasAccount: true })
  })
})

describe('einmal angemeldet: Gratis bleibt', () => {
  it('angemeldet mit Gratis-Tarif: Rang 0, angemeldet', () => {
    const p = effectivePlan(toStored(gratis(), T0), T0)
    expect(p).toMatchObject({ rank: FREE_RANK, loggedIn: true, hasAccount: true, email: 'a@b.ch' })
  })

  it('Sitzung abgelaufen („nicht angemeldet“ nach Anmeldung): weiter Gratis', () => {
    const vorher = toStored(gratis(), T0)
    const nachher = toStored(abgemeldet(), T0 + DAY, vorher)
    expect(nachher.hasAccount).toBe(true)
    expect(effectivePlan(nachher, T0 + DAY)).toMatchObject({
      rank: FREE_RANK,
      loggedIn: false,
      hasAccount: true,
    })
  })

  it('bleibt über viele Antworten „nicht angemeldet“ und lange offline erhalten', () => {
    let s = toStored(gratis(), T0)
    for (let i = 1; i <= 3; i++) s = toStored(abgemeldet(), T0 + i * DAY, s)
    expect(effectivePlan(s, T0 + 400 * DAY).rank).toBe(FREE_RANK)
  })

  it('Abmelden in PAKS (Stand gelöscht): wieder ohne Konto', () => {
    // PlanProvider entfernt beim Abmelden den gespeicherten Stand; die
    // nächste Antwort „nicht angemeldet“ kennt dann kein früheres Konto.
    expect(effectivePlan(null, T0).rank).toBe(GUEST_RANK)
    expect(effectivePlan(toStored(abgemeldet(), T0, null), T0).rank).toBe(GUEST_RANK)
  })
})

describe('bezahlter Tarif und Karenz', () => {
  it('Abo: gilt 14 Tage nach der letzten Prüfung, dann Gratis (nicht ohne Konto)', () => {
    const s = toStored(hub(), T0)
    expect(storedExpiry(s)).toBe(T0 + GRACE_DAYS * DAY)
    expect(effectivePlan(s, T0 + 13 * DAY).rank).toBe(2)
    const spaeter = effectivePlan(s, T0 + 14 * DAY)
    expect(spaeter).toMatchObject({
      rank: FREE_RANK,
      hasAccount: true,
      reason: 'expired',
      loggedIn: true,
      expiredBy: 'grace',
      lapsedTierKey: 'plus',
    })
  })

  it('Freischaltung: endet spätestens mit gueltigBis, danach Gratis', () => {
    const bis = new Date(T0 + 3 * DAY).toISOString()
    const s = toStored(hub({ gueltigBis: bis }), T0)
    expect(effectivePlan(s, T0 + 3 * DAY - 1)).toMatchObject({ rank: 2, validUntil: T0 + 3 * DAY })
    expect(effectivePlan(s, T0 + 3 * DAY)).toMatchObject({ rank: FREE_RANK, expiredBy: 'validUntil' })
  })

  it('gueltigBis nach der Karenz ändert nichts an der Karenz', () => {
    const bis = new Date(T0 + 60 * DAY).toISOString()
    expect(storedExpiry(toStored(hub({ gueltigBis: bis }), T0))).toBe(T0 + GRACE_DAYS * DAY)
  })

  it('Prüfzeit weit in der Zukunft (Uhr zurückgestellt): nicht gültig, aber Gratis', () => {
    const s = toStored(hub(), T0 + 5 * DAY)
    expect(effectivePlan(s, T0).rank).toBe(FREE_RANK)
  })

  it('Plus, dann Sitzung abgelaufen: sofort Gratis, nicht ohne Konto', () => {
    const plus = toStored(hub(), T0)
    const s = toStored(abgemeldet(), T0 + DAY, plus)
    expect(effectivePlan(s, T0 + DAY)).toMatchObject({ rank: FREE_RANK, hasAccount: true })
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
    expect(parseStored(JSON.stringify({ ...toStored(hub(), T0), hasAccount: 'ja' }))).toBeNull()
  })

  it('Stand ohne Merkmal (vor dieser Version): angemeldet heißt Konto', () => {
    const alt = (loggedIn: boolean) => {
      const { hasAccount: _drop, ...rest } = toStored(loggedIn ? gratis() : abgemeldet(), T0)
      void _drop
      return JSON.stringify(rest)
    }
    expect(parseStored(alt(true))?.hasAccount).toBe(true)
    expect(parseStored(alt(false))?.hasAccount).toBe(false)
  })
})
