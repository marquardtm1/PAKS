import { describe, expect, it } from 'vitest'
import {
  checkEntitlement,
  currentReturnUrl,
  ENTITLEMENT_PATH,
  loginUrl,
  registerUrl,
  purchaseUrl,
  consentUrl,
  normalizeHubUrl,
} from './hubClient'

const BASE = 'https://my.example.com'

function fakeFetch(respond: () => Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = []
  const impl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return respond()
  }) as unknown as typeof fetch
  return { impl, calls }
}

const GUT = {
  version: 1,
  angemeldet: true,
  email: 'a@b.ch',
  tarif: { key: 'plus', name: 'Plus', rang: 2 },
  gueltigBis: null,
  geprueftAm: '2027-01-10T12:00:00.000Z',
}

describe('normalizeHubUrl', () => {
  it('normalisiert und verwirft Ungültiges', () => {
    expect(normalizeHubUrl(' https://my.example.com/ ')).toBe(BASE)
    expect(normalizeHubUrl('http://localhost:3001')).toBe('http://localhost:3001')
    expect(normalizeHubUrl('')).toBeNull()
    expect(normalizeHubUrl(undefined)).toBeNull()
    expect(normalizeHubUrl('ftp://x')).toBeNull()
    expect(normalizeHubUrl('kein url')).toBeNull()
  })
})

describe('checkEntitlement', () => {
  it('fragt mit Cookie und ohne Cache', async () => {
    const { impl, calls } = fakeFetch(async () => Response.json(GUT))
    const r = await checkEntitlement(BASE, impl)
    expect(r.kind).toBe('ok')
    expect(calls[0].url).toBe(BASE + ENTITLEMENT_PATH)
    expect(calls[0].init).toMatchObject({ credentials: 'include', cache: 'no-store' })
  })

  it('503 heißt „unbekannt“, nicht „abgemeldet“', async () => {
    const { impl } = fakeFetch(async () => Response.json({ fehler: 'x' }, { status: 503 }))
    expect((await checkEntitlement(BASE, impl)).kind).toBe('unavailable')
  })

  it('Netzfehler und kaputte Antworten heißen „unbekannt“', async () => {
    const netz = fakeFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    expect((await checkEntitlement(BASE, netz.impl)).kind).toBe('unavailable')
    const html = fakeFetch(async () => new Response('<html>', { status: 200 }))
    expect((await checkEntitlement(BASE, html.impl)).kind).toBe('unavailable')
    const fremd = fakeFetch(async () => Response.json({ ok: true }))
    expect((await checkEntitlement(BASE, fremd.impl)).kind).toBe('unavailable')
  })
})

describe('Adressen', () => {
  it('Login mit kodiertem Rücksprung ohne Anker', () => {
    const ret = currentReturnUrl({
      origin: 'https://paks.example.com',
      pathname: '/',
      search: '?heute=2027-01-01',
    })
    expect(ret).toBe('https://paks.example.com/?heute=2027-01-01')
    expect(loginUrl(BASE, ret)).toBe(
      `${BASE}/login?redirect=${encodeURIComponent('https://paks.example.com/?heute=2027-01-01')}`,
    )
    expect(registerUrl(BASE, ret)).toBe(
      `${BASE}/registrierung?redirect=${encodeURIComponent('https://paks.example.com/?heute=2027-01-01')}`,
    )
    expect(purchaseUrl(BASE, ret)).toBe(
      `${BASE}/kaufen/paks?redirect=${encodeURIComponent('https://paks.example.com/?heute=2027-01-01')}`,
    )
    expect(consentUrl(BASE, ret)).toBe(
      `${BASE}/zustimmung?redirect=${encodeURIComponent('https://paks.example.com/?heute=2027-01-01')}`,
    )
  })
})
