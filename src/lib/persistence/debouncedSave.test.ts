import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDebouncedSaver, flushOnLeave } from './debouncedSave'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('verzögertes Speichern', () => {
  it('fasst schnelle Änderungen zusammen und schreibt nach der Verzögerung den letzten Stand', () => {
    const save = vi.fn()
    const saver = createDebouncedSaver<number>(save, 400)
    saver.schedule(1)
    vi.advanceTimersByTime(300)
    saver.schedule(2)
    vi.advanceTimersByTime(399)
    expect(save).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(save).toHaveBeenCalledExactlyOnceWith(2)
    expect(saver.hasPending).toBe(false)
  })

  it('flush schreibt sofort und nur einmal', () => {
    const save = vi.fn()
    const saver = createDebouncedSaver<number>(save, 400)
    saver.schedule(7)
    expect(saver.flush()).toBe(true)
    expect(save).toHaveBeenCalledExactlyOnceWith(7)
    vi.advanceTimersByTime(1000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(saver.flush()).toBe(false)
  })

  it('cancel verwirft ohne zu schreiben', () => {
    const save = vi.fn()
    const saver = createDebouncedSaver<number>(save, 400)
    saver.schedule(1)
    saver.cancel()
    vi.advanceTimersByTime(1000)
    expect(save).not.toHaveBeenCalled()
  })
})

describe('beim Verlassen der Seite', () => {
  function targets() {
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState })
    const win = new EventTarget()
    return { doc, win }
  }

  it('speichert Ausstehendes bei visibilitychange → hidden und bei pagehide', () => {
    const save = vi.fn()
    const saver = createDebouncedSaver<number>(save, 400)
    const t = targets()
    const off = flushOnLeave(() => saver.flush(), t)

    saver.schedule(1)
    t.doc.dispatchEvent(new Event('visibilitychange')) // noch sichtbar
    expect(save).not.toHaveBeenCalled()
    t.doc.visibilityState = 'hidden'
    t.doc.dispatchEvent(new Event('visibilitychange'))
    expect(save).toHaveBeenCalledExactlyOnceWith(1)

    saver.schedule(2)
    t.win.dispatchEvent(new Event('pagehide'))
    expect(save).toHaveBeenLastCalledWith(2)

    off()
    saver.schedule(3)
    t.win.dispatchEvent(new Event('pagehide'))
    expect(save).toHaveBeenCalledTimes(2)
  })
})
