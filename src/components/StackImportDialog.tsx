import { useEffect, useMemo, useRef, useState } from 'react'
import type { MediaItem } from '@/lib/types'
import { buildStack, type NewSlice } from '@/lib/caseMedia'
import { cleanFilename } from '@/lib/image'
import { mediaService } from '@/lib/persistence/mediaService'
import { sortByName } from '@/lib/stack/naturalSort'
import { isFullRect, FULL_RECT, PROPOSED_CROP, type CropRect } from '@/lib/stack/crop'
import { cropAndEncode, decodeImage } from '@/lib/stack/encode'
import { DEFAULT_TOLERANCE, fingerprintDistance, keepDistinct } from '@/lib/stack/dedupe'
import { VideoFrameSource, VideoOpenFailure, isUnsupportedVideoName } from '@/lib/stack/videoFrames'
import {
  CASE_SIZE_WARN,
  MAX_SLICES,
  checkSizes,
  defaultFormat,
  estimateTotal,
  formatBytes,
  pickFrames,
  type SliceFormat,
} from '@/lib/stack/limits'
import { useLocale, useT } from '@/i18n/useT'
import { rich } from '@/i18n/rich'
import { useRequiredCheck } from '@/hooks/useRequiredCheck'
import { RequiredCheckbox } from './RequiredCheckbox'
import { Modal, ModalButton } from './Modal'
import { useDraftDirty } from '@/hooks/useDraftDirty'
import { CropEditor } from './CropEditor'

/** Woraus der Stapel entsteht: Einzelbilder oder ein Video (MP4/MOV). */
export type StackSource =
  | { kind: 'images'; files: readonly File[] }
  | { kind: 'video'; file: File }

/** Ein dekodiertes Bild (Einzelbild oder Video-Bild), nur im Speicher. */
interface Decoded {
  image: CanvasImageSource
  w: number
  h: number
}

/** Ein Bild als Vorschau-URL (JPEG, nur im Speicher). */
async function previewUrlOf(d: Decoded): Promise<string> {
  const c = document.createElement('canvas')
  c.width = d.w
  c.height = d.h
  c.getContext('2d')!.drawImage(d.image, 0, 0)
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9))
  if (!blob) throw new Error('Vorschau fehlgeschlagen.')
  return URL.createObjectURL(blob)
}

const labelClass =
  'text-text-muted mb-1.5 block text-xs font-semibold uppercase tracking-[0.06em]'
const inputClass =
  'bg-bg border-border text-text focus:border-accent w-full rounded-[var(--radius-card)] border px-2.5 py-2 text-[13px] outline-none transition-colors'

interface Probe {
  file: File
  w: number
  h: number
}

/** Ergebnis des Dialogs: eine fertige Serie (Schichten liegen im Bild-Speicher). */
export interface StackImportResult {
  item: MediaItem
  /** Vorschlag für den Falltitel (aus dem ersten Dateinamen). */
  title: string
  /** Tatsächlich verwendete Originaldateien (für das Löschen im Eingang). */
  usedFiles: File[]
  /** Eingang: Originale nach dem Anlegen löschen. */
  deleteOriginals: boolean
}

/** Titel aus dem Dateinamen: Endziffern und Trenner am Ende weg („T2_ax_001“ → „T2 ax“). */
function titleFrom(name: string): string {
  return cleanFilename(name).replace(/[\s._-]*\d+$/, '').trim() || cleanFilename(name)
}

/**
 * Stapel importieren (#41) aus Einzelbildern oder einem Video.
 *
 * Einzelbilder: sortiert nach Dateiname in natürlicher Reihenfolge (umkehrbar),
 * Bilder anderer Größe bleiben weg. Video (MP4/MOV, WebCodecs): Bereich und
 * Schrittweite wählbar, gleiche aufeinanderfolgende Bilder werden (nach dem
 * Zuschnitt) weggelassen. In beiden Fällen schneidet derselbe Ausschnitt alle
 * Schichten zu; abgelegt wird nur der Ausschnitt — die Originale werden
 * ausschließlich im Speicher dekodiert (Datenschutz, AGB C4.3).
 */
