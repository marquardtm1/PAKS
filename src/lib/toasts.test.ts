import { describe, expect, it } from 'vitest'
import {
  MAX_TOASTS,
  TOAST_ACTION_MS,
  TOAST_MS,
  pushToast,
  removeToast,
  toastDuration,
  type Toast,
} from './toasts'

const toast = (id: number, kind: Toast['kind'] = 'info', text = `t${id}`): Toast => ({ id, kind, text })

describe('Meldungen', () => {
  it('Dauer je Art', () => {
    expect(toastDuration({ kind: 'error' })).toBeNull()
    expect(toastDuration({ kind: 'warning' })).toBeNull()
    expect(toastDuration({ kind: 'info' })).toBe(TOAST_MS)
    expect(toastDuration({ kind: 'success' })).toBe(TOAST_MS)
    expect(toastDuration({ kind: 'info', action: { label: 'x', run: () => {} } })).toBe(TOAST_ACTION_MS)
    expect(toastDuration({ kind: 'warning', action: { label: 'x', run: () => {} } })).toBeNull()
  })

  it('stapeln sich, neueste unten', () => {
    const list = pushToast(pushToast([], toast(1)), toast(2))
    expect(list.map((x) => x.id)).toEqual([1, 2])
  })

  it('gleiche Meldung wird nicht verdoppelt, sondern rückt ans Ende', () => {
    let list = pushToast([], toast(1, 'info', 'A'))
    list = pushToast(list, toast(2, 'info', 'B'))
    list = pushToast(list, toast(3, 'info', 'A'))
    expect(list.map((x) => x.id)).toEqual([2, 3])
  })

  it('über der Höchstzahl fällt zuerst die älteste, die von selbst verschwände', () => {
    let list: Toast[] = [toast(1, 'warning')]
    for (let i = 2; i <= MAX_TOASTS + 1; i++) list = pushToast(list, toast(i))
    expect(list).toHaveLength(MAX_TOASTS)
    expect(list.map((x) => x.id)).toEqual([1, 3, 4, 5, 6])
  })

  it('nur stehende Meldungen: die älteste fällt', () => {
    let list: Toast[] = []
    for (let i = 1; i <= MAX_TOASTS + 1; i++) list = pushToast(list, toast(i, 'error'))
    expect(list.map((x) => x.id)).toEqual([2, 3, 4, 5, 6])
  })

  it('wegklicken', () => {
    const list = pushToast(pushToast([], toast(1)), toast(2))
    expect(removeToast(list, 1).map((x) => x.id)).toEqual([2])
  })
})
