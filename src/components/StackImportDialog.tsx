import { useEffect, useMemo, useRef, useState } from 'react'
import type { MediaItem } from '@/lib/types'
import { buildStack, type NewSlice } from '@/lib/caseMedia'
import { cleanFilename } from '@/lib/image'
import { mediaService } from '@/lib/persistence/mediaService'
import { sortByName } from '@/lib/stack/naturalSort'
import { isFullRect, FULL_RECT, PROPOSED_CROP, type CropRect } from '@/lib/stack/crop'
import { cropAndEncode, decodeImage } from '@/lib/stack/encode'
import {
  CASE_SIZE_WARN,
  MAX_SLICES,
  checkSizes,
  defaultFormat,
  estimateTotal,
  formatBytes,
  type SliceFormat,
} from '@/lib/stack/limits'
import { useLocale, useT } from '@/i18n/useT'
import { rich } from '@/i18n/rich'
import { Modal, ModalButton } from './Modal'
import { CropEditor } from './CropEditor'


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
 * Stapel aus Einzelbildern importieren (#41). Sortiert nach Dateiname in
 * natürlicher Reihenfolge (umkehrbar), prüft die Bildgrößen, schneidet alle
 * Schichten mit demselben Ausschnitt zu und legt nur den Ausschnitt ab — die
 * Originale werden ausschließlich im Speicher dekodiert (Datenschutz, AGB C4.3).
 */
export function StackImportDialog({
  files,
  remaining = null,
  askDeleteOriginals = false,
  submitLabel,
  onImport,
  onClose,
}: {
  files: readonly File[]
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
  const [probes, setProbes] = useState<Probe[] | null>(null)
  const [probeDone, setProbeDone] = useState(0)
  const [reverse, setReverse] = useState(false)
  const [rect, setRect] = useState<CropRect>(PROPOSED_CROP)
  const [confirmed, setConfirmed] = useState(false)
  const [label, setLabel] = useState('')
  const [format, setFormat] = useState<SliceFormat>(defaultFormat('images'))
  const [preview, setPreview] = useState(0)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [estimate, setEstimate] = useState<{ png: number; webp: number } | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deleteOriginals, setDeleteOriginals] = useState(true)
  const cancelRef = useRef(false)

  // Bildgrößen ermitteln (dekodieren und sofort wieder freigeben).
  useEffect(() => {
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
  }, [files])

  // Reihenfolge und Größenprüfung.
  const { ordered, skipped, size } = useMemo(() => {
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

  const count = ordered.length
  const current = ordered[Math.min(preview, Math.max(0, count - 1))]

  // Vorschau-URL der gewählten Schicht (nur im Speicher).
  useEffect(() => {
    if (!current) return
    const url = URL.createObjectURL(current.file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [current])

  // Größe schätzen: die Vorschau-Schicht in beiden Formaten kodieren (entprellt).
  useEffect(() => {
    if (!current) return
    let alive = true
    const timer = setTimeout(async () => {
      try {
        const bmp = await decodeImage(current.file)
        const png = await cropAndEncode(bmp, bmp.width, bmp.height, rect, 'png')
        const webp = await cropAndEncode(bmp, bmp.width, bmp.height, rect, 'webp')
        bmp.close()
        if (alive) setEstimate({ png: png.blob.size, webp: webp.blob.size })
      } catch {
        if (alive) setEstimate(null)
      }
    }, 300)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [current, rect])

  const tooMany = count > MAX_SLICES
  const limitReached = remaining !== null && remaining <= 0
  const total = estimate ? estimateTotal(format === 'png' ? estimate.png : estimate.webp, count) : null
  const busy = progress !== null
  const canImport = count > 0 && !tooMany && !limitReached && confirmed && !busy

  async function run() {
    if (!canImport) return
    cancelRef.current = false
    setError(null)
    setProgress({ done: 0, total: count })
    const slices: NewSlice[] = []
    try {
      for (let i = 0; i < count; i++) {
        if (cancelRef.current) {
          setProgress(null)
          return
        }
        const bmp = await decodeImage(ordered[i].file)
        const enc = await cropAndEncode(bmp, bmp.width, bmp.height, rect, format)
        bmp.close()
        const stored = await mediaService.put(enc.blob)
        slices.push({ media: stored.hash, mime: stored.mime })
        setProgress({ done: i + 1, total: count })
      }
    } catch (e) {
      console.warn('[PAKS] Stapel-Import fehlgeschlagen:', e)
      setError(t('stackImport.failed'))
      setProgress(null)
      return
    }
    onImport({
      item: buildStack(slices, label),
      title: label.trim() || titleFrom(ordered[0].file.name),
      usedFiles: ordered.map((p) => p.file),
      deleteOriginals: askDeleteOriginals && deleteOriginals,
    })
  }

  const full = isFullRect(rect)

  return (
    <Modal
      title={t('stackImport.title')}
      onClose={busy ? () => {} : onClose}
      maxWidth={860}
      footer={
        <>
          {busy ? (
            <ModalButton onClick={() => (cancelRef.current = true)}>{t('common.cancel')}</ModalButton>
          ) : (
            <ModalButton onClick={onClose}>{t('common.cancel')}</ModalButton>
          )}
          <ModalButton variant="primary" onClick={() => void run()} disabled={!canImport}>
            {busy
              ? t('stackImport.working', { done: progress.done, total: progress.total })
              : (submitLabel ?? t('stackImport.submit', { count }))}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="border-warning/60 bg-warning/10 text-text rounded-[var(--radius-card)] border px-3 py-2.5 text-[13px] leading-relaxed">
          {rich(t('stackImport.privacy'), (s) => <b>{s}</b>)}
        </div>

        {!probes ? (
          <p className="text-text-muted text-[13px]">
            {t('stackImport.probing', { done: probeDone, total: files.length })}
          </p>
        ) : (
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

            {current && size && (
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
                <CropEditor
                  url={previewUrl}
                  width={size.w}
                  height={size.h}
                  rect={rect}
                  onChange={(r) => {
                    setRect(r)
                    setConfirmed(false)
                  }}
                />
                <div className="flex flex-col gap-3">
                  <div>
                    <span className={labelClass}>{t('stackImport.crop')}</span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRect(FULL_RECT)
                          setConfirmed(false)
                        }}
                        className="bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px]"
                      >
                        {t('stackImport.fullImage')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRect(PROPOSED_CROP)
                          setConfirmed(false)
                        }}
                        className="bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px]"
                      >
                        {t('stackImport.resetCrop')}
                      </button>
                    </div>
                    <p className="text-text-muted mt-1.5 text-[12px] leading-relaxed">
                      {t('stackImport.cropHint')}
                    </p>
                  </div>
                  {count > 1 && (
                    <div>
                      <span className={labelClass}>{t('stackImport.checkAll')}</span>
                      <input
                        type="range"
                        min={0}
                        max={count - 1}
                        value={Math.min(preview, count - 1)}
                        onChange={(e) => setPreview(Number(e.target.value))}
                        className="w-full"
                        aria-label={t('stackImport.checkAll')}
                      />
                      <div className="text-text-muted text-center text-[12px] tabular-nums">
                        {t('stack.counter', { n: Math.min(preview, count - 1) + 1, total: count })}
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
                {t('stackImport.result', {
                  count,
                  size: total !== null ? formatBytes(total, locale) : '…',
                })}
                {total !== null && total > CASE_SIZE_WARN && (
                  <span className="text-warning"> {t('stackImport.large')}</span>
                )}
              </p>
            )}

            {count > 0 && (
              <label className="flex cursor-pointer items-start gap-2 text-[13px] leading-snug">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  {full ? t('stackImport.confirmFull') : t('stackImport.confirmCrop')}
                </span>
              </label>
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

            {busy && (
              <div className="bg-surface-2 h-1.5 w-full overflow-hidden rounded-full">
                <div
                  className="bg-accent h-full transition-[width]"
                  style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }}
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
