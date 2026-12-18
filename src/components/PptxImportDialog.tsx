import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FieldDef, TagGroup } from '@/lib/types'
import { cleanFilename } from '@/lib/image'
import { cleanFieldValues, orderedFields } from '@/lib/fields'
import { buildItem } from '@/lib/caseMedia'
import { mediaService } from '@/lib/persistence/mediaService'
import type { MediaItem } from '@/lib/types'
import { practiceRoleOf } from '@/lib/practice/roles'
import { formatBytes } from '@/lib/stack/limits'
import { readMedia, readPresentation, type PptxDeck, type PptxImage, type PptxReadError } from '@/lib/pptx/read'
import { picturesOf, pictureCounts, type Picture, type TakeAs } from '@/lib/pptx/pictures'
import { boardImage, boardInputs, boardPng } from '@/lib/pptx/board'
import {
  frequentImagePaths,
  groupsFromJoins,
  initialJoins,
  isEmptySlide,
  type GroupMode,
} from '@/lib/pptx/group'
import { buildDrafts, defaultFieldChoice, type CaseDraft, type DraftImage, type FieldChoice } from '@/lib/pptx/toCases'
import {
  draftAllowed,
  importSummary,
  isDraftSelected,
  isImageOn,
  type TextOnlyMode,
} from '@/lib/pptx/selection'
import { imageBlob, makeThumbs, thumbKey, type Thumb } from '@/lib/pptx/thumbs'
import { canvasToBlob, needsRender, renderImage } from '@/lib/pptx/render'
import { PPTX_MAX_BYTES, PPTX_WARN_BYTES, VIDEO_WARN_BYTES } from '@/lib/pptx/limits'
import { useT, useLocale } from '@/i18n/useT'
import { useReadableText } from '@/hooks/useReadableText'
import { useRequiredCheck } from '@/hooks/useRequiredCheck'
import { useDraftDirty } from '@/hooks/useDraftDirty'
import { Modal, ModalButton } from './Modal'
import { RequiredCheckbox } from './RequiredCheckbox'
import { PptxCaseCard, type WholePicture } from './PptxCaseCard'
import { PptxCaseDetail, type DetailPicture } from './PptxCaseDetail'
import type { CropRect } from '@/lib/stack/crop'
import type { NewCaseInput } from './CaseFormModal'

type LoadState =
  | { phase: 'reading' }
  | { phase: 'error'; error: PptxReadError | 'tooLarge' | 'empty' }
  | { phase: 'ready'; deck: PptxDeck }

/** Vorschaugröße einer Bildtafel (lange Kante). */
const BOARD_THUMB = 480

const labelClass = 'text-text-muted mb-1.5 block text-xs font-semibold uppercase tracking-[0.06em]'
const selectClass =
  'bg-bg border-border text-text focus:border-accent rounded-[3px] border px-2 py-1 text-[13px] outline-none'

/** Ergebnis des Imports: fertige Fall-Eingaben (Dateien schon abgelegt). */
export interface PptxImportResult {
  cases: NewCaseInput[]
  /** Nur aus dem Eingang: die Präsentation danach dort löschen. */
  deleteOriginal: boolean
}

/**
 * PowerPoint-Import (#44): Präsentation lesen, Folien zu Fällen
 * zusammenfassen, Vorschau der künftigen Fälle, Pflicht-Häkchen
 * „enthält keine Patientendaten“. Die Originalbilder bleiben bis zum
 * Importieren nur im Speicher.
 */
