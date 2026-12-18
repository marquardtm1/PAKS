import { useEffect, useState } from 'react'
import type { FieldDef } from '@/lib/types'
import { FULL_RECT, PROPOSED_CROP, isFullRect, type CropRect } from '@/lib/stack/crop'
import type { CaseDraft } from '@/lib/pptx/toCases'
import { thumbKey, type Thumb } from '@/lib/pptx/thumbs'
import { useLocale, useT } from '@/i18n/useT'
import { formatBytes } from '@/lib/stack/limits'
import { VIDEO_WARN_BYTES } from '@/lib/pptx/limits'
import { CropEditor } from './CropEditor'

/** Größe, in der ein Bild zum Zuschneiden gezeigt wird (lange Kante). */
const EDIT_SIZE = 1400

/**
 * Vorschaubild mit eigenem Zuschnitt: der Bereich außerhalb ist abgedunkelt.
 */
export function CroppedThumb({
  thumb,
  crop,
  className = 'h-16',
  dim = false,
}: {
  thumb: Thumb | undefined
  crop?: CropRect
  className?: string
  dim?: boolean
}) {
  if (!thumb) return <span className="text-text-muted px-2 text-[11px]">…</span>
  return (
    <span className="relative inline-block overflow-hidden">
      <img src={thumb.url} alt="" className={[className, 'block w-auto', dim ? 'opacity-30' : ''].join(' ')} />
      {crop && !isFullRect(crop) && (
        <span
          className="pointer-events-none absolute border border-white/80"
          style={{
            left: `${crop.x * 100}%`,
            top: `${crop.y * 100}%`,
            width: `${crop.w * 100}%`,
            height: `${crop.h * 100}%`,
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.6)',
          }}
        />
      )}
    </span>
  )
}

/** Ein Bild in der Einzelansicht: Einzelbild, Bildtafel oder ganze Folie. */
export interface DetailPicture {
  key: string
  slide: number
  /** Überschrift, z. B. „Bildtafel · Folie 3“; fehlt bei Einzelbildern. */
  heading?: string
  thumb?: Thumb
  /** Auswahl mit Beschriftung; fehlt = immer dabei (Tafel, Folie). */
  toggle?: { on: boolean; label: string }
  /** Wird als eigene Serie abgelegt → zuschneidbar. */
  cropable: boolean
  /** Bildtafel oder ganze Folie: „Für alle“ gilt nach Seitenverhältnis. */
  whole?: 'board' | 'page'
  /** Bild wie importiert, verkleinert auf `maxSize`, zum Zuschneiden. */
  load: (maxSize: number) => Promise<{ blob: Blob; width: number; height: number } | null>
}

/**
 * Einzelansicht eines künftigen Falls im PowerPoint-Import (#44): alle Bilder
 * groß, einzeln abwählbar und zuschneidbar (auch für alle Bilder gleicher
 * Größe), voller Text und volle Notizen, Titel änderbar.
 */
