/**
 * PDF einer Präsentation lesen und Seiten zeichnen (#44, „Ganze Folie“).
 * Nur im Browser: pdf.js wird erst geladen, wenn ein PDF gewählt wird
 * (eigener Teil des Builds, lokal ausgeliefert, kein CDN), der Worker läuft
 * getrennt. Ohne CMaps und Standardschriften aus dem Netz — PowerPoint
 * bettet die Schriften ins PDF ein. Das PDF bleibt nur im Speicher.
 */
import type { PdfPageInfo } from './pdfMatch'

export type PdfOpenError = 'password' | 'damaged'

export interface PdfDocument {
  pages: PdfPageInfo[]
  /** Seite (0-basiert) mit dieser langen Kante zeichnen. */
  render: (index: number, longEdge: number) => Promise<HTMLCanvasElement>
  destroy: () => void
}

async function loadPdfjs() {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs
}

export async function openPdf(
  bytes: Uint8Array,
): Promise<{ ok: true; doc: PdfDocument } | { ok: false; error: PdfOpenError }> {
  const pdfjs = await loadPdfjs()
  // Kopie: pdf.js übergibt die Bytes an den Worker (das Original würde leer).
  const task = pdfjs.getDocument({ data: bytes.slice(), enableXfa: false })
  let pdf: Awaited<typeof task.promise>
  try {
    pdf = await task.promise
  } catch (e) {
    void task.destroy()
    return { ok: false, error: e instanceof pdfjs.PasswordException ? 'password' : 'damaged' }
  }
  const pages: PdfPageInfo[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const vp = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    const text = content.items.map((it) => ('str' in it ? it.str : '')).join(' ')
    pages.push({ width: vp.width, height: vp.height, text })
    page.cleanup()
  }
  return {
    ok: true,
    doc: {
      pages,
      render: async (index, longEdge) => {
        const page = await pdf.getPage(index + 1)
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: longEdge / Math.max(base.width, base.height) })
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(viewport.width)
        canvas.height = Math.round(viewport.height)
        const ctx = canvas.getContext('2d')!
        await page.render({ canvas, canvasContext: ctx, viewport }).promise
        page.cleanup()
        return canvas
      },
      destroy: () => void task.destroy(),
    },
  }
}