export function PptxImportDialog({
  file,
  fieldDefs,
  tagGroups,
  remaining = null,
  askDeleteOriginal = false,
  onImport,
  onClose,
}: {
  file: File
  fieldDefs: FieldDef[]
  tagGroups: TagGroup[]
  /** Noch freie eigene Fälle im Tarif; null = unbegrenzt. */
  remaining?: number | null
  /** Aus dem Eingang (#40): fragen, ob die Präsentation danach gelöscht wird (vorgewählt). */
  askDeleteOriginal?: boolean
  onImport: (result: PptxImportResult) => void
  onClose: () => void
}) {
  const t = useT()
  const locale = useLocale()
  const readable = useReadableText()
  const check = useRequiredCheck()
  const [deleteOriginal, setDeleteOriginal] = useState(true)
  const fileName = cleanFilename(file.name)

  // ── Lesen ────────────────────────────────────────────────────────────────
  const [load, setLoad] = useState<LoadState>({ phase: 'reading' })
  const bytesRef = useRef<Uint8Array | null>(null)
  const mediaRef = useRef<Map<string, Uint8Array>>(new Map())
  const [thumbs, setThumbs] = useState<Record<string, Thumb>>({})
  const [thumbProgress, setThumbProgress] = useState<{ done: number; total: number } | null>(null)
  const [mediaReady, setMediaReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    const urls: string[] = []
    void (async () => {
      if (file.size > PPTX_MAX_BYTES) {
        setLoad({ phase: 'error', error: 'tooLarge' })
        return
      }
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (cancelled) return
      const result = await readPresentation(bytes)
      if (cancelled) return
      if (!result.ok) {
        setLoad({ phase: 'error', error: result.error })
        return
      }
      const slides = result.deck.slides.filter((s) => !isEmptySlide(s))
      if (slides.length === 0) {
        setLoad({ phase: 'error', error: 'empty' })
        return
      }
      bytesRef.current = bytes
      setLoad({ phase: 'ready', deck: result.deck })
      // Bilder und Vorschaubilder der Videos für die Vorschau holen.
      const images = slides.flatMap((s) => [
        ...s.images,
        ...s.videos.flatMap((v) => (v.poster ? [v.poster] : [])),
      ])
      mediaRef.current = await readMedia(bytes, images.map((i) => i.path))
      if (cancelled) return
      setMediaReady(true)
      let done = 0
      setThumbProgress({ done, total: images.length })
      await makeThumbs(
        mediaRef.current,
        images,
        (key, thumb) => {
          urls.push(thumb.url)
          done++
          setThumbs((prev) => ({ ...prev, [key]: thumb }))
          setThumbProgress((p) => (p ? { ...p, done } : p))
        },
        () => cancelled,
      )
      if (!cancelled) setThumbProgress(null)
    })().catch(() => !cancelled && setLoad({ phase: 'error', error: 'damaged' }))
    return () => {
      cancelled = true
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [file])

  const deck = load.phase === 'ready' ? load.deck : null
  const allSlides = useMemo(() => deck?.slides ?? [], [deck])
  const slides = useMemo(() => allSlides.filter((s) => !isEmptySlide(s)), [allSlides])
  const frequent = useMemo(() => frequentImagePaths(slides), [slides])

  // ── Einstellungen ────────────────────────────────────────────────────────
  const [mode, setMode] = useState<GroupMode>('single')
  const [joins, setJoins] = useState<boolean[] | null>(null)
  const effectiveJoins = useMemo(() => joins ?? initialJoins(slides, mode), [joins, slides, mode])
  const [choice, setChoice] = useState<FieldChoice>(() => defaultFieldChoice(fieldDefs))
  const [textOnly, setTextOnly] = useState<TextOnlyMode>('case')
  const [groupValues, setGroupValues] = useState<Record<string, string[]>>({})
  const [fileTag, setFileTag] = useState(false)
  const [caseOverrides, setCaseOverrides] = useState<Record<string, boolean>>({})
  const [imageOverrides, setImageOverrides] = useState<Record<string, boolean>>({})
  const [titles, setTitles] = useState<Record<string, string>>({})
  /** Eigener Zuschnitt je Bild („Folie:Index“), Anteile des gezeigten Bildes. */
  const [crops, setCrops] = useState<Record<string, CropRect>>({})
  const [detailKey, setDetailKey] = useState<string | null>(null)
  /** Übernehmen als: einzelne Bilder, Bildtafel oder ganze Folie. */
  const [takeAs, setTakeAs] = useState<TakeAs>('images')
  const [extraSeries, setExtraSeries] = useState(false)

  const changeMode = (m: GroupMode) => {
    setMode(m)
    setJoins(null)
  }
  const setJoin = (i: number, on: boolean) =>
    setJoins(effectiveJoins.map((j, k) => (k === i ? on : j)))

  const fallbackTitle = (numbers: number[]) =>
    numbers.length === 1
      ? t('pptx.fallbackOne', { file: fileName, n: numbers[0] })
      : t('pptx.fallbackRange', { file: fileName, from: numbers[0], to: numbers[numbers.length - 1] })

  const groups = useMemo(() => groupsFromJoins(slides.length, effectiveJoins), [slides, effectiveJoins])
  const drafts = useMemo(
    () => buildDrafts(slides, groups, mode, choice, fallbackTitle),
    // fallbackTitle hängt nur an Dateiname und Sprache.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slides, groups, mode, choice, fileName, locale],
  )
  const summary = importSummary(drafts, caseOverrides, imageOverrides, frequent, textOnly)

  // ── Serien je Fall (Tafel, Einzelbilder, Videos) ─────────────────────────
  const picsOf = useCallback(
    (d: CaseDraft) =>
      picturesOf(
        d,
        takeAs,
        extraSeries,
        (im) => isImageOn(im.key, im.image.path, imageOverrides, frequent),
        (v) => isImageOn(v.key, v.video.path, imageOverrides, frequent),
      ),
    [takeAs, extraSeries, imageOverrides, frequent],
  )
  const pictureImages = drafts
    .filter((d) => isDraftSelected(d, caseOverrides, textOnly))
    .reduce((n, d) => n + pictureCounts(picsOf(d)).images, 0)
  const blobOf = useCallback((image: PptxImage) => {
    const b = mediaRef.current.get(image.path)
    return b ? imageBlob(b, image.mime) : undefined
  }, [])
  type BoardPicture = Extract<Picture, { kind: 'board' }>
  // Vorschau einer Tafel hängt an den gewählten Bildern der Folie.
  const boardSig = (p: BoardPicture) => `${p.key}|${p.images.map((i) => i.key).join(',')}`
  const [boardThumbs, setBoardThumbs] = useState<Record<string, Thumb>>({})
  const boardUrls = useRef<string[]>([])
  useEffect(() => () => boardUrls.current.forEach((u) => URL.revokeObjectURL(u)), [])
  const boardsWanted = useMemo(
    () =>
      takeAs === 'board' ? drafts.flatMap((d) => picsOf(d).filter((p): p is BoardPicture => p.kind === 'board')) : [],
    [takeAs, drafts, picsOf],
  )
  useEffect(() => {
    if (!mediaReady) return
    const missing = boardsWanted.filter((p) => !boardThumbs[boardSig(p)])
    if (missing.length === 0) return
    let cancelled = false
    void (async () => {
      for (const p of missing) {
        if (cancelled) return
        const inputs = await boardInputs(p.images.map((x) => x.image), blobOf)
        const r = await boardImage(inputs, blobOf, { maxSize: BOARD_THUMB })
        if (!r || cancelled) continue
        const url = URL.createObjectURL(await canvasToBlob(r.canvas, 'image/jpeg', 0.85))
        boardUrls.current.push(url)
        const sig = boardSig(p)
        setBoardThumbs((prev) => ({ ...prev, [sig]: { url, width: r.fullWidth, height: r.fullHeight } }))
      }
    })()
    return () => {
      cancelled = true
    }
    // boardThumbs nur lesen: neue Vorschauen lösen keinen erneuten Lauf aus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardsWanted, mediaReady, blobOf])

  /** Vorschau (volle Größe in width/height) eines Bildes der Serienliste. */
  const thumbOfPicture = (p: Picture): Thumb | undefined =>
    p.kind === 'image' ? thumbs[thumbKey(p.image.image)] : p.kind === 'board' ? boardThumbs[boardSig(p)] : undefined
  /** Tafeln bzw. Folien eines Falls für die Karte. */
  const wholesOf = (d: CaseDraft): WholePicture[] =>
    picsOf(d).flatMap((p) =>
      p.kind === 'board' ? [{ key: p.key, slide: p.slide, thumb: thumbOfPicture(p), badge: t('pptx.boardBadge') }] : [],
    )
  const tooMany = remaining !== null && summary.cases > remaining

  // ── Gesamthinweise ───────────────────────────────────────────────────────
  const totals = useMemo(() => {
    const sum = (f: (s: (typeof allSlides)[number]) => number) => allSlides.reduce((n, s) => n + f(s), 0)
    return {
      hidden: sum((s) => (s.hidden ? 1 : 0)),
      empty: allSlides.length - slides.length,
      images: sum((s) => s.skippedImages),
      linked: sum((s) => s.linkedMedia),
      audio: sum((s) => s.audio),
      videos: sum((s) => s.unsupportedVideos),
      rotation: sum((s) => s.images.filter((i) => i.freeRotation).length),
    }
  }, [allSlides, slides])
  const skippedList = [
    totals.images && t('pptx.skip.images', { n: totals.images }),
    totals.linked && t('pptx.skip.linked', { n: totals.linked }),
    totals.audio && t('pptx.skip.audio', { n: totals.audio }),
    totals.videos && t('pptx.skip.videos', { n: totals.videos }),
    totals.rotation && t('pptx.skip.rotation', { n: totals.rotation }),
    totals.empty && t('pptx.skip.empty', { n: totals.empty }),
  ].filter(Boolean)

  // ── Importieren ──────────────────────────────────────────────────────────
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const cancelRef = useRef(false)

  /** Folienbild ablegen: Original, oder gezeichnet mit Zuschnitt/Drehung (PNG). */
  const storeImage = async (im: DraftImage['image'], userCrop?: CropRect) => {
    const bytes = mediaRef.current.get(im.path)
    if (!bytes) return null
    const original = imageBlob(bytes, im.mime)
    const blob = needsRender(im, userCrop)
      ? await canvasToBlob((await renderImage(original, im, { userCrop })).canvas, 'image/png')
      : original
    return mediaService.put(blob)
  }

  /** Ein Fall: Tafeln bzw. Folien, Bilder und Videos als Serien ablegen. */
  const buildCase = async (d: CaseDraft): Promise<NewCaseInput> => {
    const items: MediaItem[] = []
    const hashes = new Set<string>()
    for (const p of picsOf(d)) {
      if (p.kind === 'image' || p.kind === 'board') {
        const stored =
          p.kind === 'image'
            ? await storeImage(p.image.image, crops[p.key])
            : await (async () => {
                const blob = await boardPng(await boardInputs(p.images.map((x) => x.image), blobOf), blobOf, crops[p.key])
                return blob ? mediaService.put(blob) : null
              })()
        if (!stored || hashes.has(stored.hash)) continue
        hashes.add(stored.hash)
        items.push(buildItem({ kind: 'image', media: stored.hash, mime: stored.mime }))
      } else if (p.kind === 'video' && bytesRef.current) {
        const v = p.video
        // Videos erst jetzt entpacken (können groß sein).
        const data = (await readMedia(bytesRef.current, [v.video.path])).get(v.video.path)
        if (!data) continue
        const stored = await mediaService.put(new Blob([data as BlobPart], { type: v.video.mime }))
        if (hashes.has(stored.hash)) continue
        hashes.add(stored.hash)
        const poster = v.video.poster ? await storeImage(v.video.poster) : null
        items.push(buildItem({ kind: 'video', media: stored.hash, mime: v.video.mime, poster: poster?.hash }))
      }
    }
    const tags: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(groupValues)) if (v.length) tags[k] = v
    return {
      title: (titles[d.key] ?? d.title).trim() || d.title,
      fields: cleanFieldValues(d.fields),
      items,
      groupValues: tags,
      freeTags: fileTag ? [fileName] : [],
      fileModified: file.lastModified || undefined,
    }
  }

  const doImport = async () => {
    if (busy || tooMany || summary.cases === 0) return
    const chosen = drafts.filter((d) => isDraftSelected(d, caseOverrides, textOnly))
    setBusy(true)
    setFailed(false)
    cancelRef.current = false
    try {
      const cases: NewCaseInput[] = []
      for (let i = 0; i < chosen.length; i++) {
        if (cancelRef.current) {
          setBusy(false)
          setProgress(null)
          return
        }
        setProgress({ n: i + 1, total: chosen.length })
        cases.push(await buildCase(chosen[i]))
      }
      onImport({ cases, deleteOriginal: askDeleteOriginal && deleteOriginal })
      onClose()
    } catch {
      setFailed(true)
      setBusy(false)
      setProgress(null)
    }
  }

  const dirty = useDraftDirty({
    mode,
    joins,
    choice,
    textOnly,
    groupValues,
    fileTag,
    caseOverrides,
    imageOverrides,
    titles,
    crops,
    takeAs,
    extraSeries,
  })

  // Bilder gleicher Größe (nach Zuschnitt aus PowerPoint und Drehung; auch
  // Tafeln), für „Für alle Bilder dieser Größe“: PACS-Beschriftungen und
  // Fußzeilen stehen meist an derselben Stelle.
  const sizeByKey = new Map<string, string>()
  for (const d of drafts) {
    for (const im of d.images) {
      const th = thumbs[thumbKey(im.image)]
      if (th) sizeByKey.set(im.key, `${th.width}x${th.height}`)
    }
    for (const p of picsOf(d)) {
      const th = p.kind === 'board' ? thumbOfPicture(p) : undefined
      if (th) sizeByKey.set(p.key, `${th.width}x${th.height}`)
    }
  }
  const sameSizeKeys = (key: string) => {
    const size = sizeByKey.get(key)
    return size ? [...sizeByKey].filter(([, s]) => s === size).map(([k]) => k) : [key]
  }
  const detail = detailKey ? drafts.find((d) => d.key === detailKey) : undefined

  /** Bilder der Einzelansicht: je Folie Tafel bzw. Folie, dann die Einzelbilder. */
  const detailPictures = (d: CaseDraft): DetailPicture[] => {
    const pics = picsOf(d)
    const stored = new Set(pics.map((p) => p.key))
    const out: DetailPicture[] = []
    for (const n of d.slides) {
      const whole = pics.find((p) => p.slide === n && p.kind === 'board') as BoardPicture | undefined
      if (whole) {
        out.push({
          key: whole.key,
          slide: n,
          heading: t('pptx.boardHeading', { n }),
          thumb: thumbOfPicture(whole),
          cropable: true,
          load: async (maxSize) => {
            const r = await boardImage(await boardInputs(whole.images.map((x) => x.image), blobOf), blobOf, { maxSize })
            return r ? { blob: await canvasToBlob(r.canvas, 'image/jpeg', 0.9), width: r.fullWidth, height: r.fullHeight } : null
          },
        })
      }
      for (const im of d.images.filter((x) => x.slide === n)) {
        const on = isImageOn(im.key, im.image.path, imageOverrides, frequent)
        out.push({
          key: im.key,
          slide: n,
          thumb: thumbs[thumbKey(im.image)],
          toggle: { on, label: whole && !extraSeries ? t('pptx.onBoard') : t('pptx.imageTake') },
          cropable: stored.has(im.key),
          load: async (maxSize) => {
            const blob = blobOf(im.image)
            if (!blob) return null
            const r = await renderImage(blob, im.image, { maxSize })
            return { blob: await canvasToBlob(r.canvas, 'image/jpeg', 0.9), width: r.fullWidth, height: r.fullHeight }
          },
        })
      }
    }
    return out
  }
  // Gewählte Videos ab 50 MB (Hinweis wie im Fall-Formular).
  const bigVideos = drafts
    .filter((d) => isDraftSelected(d, caseOverrides, textOnly))
    .flatMap((d) => d.videos)
    .filter((v) => isImageOn(v.key, v.video.path, imageOverrides, frequent) && v.video.size > VIDEO_WARN_BYTES).length
  const fields = orderedFields(fieldDefs)
  const fieldName = (id: string | null) => fields.find((f) => f.id === id)?.name ?? ''
  const questionDef = fields.find((f) => f.id === choice.questionField)
  const orderedGroups = [...tagGroups].sort((a, b) => a.order - b.order)

  const fieldSelect = (key: keyof FieldChoice, label: string) => (
    <label className="text-text flex items-center gap-2 text-[13px]">
      <span className="text-text-muted w-40 shrink-0">{label}</span>
      <select
        value={choice[key] ?? ''}
        onChange={(e) => setChoice({ ...choice, [key]: e.target.value || null })}
        className={selectClass}
      >
        <option value="">{t('pptx.fieldNone')}</option>
        {fields.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
    </label>
  )

  const countText = [
    t(slides.length === 1 ? 'pptx.countSlidesOne' : 'pptx.countSlidesOther', { n: slides.length }),
    '→',
    t(summary.cases === 1 ? 'pptx.countCasesOne' : 'pptx.countCasesOther', { n: summary.cases }),
    '·',
    t(pictureImages === 1 ? 'pptx.countImagesOne' : 'pptx.countImagesOther', { n: pictureImages }),
    ...(summary.videos > 0
      ? ['·', t(summary.videos === 1 ? 'pptx.countVideosOne' : 'pptx.countVideosOther', { n: summary.videos })]
      : []),
  ].join(' ')

  return (
    <Modal
      title={t('pptx.title')}
      dirty={dirty}
      onClose={onClose}
      maxWidth={920}
      footer={
        <>
          <ModalButton onClick={busy ? () => (cancelRef.current = true) : onClose}>{t('common.cancel')}</ModalButton>
          <ModalButton
            variant="primary"
            muted={!check.checked}
            disabled={!deck || busy || tooMany || summary.cases === 0}
            onClick={check.guard(() => void doImport())}
          >
            {summary.cases > 0
              ? t(summary.cases === 1 ? 'import.submitOne' : 'import.submitOther', { count: summary.cases })
              : t('import.submit')}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-4 p-5">
        {load.phase === 'reading' && (
          <div className="text-text-muted py-6 text-center text-[13px]">
            <p>{t('pptx.reading')}</p>
            {file.size > PPTX_WARN_BYTES && (
              <p className="mt-1">{t('pptx.readingLarge', { size: formatBytes(file.size, locale) })}</p>
            )}
          </div>
        )}
        {load.phase === 'error' && (
          <p className="text-danger text-[13px] leading-relaxed">
            {load.error === 'tooLarge'
              ? t('pptx.error.tooLarge', { max: formatBytes(PPTX_MAX_BYTES, locale) })
              : t(`pptx.error.${load.error}`)}
          </p>
        )}

        {deck && detail && (
          <PptxCaseDetail
            draft={detail}
            title={titles[detail.key] ?? detail.title}
            fieldDefs={fieldDefs}
            notesFieldId={choice.notesField}
            thumbs={thumbs}
            pictures={detailPictures(detail)}
            crops={crops}
            sameSizeCount={(key) => sameSizeKeys(key).length}
            imageOn={(key, path) => isImageOn(key, path, imageOverrides, frequent)}
            onTitle={(v) => setTitles({ ...titles, [detail.key]: v })}
            onToggleImage={(key, on) => setImageOverrides({ ...imageOverrides, [key]: on })}
            onCrop={(key, rect, all) => {
              const targets = all ? sameSizeKeys(key) : [key]
              const next = { ...crops }
              for (const k of targets) {
                if (rect) next[k] = rect
                else delete next[k]
              }
              setCrops(next)
            }}
            onBack={() => setDetailKey(null)}
          />
        )}

        {deck && !detail && (
          <>
            <div className="text-[13px] leading-relaxed">
              <p className="text-text">
                <b>
                  {t(allSlides.length === 1 ? 'pptx.headOne' : 'pptx.headOther', {
                    file: file.name,
                    slides: allSlides.length,
                  })}
                </b>
                {totals.hidden > 0 && <span className="text-text-muted"> ({t('pptx.headHidden', { n: totals.hidden })})</span>}
              </p>
              {skippedList.length > 0 && (
                <p className="text-text-muted">{t('pptx.headSkipped', { list: skippedList.join(' · ') })}</p>
              )}
              {frequent.size > 0 && <p className="text-text-muted">{t('pptx.logoHint')}</p>}
              {thumbProgress && (
                <p className="text-text-muted">
                  {t('pptx.loadingImages', { done: thumbProgress.done, total: thumbProgress.total })}
                </p>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <span className={labelClass}>{t('pptx.mode')}</span>
                <div className="flex flex-col gap-1.5 text-[13px]">
                  {(
                    [
                      ['single', t('pptx.modeSingle'), null],
                      ['sameTitle', t('pptx.modeSameTitle'), t('pptx.modeSameTitleHint')],
                      ['pairs', t('pptx.modePairs'), t('pptx.modePairsHint')],
                    ] as const
                  ).map(([m, label, hint]) => (
                    <label key={m} className="text-text flex cursor-pointer items-start gap-2">
                      <input
                        type="radio"
                        name="pptx-mode"
                        className="mt-1"
                        checked={mode === m}
                        onChange={() => changeMode(m)}
                      />
                      <span>
                        {label}
                        {hint && mode === m && <span className="text-text-muted block text-[12px]">{hint}</span>}
                      </span>
                    </label>
                  ))}
                  <p className="text-text-muted text-[12px]">{t('pptx.modeAdjust')}</p>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <div>
                  <span className={labelClass}>{t('pptx.fields')}</span>
                  <div className="flex flex-col gap-1.5">
                    {mode === 'pairs' ? (
                      <>
                        {fieldSelect('questionField', t('pptx.questionField'))}
                        {fieldSelect('answerField', t('pptx.answerField'))}
                      </>
                    ) : (
                      fieldSelect('textField', t('pptx.textField'))
                    )}
                    {fieldSelect('notesField', t('pptx.notesField'))}
                    {mode === 'pairs' && questionDef && practiceRoleOf(questionDef) !== 'question' && (
                      <p className="text-text-muted text-[12px] leading-snug">
                        {t('pptx.questionRoleHint', { name: fieldName(choice.questionField) })}
                      </p>
                    )}
                  </div>
                </div>
                <div>
                  <span className={labelClass}>{t('pptx.takeAs')}</span>
                  <div className="flex flex-col gap-1.5 text-[13px]">
                    {(
                      [
                        ['images', t('pptx.takeImages'), null],
                        ['board', t('pptx.takeBoard'), t('pptx.takeBoardHint')],
                      ] as const
                    ).map(([m, label, hint]) => (
                      <label key={m} className="text-text flex cursor-pointer items-start gap-2">
                        <input
                          type="radio"
                          name="pptx-take"
                          className="mt-1"
                          checked={takeAs === m}
                          onChange={() => setTakeAs(m)}
                        />
                        <span>
                          {label}
                          {hint && takeAs === m && <span className="text-text-muted block text-[12px]">{hint}</span>}
                        </span>
                      </label>
                    ))}
                    {takeAs !== 'images' && (
                      <label className="text-text flex cursor-pointer items-start gap-2">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={extraSeries}
                          onChange={(e) => setExtraSeries(e.target.checked)}
                        />
                        {t('pptx.extraSeries')}
                      </label>
                    )}
                  </div>
                </div>
                <div>
                  <span className={labelClass}>{t('pptx.textOnly')}</span>
                  <div className="flex gap-4 text-[13px]">
                    <label className="text-text flex cursor-pointer items-center gap-2">
                      <input type="radio" name="pptx-text" checked={textOnly === 'case'} onChange={() => setTextOnly('case')} />
                      {t('pptx.textOnlyCase')}
                    </label>
                    <label className="text-text flex cursor-pointer items-center gap-2">
                      <input type="radio" name="pptx-text" checked={textOnly === 'skip'} onChange={() => setTextOnly('skip')} />
                      {t('pptx.textOnlySkip')}
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <span className={labelClass}>{t('pptx.tags')}</span>
              <div className="flex flex-col gap-2">
                {orderedGroups.map((group) => {
                  const chosen = groupValues[group.id] ?? []
                  const available = group.values.filter((v) => !chosen.includes(v))
                  return (
                    <div key={group.id} className="flex flex-wrap items-center gap-2">
                      <select
                        className={selectClass}
                        value=""
                        onChange={(e) =>
                          e.target.value &&
                          setGroupValues({ ...groupValues, [group.id]: [...chosen, e.target.value] })
                        }
                      >
                        <option value="">{t('import.groupAdd', { name: group.name })}</option>
                        {available.map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                      {chosen.map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setGroupValues({ ...groupValues, [group.id]: chosen.filter((x) => x !== v) })}
                          className="bg-tag-bg rounded-[3px] border px-2 py-0.5 text-[11px]"
                          style={{ borderColor: `${group.colorHex}66`, color: readable(group.colorHex) }}
                        >
                          {v} ×
                        </button>
                      ))}
                    </div>
                  )
                })}
                <label className="text-text flex cursor-pointer items-center gap-2 text-[13px]">
                  <input type="checkbox" checked={fileTag} onChange={(e) => setFileTag(e.target.checked)} />
                  {t('pptx.fileTag', { name: fileName })}
                </label>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className={labelClass + ' mb-0'}>{countText}</span>
              <button
                type="button"
                onClick={() => setCaseOverrides(Object.fromEntries(drafts.map((d) => [d.key, true])))}
                className="text-accent-text text-[12px] hover:underline"
              >
                {t('pptx.selectAll')}
              </button>
              <button
                type="button"
                onClick={() => setCaseOverrides(Object.fromEntries(drafts.map((d) => [d.key, false])))}
                className="text-accent-text text-[12px] hover:underline"
              >
                {t('pptx.selectNone')}
              </button>
            </div>

            <div className="flex flex-col">
              {drafts.map((d, gi) => {
                const lastIndex = groups[gi][groups[gi].length - 1]
                return (
                  <div key={d.key}>
                    <PptxCaseCard
                      draft={d}
                      title={titles[d.key] ?? d.title}
                      selected={isDraftSelected(d, caseOverrides, textOnly)}
                      allowed={draftAllowed(d, textOnly)}
                      imageOn={(key, path) => isImageOn(key, path, imageOverrides, frequent)}
                      thumbs={thumbs}
                      crops={crops}
                      wholes={wholesOf(d)}
                      notesFieldId={choice.notesField}
                      pairs={mode === 'pairs'}
                      onSelect={(on) => setCaseOverrides({ ...caseOverrides, [d.key]: on })}
                      onTitle={(v) => setTitles({ ...titles, [d.key]: v })}
                      onToggleImage={(key, on) => setImageOverrides({ ...imageOverrides, [key]: on })}
                      onDetails={() => setDetailKey(d.key)}
                      onSplitAfter={(n) => {
                        const i = slides.findIndex((s) => s.number === n)
                        if (i >= 0) setJoin(i, false)
                      }}
                    />
                    {gi < drafts.length - 1 && (
                      <div className="flex justify-center py-1">
                        <button
                          type="button"
                          onClick={() => setJoin(lastIndex, true)}
                          title={t('pptx.joinTitle')}
                          className="text-accent-text hover:bg-surface-2 rounded-[3px] px-2 text-[12px]"
                        >
                          ⇅ {t('pptx.join')}
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="border-border flex flex-col gap-2 border-t pt-3">
              {remaining !== null && (
                <p className={['text-[12px] leading-relaxed', tooMany ? 'text-danger font-semibold' : 'text-text-muted'].join(' ')}>
                  {tooMany
                    ? t('pptx.tooMany', { selected: summary.cases, n: remaining, over: summary.cases - remaining })
                    : t('plan.importRemaining', { n: remaining, free: t('plan.tier.free') })}
                </p>
              )}
              {bigVideos > 0 && (
                <p className="text-warning text-[12px]">{t('pptx.bigVideos', { n: bigVideos, size: formatBytes(VIDEO_WARN_BYTES, locale) })}</p>
              )}
              {summary.sensitive > 0 && (
                <p className="text-warning text-[12px] font-semibold">{t('pptx.sensitiveCount', { n: summary.sensitive })}</p>
              )}
              <RequiredCheckbox check={check} className="text-text text-[13px] leading-snug">
                {t('pptx.check')}
              </RequiredCheckbox>
              <p className="text-text-muted text-[12px] leading-relaxed">{t('pptx.checkHint')}</p>
              {askDeleteOriginal && (
                <label className="text-text flex cursor-pointer items-start gap-2 text-[13px] leading-snug">
                  <input
                    type="checkbox"
                    checked={deleteOriginal}
                    onChange={(e) => setDeleteOriginal(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>{t('pptx.deleteOriginal')}</span>
                </label>
              )}
              {progress && (
                <p className="text-text text-[13px]" role="status">
                  {t('pptx.importing', { n: progress.n, total: progress.total })}
                </p>
              )}
              {failed && <p className="text-danger text-[13px]">{t('pptx.failed')}</p>}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
