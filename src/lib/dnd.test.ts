import { describe, expect, it } from 'vitest'
import type { DragEvent } from 'react'
import {
  CASE_DND_MIME,
  TAG_DND_MIME,
  getTagDragData,
  isCaseDrag,
  isTagDrag,
  setCaseDragData,
  setTagDragData,
} from './dnd'

/** Minimaler DataTransfer-Ersatz (Node hat keinen). */
function fakeDrag(): DragEvent {
  const store = new Map<string, string>()
  const dataTransfer = {
    effectAllowed: 'none',
    setData: (type: string, value: string) => void store.set(type, value),
    getData: (type: string) => store.get(type) ?? '',
    get types() {
      return [...store.keys()]
    },
  }
  return { dataTransfer } as unknown as DragEvent
}

describe('Drag & Drop fürs Tagging', () => {
  it('Tag-Drag trägt nur den Tag-Typ und liefert Kategorie + Wert zurück', () => {
    const e = fakeDrag()
    setTagDragData(e, { groupId: 'g', value: 'Gehirn' })
    expect(e.dataTransfer.types).toEqual([TAG_DND_MIME])
    expect(isTagDrag(e)).toBe(true)
    expect(isCaseDrag(e)).toBe(false)
    expect(getTagDragData(e)).toEqual({ groupId: 'g', value: 'Gehirn' })
  })

  it('Kachel-Drag ist kein Tag-Drag (Richtungen bleiben getrennt)', () => {
    const e = fakeDrag()
    setCaseDragData(e, ['a'])
    expect(e.dataTransfer.types).toEqual([CASE_DND_MIME])
    expect(isTagDrag(e)).toBe(false)
    expect(getTagDragData(e)).toBeNull()
  })

  it('kaputte Tag-Daten ergeben null', () => {
    const e = fakeDrag()
    e.dataTransfer.setData(TAG_DND_MIME, '{"groupId":1}')
    expect(getTagDragData(e)).toBeNull()
  })
})
