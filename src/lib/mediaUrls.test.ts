import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MediaUrlCache } from './mediaUrls'

const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${Math.random()}`)
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('MediaUrlCache', () => {
  it('lädt jede Datei nur einmal und teilt die URL', async () => {
    const load = vi.fn(async () => blob)
    const cache = new MediaUrlCache(load, 100)
    const [a, b] = await Promise.all([cache.acquire('h'), cache.acquire('h')])
    expect(a).toBe(b)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('gibt die URL erst frei, wenn die letzte Referenz weg und die Wartezeit um ist', async () => {
    const cache = new MediaUrlCache(async () => blob, 100)
    const url = await cache.acquire('h')
    await cache.acquire('h')
    cache.release('h')
    vi.advanceTimersByTime(200)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()

    cache.release('h')
    vi.advanceTimersByTime(99)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(url)
    expect(cache.size).toBe(0)
  })

  it('erneute Anforderung in der Wartezeit behält die URL', async () => {
    const load = vi.fn(async () => blob)
    const cache = new MediaUrlCache(load, 100)
    const first = await cache.acquire('h')
    cache.release('h')
    vi.advanceTimersByTime(50)
    const second = await cache.acquire('h')
    vi.advanceTimersByTime(500)
    expect(second).toBe(first)
    expect(load).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
  })

  it('liefert null für fehlende oder nicht lesbare Dateien', async () => {
    const cache = new MediaUrlCache(async (h) => {
      if (h === 'kaputt') throw new Error('x')
      return null
    }, 100)
    expect(await cache.acquire('fehlt')).toBeNull()
    expect(await cache.acquire('kaputt')).toBeNull()
  })

  it('gibt eine URL sofort frei, wenn sie erst nach dem Verwerfen fertig wird', async () => {
    let resolve!: (b: Blob) => void
    const cache = new MediaUrlCache(() => new Promise<Blob>((r) => (resolve = r)), 10)
    const pending = cache.acquire('h')
    cache.release('h')
    vi.advanceTimersByTime(10)
    resolve(blob)
    expect(await pending).toBeNull()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
  })
})