export function PptxCaseDetail({
  draft,
  title,
  fieldDefs,
  notesFieldId,
  thumbs,
  pictures,
  crops,
  sameSizeCount,
  imageOn,
  onTitle,
  onToggleImage,
  onCrop,
}: {
  draft: CaseDraft
  title: string
  fieldDefs: FieldDef[]
  notesFieldId: string | null
  thumbs: Record<string, Thumb>
  /** Bilder des Falls in Reihenfolge (Tafeln bzw. Folien, Einzelbilder). */
  pictures: DetailPicture[]
  crops: Record<string, CropRect>
  /** Wie viele Bilder der Präsentation dieselbe Größe haben wie dieses (Schlüssel). */
  sameSizeCount: (key: string) => number
  imageOn: (key: string, path: string) => boolean
  onTitle: (title: string) => void
  onToggleImage: (key: string, on: boolean) => void
  /** Zuschnitt setzen (null = ganzes Bild); `allSameSize` = für alle Bilder dieser Größe. */
  onCrop: (key: string, rect: CropRect | null, allSameSize: boolean) => void
}) {
  const t = useT()
  const locale = useLocale()
  const [editing, setEditing] = useState<string | null>(null)
  const fieldName = (id: string) => fieldDefs.find((f) => f.id === id)?.name ?? id
  const notes = notesFieldId ? draft.fields[notesFieldId] : undefined
  const fields = Object.entries(draft.fields).filter(([id]) => id !== notesFieldId)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="text-text-muted text-[13px]">
          {draft.slides.length === 1
            ? t('pptx.slideOne', { n: draft.slides[0] })
            : t('pptx.slideRange', { from: draft.slides[0], to: draft.slides[draft.slides.length - 1] })}
        </span>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-text-muted text-xs font-semibold tracking-[0.06em] uppercase">{t('pptx.titleLabel')}</span>
        <input
          value={title}
          onChange={(e) => onTitle(e.target.value)}
          className="bg-bg border-border text-text focus:border-accent rounded-[3px] border px-2 py-1.5 text-[14px] outline-none"
        />
      </label>

      {pictures.length > 0 && (
        <div className="flex flex-col gap-3">
          {pictures.map((p) => {
            const on = p.toggle?.on ?? true
            const thumb = p.thumb
            const crop = p.cropable ? crops[p.key] : undefined
            return (
              <div key={p.key} className="border-border bg-surface-2 rounded-[var(--radius-card)] border p-3">
                {p.heading && <p className="text-text mb-2 text-[13px] font-semibold">{p.heading}</p>}
                {editing === p.key ? (
                  <CropPanel
                    load={p.load}
                    whole={p.whole}
                    initial={crop ?? PROPOSED_CROP}
                    sameSize={sameSizeCount(p.key)}
                    onApply={(rect, all) => {
                      onCrop(p.key, isFullRect(rect) ? null : rect, all)
                      setEditing(null)
                    }}
                    onCancel={() => setEditing(null)}
                  />
                ) : (
                  <div className="flex flex-wrap items-start gap-3">
                    <span className="bg-black">
                      <CroppedThumb thumb={thumb} crop={crop} className="max-h-48" dim={!on} />
                    </span>
                    <div className="flex flex-col gap-2 text-[13px]">
                      {p.toggle && (
                        <label className="text-text flex cursor-pointer items-center gap-2">
                          <input type="checkbox" checked={on} onChange={(e) => onToggleImage(p.key, e.target.checked)} />
                          {p.toggle.label}
                        </label>
                      )}
                      {thumb && (
                        <span className="text-text-muted text-[12px]">
                          {t('pptx.imageSize', { w: thumb.width, h: thumb.height })} · {t('pptx.slideOne', { n: p.slide })}
                        </span>
                      )}
                      {crop && <span className="text-text-muted text-[12px]">{t('pptx.cropped')}</span>}
                      {p.cropable && <span className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={!on}
                          onClick={() => setEditing(p.key)}
                          className="bg-surface border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px] disabled:opacity-50"
                        >
                          {t('pptx.cropButton')}
                        </button>
                        {crop && (
                          <button
                            type="button"
                            onClick={() => onCrop(p.key, null, false)}
                            className="bg-surface border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px]"
                          >
                            {t('pptx.cropRemove')}
                          </button>
                        )}
                      </span>}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {draft.videos.map((v) => {
        const on = imageOn(v.key, v.video.path)
        const thumb = v.video.poster ? thumbs[thumbKey(v.video.poster)] : undefined
        return (
          <div key={v.key} className="border-border bg-surface-2 flex flex-wrap items-start gap-3 rounded-[var(--radius-card)] border p-3">
            <span className="relative bg-black">
              <CroppedThumb thumb={thumb} className="max-h-32" dim={!on} />
              <span className="absolute inset-0 flex items-center justify-center text-2xl text-white">▶</span>
            </span>
            <div className="flex flex-col gap-1.5 text-[13px]">
              <label className="text-text flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={on} onChange={(e) => onToggleImage(v.key, e.target.checked)} />
                {t('pptx.videoTake')}
              </label>
              <span className="text-text-muted text-[12px]">
                {formatBytes(v.video.size, locale)} · {t('pptx.slideOne', { n: v.slide })}
              </span>
              {v.video.size > VIDEO_WARN_BYTES && (
                <span className="text-warning text-[12px]">{t('pptx.videoBig', { size: formatBytes(VIDEO_WARN_BYTES, locale) })}</span>
              )}
              <span className="text-text-muted text-[12px]">{t('pptx.videoHint')}</span>
            </div>
          </div>
        )
      })}

      {fields.map(([id, text]) => (
        <div key={id}>
          <span className="text-text-muted text-xs font-semibold tracking-[0.06em] uppercase">{fieldName(id)}</span>
          <p className="text-text mt-1 text-[13px] leading-relaxed whitespace-pre-line">{text}</p>
        </div>
      ))}
      {notes && (
        <div>
          <span className="text-note text-xs font-semibold tracking-[0.06em] uppercase">{fieldName(notesFieldId!)}</span>
          <p className="text-note mt-1 text-[13px] leading-relaxed whitespace-pre-line">{notes}</p>
        </div>
      )}
      {fields.length === 0 && !notes && <p className="text-text-muted text-[13px] italic">{t('pptx.noText')}</p>}
    </div>
  )
}

/** Zuschneiden eines Bildes, gezeigt wie importiert (mit Zuschnitt und Drehung aus PowerPoint). */
function CropPanel({
  load,
  whole,
  initial,
  sameSize,
  onApply,
  onCancel,
}: {
  load: DetailPicture['load']
  whole?: DetailPicture['whole']
  initial: CropRect
  sameSize: number
  onApply: (rect: CropRect, allSameSize: boolean) => void
  onCancel: () => void
}) {
  const t = useT()
  const [view, setView] = useState<{ url: string; w: number; h: number } | null>(null)
  const [rect, setRect] = useState<CropRect>(initial)
  const [all, setAll] = useState(false)

  useEffect(() => {
    let alive = true
    let url: string | null = null
    void (async () => {
      const r = await load(EDIT_SIZE)
      if (!alive || !r) return
      url = URL.createObjectURL(r.blob)
      setView({ url, w: r.width, h: r.height })
    })()
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [load])

  const button =
    'bg-surface border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px]'
  return (
    <div className="flex flex-col gap-2">
      {view ? (
        <CropEditor url={view.url} width={view.w} height={view.h} rect={rect} onChange={setRect} maxHeight={380} />
      ) : (
        <p className="text-text-muted text-[13px]">…</p>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => setRect(PROPOSED_CROP)} title={t('stackImport.marginCropTitle')} className={button}>
          {t('stackImport.marginCrop')}
        </button>
        <button type="button" onClick={() => setRect(FULL_RECT)} className={button}>
          {t('stackImport.fullImage')}
        </button>
        {sameSize > 1 && (
          <label className="text-text ml-2 flex cursor-pointer items-center gap-2 text-[12px]">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
            {whole === 'page'
              ? t('pptx.cropAllPages', { n: sameSize })
              : whole === 'board'
                ? t('pptx.cropAllBoards', { n: sameSize })
                : t('pptx.cropAll', { n: sameSize })}
          </label>
        )}
        <span className="ml-auto flex gap-1.5">
          <button type="button" onClick={onCancel} className={button}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={() => onApply(rect, all)}
            className="bg-accent border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px] text-white"
          >
            {t('pptx.cropApply')}
          </button>
        </span>
      </div>
    </div>
  )
}
