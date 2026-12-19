import { describe, expect, it } from 'vitest'
import { isExternalFileDrag, planFileDrop } from './fileDrop'
import { CASE_DND_MIME, TAG_DND_MIME } from './dnd'

const file = (name: string, type: string) => new File(['x'], name, { type })
const img = (n = 'a.png') => file(n, 'image/png')
const vid = (n = 'v.mp4') => file(n, 'video/mp4')
const pdf = () => file('d.pdf', 'application/pdf')

describe('isExternalFileDrag', () => {
  it('erkennt Dateien von außen', () => {
    expect(isExternalFileDrag(['Files'])).toBe(true)
  })
  it('ignoriert interne Drags, auch wenn der Browser „Files" mitmeldet', () => {
    expect(isExternalFileDrag([CASE_DND_MIME])).toBe(false)
    expect(isExternalFileDrag(['Files', CASE_DND_MIME])).toBe(false)
    expect(isExternalFileDrag(['Files', TAG_DND_MIME])).toBe(false)
    expect(isExternalFileDrag(['text/plain'])).toBe(false)
  })
})

describe('planFileDrop', () => {
  it('eine Präsentation → PowerPoint-Import; alte .ppt → Hinweis; mehrere → einzeln', () => {
    const p = file('Fälle.pptx', '')
    expect(planFileDrop([p])).toEqual({ kind: 'presentation', file: p })
    expect(planFileDrop([file('alt.PPT', 'application/vnd.ms-powerpoint')])).toEqual({ kind: 'legacyPresentation' })
    expect(planFileDrop([p, img()])).toEqual({ kind: 'presentationsOneByOne' })
    expect(planFileDrop([p, file('b.pptx', '')])).toEqual({ kind: 'presentationsOneByOne' })
  })
  it('ein Bild → Formular, Register Bild', () => {
    const f = img()
    expect(planFileDrop([f])).toEqual({ kind: 'form', file: f, register: 'case', rejected: 0 })
  })
  it('ein Video → Formular, Register Video', () => {
    const f = vid()
    expect(planFileDrop([f])).toMatchObject({ kind: 'form', file: f, register: 'video' })
  })
  it('ein Bild neben fremden Dateien → Formular, fremde gezählt', () => {
    expect(planFileDrop([pdf(), img(), pdf()])).toMatchObject({ kind: 'form', rejected: 2 })
  })
  it('mehrere Bilder → Import', () => {
    const a = img('a.png')
    const b = img('b.png')
    expect(planFileDrop([a, b])).toEqual({
      kind: 'import',
      files: [a, b],
      skippedVideos: 0,
      rejected: 0,
    })
  })
  it('Bilder und Videos → Import nur mit Bildern, Videos gezählt', () => {
    expect(planFileDrop([img(), vid(), pdf()])).toMatchObject({
      kind: 'import',
      skippedVideos: 1,
      rejected: 1,
    })
  })
  it('nur fremde Dateien → abgelehnt', () => {
    expect(planFileDrop([pdf()])).toEqual({ kind: 'reject', videosOnly: false })
    expect(planFileDrop([])).toEqual({ kind: 'reject', videosOnly: false })
  })
  it('mehrere Videos ohne Bild → abgelehnt mit Video-Hinweis', () => {
    expect(planFileDrop([vid(), vid()])).toEqual({ kind: 'reject', videosOnly: true })
  })
})
