import { describe, expect, it } from 'vitest'
import { dominantGradientColor, readMedia, readPresentation, readingOrder, resolvePart } from './read'
import { sniffFile } from './zip'
import { makePptx, pic, run, testXml, textBox, title, xfrm } from './testing'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
const read = async (bytes: Uint8Array) => {
  const r = await readPresentation(bytes, testXml)
  if (!r.ok) throw new Error(r.error)
  return r.deck
}

describe('PowerPoint lesen (#44)', () => {
  it('erkennt ZIP, alte .ppt und anderes', () => {
    expect(sniffFile(new Uint8Array([0x50, 0x4b, 3, 4]))).toBe('zip')
    expect(sniffFile(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).toBe('legacy')
    expect(sniffFile(new Uint8Array([1, 2, 3, 4]))).toBe('other')
  })

  it('alte .ppt, Vorlage und anderes ZIP werden abgewiesen', async () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])
    expect(await readPresentation(ole, testXml)).toEqual({ ok: false, error: 'legacy' })
    const tpl = makePptx([{ file: 'slide1.xml', tree: title('A') }], {}, { template: true })
    expect(await readPresentation(tpl, testXml)).toEqual({ ok: false, error: 'template' })
    const { zipSync, strToU8 } = await import('fflate')
    const other = zipSync({ 'word/document.xml': strToU8('<x/>') })
    expect(await readPresentation(other, testXml)).toEqual({ ok: false, error: 'notPresentation' })
  })

  it('Reihenfolge aus der Präsentation, nicht aus den Dateinamen', async () => {
    const deck = await read(
      makePptx([
        { file: 'slide7.xml', tree: title('Erste') },
        { file: 'slide2.xml', tree: title('Zweite'), hidden: true },
      ]),
    )
    expect(deck.slides.map((s) => [s.number, s.title, s.hidden])).toEqual([
      [1, 'Erste', false],
      [2, 'Zweite', true],
    ])
  })

  it('Hintergrund: Folie, Layout, Master, Designfarben mit Helligkeit', async () => {
    const scheme = { dk1: '000000', lt1: 'FFFFFF', dk2: '1F2A44', lt2: 'E7E6E6', accent1: '4472C4' }
    const solid = (inner: string) => `<p:bgPr><a:solidFill>${inner}</a:solidFill></p:bgPr>`
    const deck = await read(
      makePptx(
        [
          { file: 'slide1.xml', tree: title('A'), bg: solid('<a:srgbClr val="112233"/>') },
          { file: 'slide2.xml', tree: title('B') },
          { file: 'slide3.xml', tree: title('C'), bg: solid('<a:schemeClr val="tx2"><a:lumMod val="50000"/></a:schemeClr>') },
          {
            file: 'slide4.xml',
            tree: title('D'),
            bg: '<p:bgPr><a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="000000"/></a:gs><a:gs pos="80000"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="00FF00"/></a:gs></a:gsLst></a:gradFill></p:bgPr>',
          },
          {
            file: 'slide5.xml',
            tree: title('E'),
            bg: '<p:bgPr><a:blipFill><a:blip r:embed="b"/></a:blipFill></p:bgPr>',
            rels: [{ id: 'b', type: 'image', target: '../media/bg.jpg' }],
          },
          { file: 'slide6.xml', tree: title('F'), bg: '<p:bgRef idx="1001"><a:schemeClr val="accent1"/></p:bgRef>' },
        ],
        {},
        { master: { bg: solid('<a:schemeClr val="bg1"/>'), scheme, clrMap: { bg1: 'dk1' } } },
      ),
    )
    const bg = deck.slides.map((s) => s.background)
    expect(bg[0]).toEqual({ kind: 'solid', color: '#112233' })
    expect(bg[1]).toEqual({ kind: 'solid', color: '#000000' }) // Master, bg1 → dk1
    expect(bg[2]).toEqual({ kind: 'solid', color: '#101522' }) // dk2 halb so hell
    expect(bg[3]?.kind).toBe('gradient')
    expect(dominantGradientColor((bg[3] as { stops: { pos: number; color: string }[] }).stops)).toBe('#ff0000')
    expect(bg[4]).toEqual({ kind: 'image', path: 'ppt/media/bg.jpg', mime: 'image/jpeg' })
    expect(bg[5]).toEqual({ kind: 'solid', color: '#4472c4' })
    // Layout vor Master; ohne Hintergrund irgendwo: bg1 des Designs
    const layout = await read(makePptx([{ file: 'slide1.xml', tree: title('A') }], {}, { master: { layoutBg: solid('<a:srgbClr val="ABCDEF"/>'), scheme } }))
    expect(layout.slides[0].background).toEqual({ kind: 'solid', color: '#abcdef' })
    const plain = await read(makePptx([{ file: 'slide1.xml', tree: title('A') }], {}, { master: { scheme } }))
    expect(plain.slides[0].background).toEqual({ kind: 'solid', color: '#ffffff' })
  })

  it('Foliengröße aus sldSz, sonst 16:9', async () => {
    expect((await read(makePptx([{ file: 'slide1.xml', tree: title('A') }]))).slideSize).toEqual({ w: 12192000, h: 6858000 })
    const deck = await read(makePptx([{ file: 'slide1.xml', tree: title('A') }], {}, { slideSize: { w: 9144000, h: 6858000 } }))
    expect(deck.slideSize).toEqual({ w: 9144000, h: 6858000 })
  })

  it('Text: Aufzählungen, Ebenen, Umbrüche; Fußzeile und Foliennummer entfallen', async () => {
    const deck = await read(
      makePptx([
        {
          file: 'slide1.xml',
          tree:
            title('Fall&#11;3') +
            textBox([run('Befund'), `<a:pPr lvl="1"/>${run('Detail')}`, `<a:pPr><a:buNone/></a:pPr>${run('ohne')}`], { ph: 'body' }) +
            textBox([`${run('Zeile 1')}<a:br/>${run('Zeile 2')}`], { at: [0, 5000] }) +
            textBox([run('Seite 3')], { ph: 'sldNum' }) +
            textBox([run('Klinik XY')], { ph: 'ftr' }),
        },
      ]),
    )
    const s = deck.slides[0]
    expect(s.title).toBe('Fall 3')
    expect(s.texts).toEqual(['• Befund\n  • Detail\nohne', 'Zeile 1\nZeile 2'])
  })

  it('Notizen: nur der Textkörper, nicht die Seitenzahl', async () => {
    const deck = await read(
      makePptx([
        {
          file: 'slide1.xml',
          tree: title('A'),
          notes: textBox([run('Merke: DWI')], { ph: 'body' }) + textBox([run('1')], { ph: 'sldNum' }),
        },
      ]),
    )
    expect(deck.slides[0].notes).toBe('Merke: DWI')
  })

  it('Tabellen als Text, Zellen mit |', async () => {
    const tbl = `<p:graphicFrame><p:nvGraphicFramePr/>${xfrm(0, 0, 10, 10).replace(/a:xfrm/g, 'p:xfrm')}<a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody><a:p>${run('T1')}</a:p></a:txBody></a:tc><a:tc><a:txBody><a:p>${run('hyperintens')}</a:p></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`
    const deck = await read(makePptx([{ file: 'slide1.xml', tree: tbl }]))
    expect(deck.slides[0].texts).toEqual(['T1 | hyperintens'])
  })

  it('Bilder: Zuschnitt, Drehung, Spiegelung, nicht darstellbare Formate', async () => {
    const deck = await read(
      makePptx(
        [
          {
            file: 'slide1.xml',
            tree:
              pic('rId1', 0, 0, { crop: '<a:srcRect l="10000" t="5000" r="-2000"/>', xfrmAttrs: ' rot="5400000" flipH="1"' }) +
              pic('rId2', 200, 0, { xfrmAttrs: ' rot="1800000"' }) +
              pic('rId3', 400, 0),
            rels: [
              { id: 'rId1', type: 'image', target: '../media/image1.png' },
              { id: 'rId2', type: 'image', target: '../media/image2.jpeg' },
              { id: 'rId3', type: 'image', target: '../media/image3.emf' },
            ],
          },
        ],
        { 'ppt/media/image1.png': PNG },
      ),
    )
    const [a, b] = deck.slides[0].images
    expect(a).toMatchObject({ path: 'ppt/media/image1.png', mime: 'image/png', quarterTurns: 1, flipH: true, freeRotation: false })
    expect(a.crop).toEqual({ l: 0.1, t: 0.05, r: 0, b: 0 })
    expect(b).toMatchObject({ mime: 'image/jpeg', quarterTurns: 0, freeRotation: true })
    expect(deck.slides[0].skippedImages).toBe(1)
  })

  it('Bilder in Leserichtung, auch in Gruppen', async () => {
    const group = `<p:grpSp><p:nvGrpSpPr/><p:grpSpPr><a:xfrm><a:off x="0" y="1000"/><a:ext cx="200" cy="100"/><a:chOff x="0" y="0"/><a:chExt cx="200" cy="100"/></a:xfrm></p:grpSpPr>${pic('rId3', 100, 0)}${pic('rId2', 0, 0)}</p:grpSp>`
    const deck = await read(
      makePptx([
        {
          file: 'slide1.xml',
          tree: group + pic('rId1', 500, 20),
          rels: [1, 2, 3].map((n) => ({ id: `rId${n}`, type: 'image' as const, target: `../media/i${n}.png` })),
        },
      ]),
    )
    expect(deck.slides[0].images.map((i) => i.path)).toEqual(['ppt/media/i1.png', 'ppt/media/i2.png', 'ppt/media/i3.png'])
  })

  it('Leserichtung: leicht versetzte Bilder nebeneinander gelten als eine Zeile', () => {
    const box = (x: number, y: number) => ({ box: { x, y, w: 100, h: 100 }, id: `${x}/${y}` })
    expect(readingOrder([box(200, 10), box(0, 0), box(0, 200)]).map((b) => b.id)).toEqual(['0/0', '200/10', '0/200'])
  })

  it('Videos: eingebettet mit Vorschaubild, verknüpft und Ton gezählt', async () => {
    const video = (embed: string, link: string, poster: string) =>
      `<p:pic><p:nvPicPr><p:cNvPr id="5" name="V"/><p:cNvPicPr/><p:nvPr><a:videoFile r:link="${link}"/><p:extLst><p:ext uri="x"><p14:media r:embed="${embed}"/></p:ext></p:extLst></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="${poster}"/></p:blipFill><p:spPr>${xfrm(0, 0, 10, 10)}</p:spPr></p:pic>`
    const linked = `<p:pic><p:nvPicPr><p:cNvPr id="6" name="L"/><p:cNvPicPr/><p:nvPr><a:videoFile r:link="rId9"/></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="rId3"/></p:blipFill><p:spPr/></p:pic>`
    const audio = `<p:pic><p:nvPicPr><p:cNvPr id="7" name="A"/><p:cNvPicPr/><p:nvPr><a:audioFile r:link="rId8"/></p:nvPr></p:nvPicPr><p:blipFill/><p:spPr/></p:pic>`
    const deck = await read(
      makePptx(
        [
          {
            file: 'slide1.xml',
            tree: video('rId1', 'rId2', 'rId3') + linked + audio + video('rId4', 'rId4', 'rId3'),
            rels: [
              { id: 'rId1', type: 'media', target: '../media/media1.mp4' },
              { id: 'rId2', type: 'video', target: '../media/media1.mp4' },
              { id: 'rId3', type: 'image', target: '../media/poster.png' },
              { id: 'rId4', type: 'media', target: '../media/media2.wmv' },
              { id: 'rId8', type: 'audio', target: '../media/a.m4a' },
              { id: 'rId9', type: 'video', target: 'file:///C:/film.mp4', external: true },
            ],
          },
        ],
        { 'ppt/media/media1.mp4': new Uint8Array(1234) },
      ),
    )
    const s = deck.slides[0]
    expect(s.videos).toHaveLength(1)
    expect(s.videos[0]).toMatchObject({ path: 'ppt/media/media1.mp4', mime: 'video/mp4', size: 1234 })
    expect(s.videos[0].poster?.path).toBe('ppt/media/poster.png')
    expect(s.images).toHaveLength(0)
    expect(s.linkedMedia).toBe(1)
    expect(s.audio).toBe(1)
    expect(s.unsupportedVideos).toBe(1)
  })

  it('Medien gezielt holen; Pfade auflösen', async () => {
    const bytes = makePptx([{ file: 'slide1.xml', tree: '' }], { 'ppt/media/image1.png': PNG })
    const media = await readMedia(bytes, ['ppt/media/image1.png'])
    expect([...media.keys()]).toEqual(['ppt/media/image1.png'])
    expect(resolvePart('ppt/slides/', '../media/a%20b.png')).toBe('ppt/media/a b.png')
    expect(resolvePart('ppt/slides/', '/ppt/media/x.png')).toBe('ppt/media/x.png')
  })
})
