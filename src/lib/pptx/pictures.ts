/**
 * Was ein Fall aus dem PowerPoint-Import als Serien bekommt (#44), je nach
 * „Übernehmen als“:
 * - `images`: die einzelnen Bilder und Videos in Leserichtung (wie bisher).
 * - `board`: je Folie eine Bildtafel aus den gewählten Bildern; eine Folie
 *   mit nur einem Bild bekommt dieses Bild (die Tafel wäre dasselbe).
 * - `page`: je Folie das Bild der ganzen Folie (aus dem PDF).
 * Bei Tafel und ganzer Folie optional „einzelne Bilder als weitere Serien“.
 * Videos kommen immer dazu. Folien ohne Seite im PDF (ausgeblendete, die
 * nicht exportiert wurden) bekommen ihre Einzelbilder. Rein (getestet).
 */
import type { PptxBox } from './read'
import { readingOrder } from './read'
import type { CaseDraft, DraftImage, DraftVideo } from './toCases'

export type TakeAs = 'images' | 'board' | 'page'

export type Picture =
  | { kind: 'image'; key: string; slide: number; image: DraftImage }
  | { kind: 'board'; key: string; slide: number; images: DraftImage[] }
  | { kind: 'page'; key: string; slide: number }
  | { kind: 'video'; key: string; slide: number; video: DraftVideo }

export const boardKey = (slide: number) => `${slide}:board`
export const pageKey = (slide: number) => `${slide}:page`

/**
 * Serien eines Falls in Reihenfolge. `imageOn` sagt, ob ein Bild gewählt ist
 * (abgewählte Bilder fehlen auch auf der Tafel), `videoOn` ebenso für Videos.
 */
export function picturesOf(
  d: CaseDraft,
  takeAs: TakeAs,
  extraSeries: boolean,
  imageOn: (im: DraftImage) => boolean,
  videoOn: (v: DraftVideo) => boolean,
  hasPage: (slide: number) => boolean = () => true,
): Picture[] {
  const out: Picture[] = []
  for (const n of d.slides) {
    const images = d.images.filter((x) => x.slide === n && imageOn(x))
    const videos = d.videos.filter((x) => x.slide === n && videoOn(x))
    type Entry = { box: PptxBox; image?: DraftImage; video?: DraftVideo }
    const ordered = readingOrder<Entry>([
      ...images.map((image) => ({ box: image.image.box, image })),
      ...videos.map((video) => ({ box: video.video.box, video })),
    ])
    const asPictures = (withImages: boolean): Picture[] =>
      ordered.flatMap(({ image, video }): Picture[] =>
        image
          ? withImages
            ? [{ kind: 'image', key: image.key, slide: n, image }]
            : []
          : [{ kind: 'video', key: video!.key, slide: n, video: video! }],
      )
    if (takeAs === 'page' && hasPage(n)) {
      out.push({ kind: 'page', key: pageKey(n), slide: n }, ...asPictures(extraSeries))
    } else if (takeAs === 'board' && images.length >= 2) {
      out.push({ kind: 'board', key: boardKey(n), slide: n, images }, ...asPictures(extraSeries))
    } else {
      out.push(...asPictures(true))
    }
  }
  return out
}

/** Zahl der Bilder (Tafeln, Folien, Einzelbilder) und Videos, die angelegt würden. */
export function pictureCounts(pictures: readonly Picture[]): { images: number; videos: number } {
  const videos = pictures.filter((p) => p.kind === 'video').length
  return { images: pictures.length - videos, videos }
}