export function StackImportDialog({
  source,
  remaining = null,
  askDeleteOriginals = false,
  submitLabel,
  onImport,
  onClose,
}: {
  source: StackSource
  /** Noch freie eigene Fälle; null = unbegrenzt bzw. nicht relevant (Serie im Formular). */
  remaining?: number | null
  /** Eingang: Rückfrage, ob die Originale danach gelöscht werden (vorgewählt). */
  askDeleteOriginals?: boolean
  /** Beschriftung des Knopfs (Vorgabe „Importieren“). */
  submitLabel?: string
  onImport: (result: StackImportResult) => void
  onClose: () => void
}) {
  const t = useT()
  const locale = useLocale()
  const files = useMemo(
    () => (source.kind === 'images' ? source.files : ([] as readonly File[])),
    [source],
  )
  const videoFile = source.kind === 'video' ? source.file : null
  const isVideo = videoFile !== null
  const [probes, setProbes] = useState<Probe[] | null>(isVideo ? [] : null)
  const [probeDone, setProbeDone] = useState(0)
  const [reverse, setReverse] = useState(false)
  const [rect, setRect] = useState<CropRect>(PROPOSED_CROP)
  const check = useRequiredCheck()
  const [label, setLabel] = useState('')
  const [format, setFormat] = useState<SliceFormat>(defaultFormat(isVideo ? 'video' : 'images'))
  const [preview, setPreview] = useState(0)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [estimate, setEstimate] = useState<{ png: number; webp: number } | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deleteOriginals, setDeleteOriginals] = useState(true)
  const cancelRef = useRef(false)

  // ── Video ────────────────────────────────────────────────────────────────
  const [video, setVideo] = useState<VideoFrameSource | null>(null)
  const [videoError, setVideoError] = useState<string | null>(null)
  const [range, setRange] = useState<[number, number]>([0, 0])
  const [step, setStep] = useState(1)
  const [dedupe, setDedupe] = useState(true)
  const [videoSize, setVideoSize] = useState<{ w: number; h: number } | null>(null)
  // Analyse: wie viele verschiedene Bilder bleiben (gilt für Ausschnitt/Bereich/Schritt).
  const [analysis, setAnalysis] = useState<{ key: string; kept: number } | null>(null)
  const [analysing, setAnalysing] = useState<{ done: number; total: number } | null>(null)

  useEffect(() => {
    if (!videoFile) return
    let alive = true
    if (isUnsupportedVideoName(videoFile.name)) {
      setVideoError(t('stackImport.videoExportMp4'))
      return
    }
    VideoFrameSource.open(videoFile)
      .then(async (v) => {
        if (!alive) return
        const first = await v.bitmapAt(0)
        if (!alive) return first.close()
        setVideoSize({ w: first.width, h: first.height })
        first.close()
        setVideo(v)
        setRange([0, v.info.frameCount - 1])
      })
      .catch((e) => {
        if (!alive) return
        const reason = e instanceof VideoOpenFailure ? e.reason : 'codec'
        setVideoError(
          t(
            reason === 'no-webcodecs'
              ? 'stackImport.videoNoWebCodecs'
              : reason === 'container'
                ? 'stackImport.videoExportMp4'
                : 'stackImport.videoCodec',
          ),
        )
      })
    return () => {
      alive = false
    }
  }, [videoFile, t])

  const picked = useMemo(
    () => (video ? pickFrames(video.info.frameCount, range[0], range[1], step) : []),
    [video, range, step],
  )
  const analysisKey = `${range[0]}:${range[1]}:${step}:${rect.x},${rect.y},${rect.w},${rect.h}`
  const analysed = dedupe && analysis?.key === analysisKey ? analysis.kept : null

  // Bildgrößen ermitteln (dekodieren und sofort wieder freigeben).
  useEffect(() => {
    if (isVideo) return
    let alive = true
    void (async () => {
      const out: Probe[] = []
      for (const file of files) {
        if (!alive) return
        try {
          const bmp = await decodeImage(file)
          out.push({ file, w: bmp.width, h: bmp.height })
          bmp.close()
        } catch {
          out.push({ file, w: 0, h: 0 })
        }
        setProbeDone(out.length)
      }
      if (alive) setProbes(out)
    })()
    return () => {
      alive = false
    }
  }, [files, isVideo])

  // Reihenfolge und Größenprüfung.
  const { ordered, skipped, size: imageSize } = useMemo(() => {
    if (!probes) return { ordered: [] as Probe[], skipped: [] as Probe[], size: null }
    const sorted = sortByName(probes, (p) => p.file.name, reverse, locale)
    const readable = sorted.filter((p) => p.w > 0)
    const check = checkSizes(readable.map((p) => ({ w: p.w, h: p.h })))
    const bad = new Set(check.deviating)
    return {
      ordered: readable.filter((_, i) => !bad.has(i)),
      skipped: [...sorted.filter((p) => p.w === 0), ...readable.filter((_, i) => bad.has(i))],
      size: check.size,
    }
  }, [probes, reverse, locale])

  const size = isVideo ? videoSize : imageSize
  /** Bilder, die eingelesen werden (Video: vor dem Weglassen gleicher Bilder). */
  const frameTotal = isVideo ? picked.length : ordered.length
  /** Erwartete Schichtzahl (Video: nach der Analyse genau, sonst höchstens). */
  const count = isVideo ? (analysed ?? picked.length) : ordered.length
  const previewIndex = Math.min(preview, Math.max(0, frameTotal - 1))

  /** Bild i (0..frameTotal-1) dekodieren; Aufrufer gibt es mit close() frei. */
  const load = async (i: number): Promise<Decoded & { close(): void }> => {
    if (video) {
      const bmp = await video.bitmapAt(picked[i])
      return { image: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() }
    }
    const bmp = await decodeImage(ordered[i].file)
    return { image: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() }
  }
  /** Alle Bilder der Reihe nach (Video in einem Durchlauf dekodiert). */
  const each = async (
    onFrame: (d: Decoded, i: number) => Promise<void>,
    signal: { cancelled: boolean },
  ) => {
    if (video) {
      const ctrl = new AbortController()
      let i = 0
      await video.decode(
        picked,
        async (frame) => {
          if (signal.cancelled) return ctrl.abort()
          await onFrame({ image: frame, w: frame.displayWidth, h: frame.displayHeight }, i++)
        },
        ctrl.signal,
      )
      return
    }
    for (let i = 0; i < ordered.length; i++) {
      if (signal.cancelled) return
      const d = await load(i)
      try {
        await onFrame(d, i)
      } finally {
        d.close()
      }
    }
  }
  const loadRef = useRef(load)
  loadRef.current = load
  const previewKey = isVideo ? `v:${picked[previewIndex] ?? -1}` : `i:${ordered[previewIndex]?.file.name ?? ''}:${reverse}`
  const hasFrames = frameTotal > 0 && size !== null

  // Vorschau-Bild (nur im Speicher) und Größenschätzung (beide Formate).
  useEffect(() => {
    if (!hasFrames) return
    let alive = true
    let url: string | null = null
    const timer = setTimeout(async () => {
      try {
        const d = await loadRef.current(previewIndex)
        try {
          url = await previewUrlOf(d)
          if (!alive) return URL.revokeObjectURL(url)
          setPreviewUrl(url)
        } finally {
          d.close()
        }
      } catch {
        // Vorschau ist Komfort.
      }
    }, isVideo ? 150 : 0)
    return () => {
      alive = false
      clearTimeout(timer)
      if (url) URL.revokeObjectURL(url)
    }
    // previewKey fasst Quelle und Index zusammen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, hasFrames])

  useEffect(() => {
    if (!hasFrames) return
    let alive = true
    const timer = setTimeout(async () => {
      try {
        const d = await loadRef.current(previewIndex)
        try {
          const png = await cropAndEncode(d.image, d.w, d.h, rect, 'png')
          const webp = await cropAndEncode(d.image, d.w, d.h, rect, 'webp')
          if (alive) setEstimate({ png: png.blob.size, webp: webp.blob.size })
        } finally {
          d.close()
        }
      } catch {
        if (alive) setEstimate(null)
      }
    }, 300)
    return () => {
      alive = false
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, hasFrames, rect])

  /** Video: gleiche Bilder zählen (nur Fingerabdrücke, ohne Kodieren). */
  async function analyse() {
    if (!video || analysing) return
    const key = analysisKey
    const signal = { cancelled: false }
    cancelRef.current = false
    const prints: Uint8Array[] = []
    setAnalysing({ done: 0, total: picked.length })
    try {
      await each(async (d, i) => {
        if (cancelRef.current) signal.cancelled = true
        prints.push((await cropAndEncode(d.image, d.w, d.h, rect, format, false)).print)
        if (i % 5 === 0) setAnalysing({ done: i + 1, total: picked.length })
      }, signal)
      if (!signal.cancelled) setAnalysis({ key, kept: keepDistinct(prints).length })
    } catch (e) {
      console.warn('[PAKS] Video-Analyse fehlgeschlagen:', e)
      setError(t('stackImport.failed'))
    } finally {
      setAnalysing(null)
    }
  }

  const tooMany = count > MAX_SLICES
  const limitReached = remaining !== null && remaining <= 0
  const total = estimate ? estimateTotal(format === 'png' ? estimate.png : estimate.webp, count) : null
  const busy = progress !== null || analysing !== null
  // Ohne Pflicht-Häkchen bleibt der Knopf anklickbar (grau) und zeigt den Hinweis.
  const canImport = count > 0 && !tooMany && !limitReached && !busy

  async function run() {
    if (!canImport) return
    cancelRef.current = false
    setError(null)
    setProgress({ done: 0, total: frameTotal })
    const slices: NewSlice[] = []
    const signal = { cancelled: false }
    let last: Uint8Array | null = null
    let overflow = false
    try {
      await each(async (d, i) => {
        if (cancelRef.current || overflow) {
          signal.cancelled = true
          return
        }
        if (isVideo && dedupe) {
          const probe = await cropAndEncode(d.image, d.w, d.h, rect, format, false)
          if (last && fingerprintDistance(probe.print, last) <= DEFAULT_TOLERANCE) {
            setProgress({ done: i + 1, total: frameTotal })
            return
          }
          last = probe.print
        }
        if (slices.length >= MAX_SLICES) {
          overflow = true
          signal.cancelled = true
          return
        }
        const enc = await cropAndEncode(d.image, d.w, d.h, rect, format)
        const stored = await mediaService.put(enc.blob)
        slices.push({ media: stored.hash, mime: stored.mime })
        setProgress({ done: i + 1, total: frameTotal })
      }, signal)
    } catch (e) {
      console.warn('[PAKS] Stapel-Import fehlgeschlagen:', e)
      setError(t('stackImport.failed'))
      setProgress(null)
      return
    }
    if (overflow) {
      setError(t('stackImport.tooManyVideo', { max: MAX_SLICES }))
      setProgress(null)
      return
    }
    if (cancelRef.current || slices.length === 0) {
      setProgress(null)
      return
    }
    const firstName = videoFile ? videoFile.name : ordered[0].file.name
    onImport({
      item: buildStack(slices, label),
      title: label.trim() || (videoFile ? cleanFilename(firstName) : titleFrom(firstName)),
      usedFiles: videoFile ? [videoFile] : ordered.map((p) => p.file),
      deleteOriginals: askDeleteOriginals && deleteOriginals,
    })
  }

  const full = isFullRect(rect)
  // Ungespeicherte Einstellungen (Zuschnitt, Reihenfolge, Name, Format …); der
  // Bereich des Videos wird nach dem Laden gesetzt und zählt deshalb nicht.
  const dirty = useDraftDirty({ reverse, rect, label, format, step, dedupe, deleteOriginals })

  return (
    <Modal
      dirty={dirty}
      title={t(isVideo ? 'stackImport.titleVideo' : 'stackImport.title')}
      onClose={busy ? () => {} : onClose}
      maxWidth={860}
      footer={
        <>
          {busy ? (
            <ModalButton onClick={() => (cancelRef.current = true)}>{t('common.cancel')}</ModalButton>
          ) : (
            <ModalButton onClick={onClose}>{t('common.cancel')}</ModalButton>
          )}
          <ModalButton
            variant="primary"
            onClick={check.guard(() => void run())}
            disabled={!canImport}
            muted={!check.checked}
          >
            {progress
              ? t('stackImport.working', { done: progress.done, total: progress.total })
              : analysing
              ? t('stackImport.analysing', { done: analysing.done, total: analysing.total })
              : (submitLabel ?? t(isVideo && analysed === null ? 'stackImport.submitVideo' : 'stackImport.submit', { count }))}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="border-warning/60 bg-warning/10 text-text rounded-[var(--radius-card)] border px-3 py-2.5 text-[13px] leading-relaxed">
          {rich(t('stackImport.privacy'), (s) => <b>{s}</b>)}
        </div>

        {videoError ? (
          <p className="text-danger text-[13px] leading-relaxed">{videoError}</p>
        ) : isVideo && !video ? (
          <p className="text-text-muted text-[13px]">{t('stackImport.videoOpening')}</p>
        ) : !probes ? (
          <p className="text-text-muted text-[13px]">
            {t('stackImport.probing', { done: probeDone, total: files.length })}
          </p>
        ) : (
          <>
            {video && size && (
              <VideoControls
                video={video}
                size={size}
                range={range}
                onRange={(r) => {
                  setRange(r)
                  setPreview(0)
                }}
                step={step}
                onStep={setStep}
                dedupe={dedupe}
                onDedupe={setDedupe}
                picked={picked.length}
                analysed={analysed}
                busy={busy}
                onAnalyse={() => void analyse()}
              />
            )}
            {!isVideo && (
            <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span className="text-text">
                {size
                  ? t('stackImport.source', { count, w: size.w, h: size.h })
                  : t('stackImport.noImages')}
              </span>
              <button
                type="button"
                onClick={() => setReverse((v) => !v)}
                disabled={busy}
                className="bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px] transition-colors"
              >
                ⇅ {reverse ? t('stackImport.orderReverse') : t('stackImport.orderNatural')}
              </button>
            </div>
            {count > 0 && (
              <p className="text-text-muted -mt-2 truncate text-[12px]">
                {ordered.length <= 4
                  ? ordered.map((p) => p.file.name).join(' · ')
                  : `${ordered[0].file.name} · ${ordered[1].file.name} · … · ${ordered[count - 1].file.name}`}
              </p>
            )}
            </>
            )}
            {skipped.length > 0 && (
              <p className="text-warning text-[12px] leading-relaxed">
                {t(skipped.length === 1 ? 'stackImport.skippedOne' : 'stackImport.skippedOther', {
                  count: skipped.length,
                  names: skipped
                    .slice(0, 5)
                    .map((p) => p.file.name)
                    .join(', ') + (skipped.length > 5 ? ' …' : ''),
                })}
              </p>
            )}
            {tooMany && (
              <p className="text-danger text-[13px] font-semibold">
                {t('stackImport.tooMany', { count, max: MAX_SLICES })}
              </p>
            )}
            {limitReached && (
              <p className="text-danger text-[13px] font-semibold">{t('stackImport.limit')}</p>
            )}

            {hasFrames && (
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
                <CropEditor
                  url={previewUrl}
                  width={size.w}
                  height={size.h}
                  rect={rect}
                  onChange={(r) => {
                    setRect(r)
                    check.setChecked(false)
                  }}
                  maxHeight={isVideo ? 360 : 420}
                />
                <div className="flex flex-col gap-3">
                  <div>
                    <span className={labelClass}>{t('stackImport.crop')}</span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRect(FULL_RECT)
                          check.setChecked(false)
                        }}
                        className="bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px]"
                      >
                        {t('stackImport.fullImage')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRect(PROPOSED_CROP)
                          check.setChecked(false)
                        }}
                        title={t('stackImport.marginCropTitle')}
                        className="bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px]"
                      >
                        {t('stackImport.marginCrop')}
                      </button>
                    </div>
                    <p className="text-text-muted mt-1.5 text-[12px] leading-relaxed">
                      {t('stackImport.cropHint')}
                    </p>
                  </div>
                  {frameTotal > 1 && (
                    <div>
                      <span className={labelClass}>{t('stackImport.checkAll')}</span>
                      <input
                        type="range"
                        min={0}
                        max={frameTotal - 1}
                        value={previewIndex}
                        onChange={(e) => setPreview(Number(e.target.value))}
                        className="w-full"
                        aria-label={t('stackImport.checkAll')}
                      />
                      <div className="text-text-muted text-center text-[12px] tabular-nums">
                        {t('stack.counter', { n: previewIndex + 1, total: frameTotal })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {count > 0 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass} htmlFor="stack-label">
                    {t('stackImport.label')}
                  </label>
                  <input
                    id="stack-label"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder={t('stackImport.labelPlaceholder')}
                    className={inputClass}
                  />
                </div>
                <div>
                  <span className={labelClass}>{t('stackImport.format')}</span>
                  <div className="flex flex-col gap-1 text-[13px]">
                    {(['png', 'webp'] as const).map((f) => (
                      <label key={f} className="flex cursor-pointer items-center gap-2">
                        <input
                          type="radio"
                          name="stack-format"
                          checked={format === f}
                          onChange={() => setFormat(f)}
                        />
                        {t(f === 'png' ? 'stackImport.formatPng' : 'stackImport.formatWebp')}
                        {estimate && (
                          <span className="text-text-muted tabular-nums">
                            ≈ {formatBytes(estimateTotal(estimate[f], count), locale)}
                          </span>
                        )}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {count > 0 && (
              <p className="text-text text-[13px]">
                {t(isVideo && dedupe && analysed === null ? 'stackImport.resultUpTo' : 'stackImport.result', {
                  count,
                  size: total !== null ? formatBytes(total, locale) : '…',
                })}
                {total !== null && total > CASE_SIZE_WARN && (
                  <span className="text-warning"> {t('stackImport.large')}</span>
                )}
              </p>
            )}

            {count > 0 && (
              <RequiredCheckbox check={check} className="text-[13px] leading-snug">
                {full ? t('stackImport.confirmFull') : t('stackImport.confirmCrop')}
              </RequiredCheckbox>
            )}

            {askDeleteOriginals && count > 0 && (
              <label className="flex cursor-pointer items-start gap-2 text-[13px] leading-snug">
                <input
                  type="checkbox"
                  checked={deleteOriginals}
                  onChange={(e) => setDeleteOriginals(e.target.checked)}
                  className="mt-0.5"
                />
                <span>{t('stackImport.deleteOriginals', { count })}</span>
              </label>
            )}

            {(progress ?? analysing) && (
              <div className="bg-surface-2 h-1.5 w-full overflow-hidden rounded-full">
                <div
                  className="bg-accent h-full transition-[width]"
                  style={{
                    width: `${((progress ?? analysing)!.done / Math.max(1, (progress ?? analysing)!.total)) * 100}%`,
                  }}
                />
              </div>
            )}
            {error && <p className="text-danger text-[13px]">{error}</p>}
          </>
        )}
      </div>
    </Modal>
  )
}

/** Zeit als „m:ss.s“. */
function fmtTime(s: number): string {
  const m = Math.floor(s / 60)
  const rest = s - m * 60
  return `${m}:${rest.toFixed(1).padStart(4, '0')}`
}

/** Video: Bereich, Schrittweite, gleiche Bilder weglassen, Analyse. */
function VideoControls({
  video,
  size,
  range,
  onRange,
  step,
  onStep,
  dedupe,
  onDedupe,
  picked,
  analysed,
  busy,
  onAnalyse,
}: {
  video: VideoFrameSource
  size: { w: number; h: number }
  range: [number, number]
  onRange: (r: [number, number]) => void
  step: number
  onStep: (n: number) => void
  dedupe: boolean
  onDedupe: (on: boolean) => void
  picked: number
  analysed: number | null
  busy: boolean
  onAnalyse: () => void
}) {
  const t = useT()
  const max = video.info.frameCount - 1
  const [from, to] = range
  return (
    <div className="border-border bg-surface-2 flex flex-col gap-2.5 rounded-[var(--radius-card)] border p-3 text-[13px]">
      <div className="text-text">
        {t('stackImport.videoInfo', {
          frames: video.info.frameCount,
          fps: Math.round(video.info.fps),
          duration: fmtTime(video.info.duration),
          w: size.w,
          h: size.h,
        })}
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1">
        <span className="text-text-muted">{t('stackImport.rangeFrom')}</span>
        <input
          type="range"
          min={0}
          max={max}
          value={from}
          disabled={busy}
          onChange={(e) => onRange([Math.min(Number(e.target.value), to), to])}
          aria-label={t('stackImport.rangeFrom')}
        />
        <span className="text-text-muted tabular-nums">{fmtTime(video.timeOf(from))}</span>
        <span className="text-text-muted">{t('stackImport.rangeTo')}</span>
        <input
          type="range"
          min={0}
          max={max}
          value={to}
          disabled={busy}
          onChange={(e) => onRange([from, Math.max(Number(e.target.value), from)])}
          aria-label={t('stackImport.rangeTo')}
        />
        <span className="text-text-muted tabular-nums">{fmtTime(video.timeOf(to))}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-1.5">
          {t('stackImport.stepBefore')}
          <input
            type="number"
            min={1}
            max={30}
            value={step}
            disabled={busy}
            onChange={(e) => onStep(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
            className="bg-bg border-border w-14 rounded border px-1.5 py-0.5 text-center"
          />
          {t('stackImport.stepAfter')}
        </label>
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            checked={dedupe}
            disabled={busy}
            onChange={(e) => onDedupe(e.target.checked)}
          />
          {t('stackImport.dedupe')}
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-text-muted">
          {dedupe && analysed !== null
            ? t('stackImport.analysisResult', { picked, kept: analysed })
            : t('stackImport.pickedFrames', { picked })}
        </span>
        {dedupe && analysed === null && (
          <button
            type="button"
            onClick={onAnalyse}
            disabled={busy}
            className="bg-bg border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-0.5 text-[12px] transition-colors disabled:opacity-50"
          >
            {t('stackImport.analyse')}
          </button>
        )}
      </div>
    </div>
  )
}
