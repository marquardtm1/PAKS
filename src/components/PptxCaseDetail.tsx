import { useEffect, useState } from 'react'
import type { FieldDef } from '@/lib/types'
import { FULL_RECT, PROPOSED_CROP, isFullRect, type CropRect } from '@/lib/stack/crop'
import type { CaseDraft, DraftImage } from '@/lib/pptx/toCases'
import { thumbKey, imageBlob, type Thumb } from '@/lib/pptx/thumbs'
import { canvasToBlob, renderImage } from '@/lib/pptx/render'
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
  media,
  crops,
  sameSizeCount,
  imageOn,
  onTitle,
  onToggleImage,
  onCrop,
  onBack,
}: {
  draft: CaseDraft
  title: string
  fieldDefs: FieldDef[]
  notesFieldId: string | null
  thumbs: Record<string, Thumb>
  /** Bytes der Folienbilder (Pfad im ZIP → Bytes), nur im Speicher. */
  media: Map<string, Uint8Array>
  crops: Record<string, CropRect>
  /** Wie viele Bilder der Präsentation dieselbe Größe haben wie dieses. */
  sameSizeCount: (im: DraftImage) => number
  imageOn: (key: string, path: string) => boolean
  onTitle: (title: string) => void
  onToggleImage: (key: string, on: boolean) => void
  /** Zuschnitt setzen (null = ganzes Bild); `allSameSize` = für alle Bilder dieser Größe. */
  onCrop: (im: DraftImage, rect: CropRect | null, allSameSize: boolean) => void
  onBack: () => void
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
        <button
          type="button"
          onClick={onBack}
          className="bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px]"
        >
          ← {t('pptx.back')}
        </button>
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

      {draft.images.length > 0 && (
        <div className="flex flex-col gap-3">
          {draft.images.map((im) => {
            const on = imageOn(im.key, im.image.path)
            const thumb = thumbs[thumbKey(im.image)]
            const crop = crops[im.key]
            return (
              <div key={im.key} className="border-border bg-surface-2 rounded-[var(--radius-card)] border p-3">
                {editing === im.key ? (
                  <CropPanel
                    im={im}
                    media={media}
                    initial={crop ?? PROPOSED_CROP}
                    sameSize={sameSizeCount(im)}
                    onApply={(rect, all) => {
                      onCrop(im, isFullRect(rect) ? null : rect, all)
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
                      <label className="text-text flex cursor-pointer items-center gap-2">
                        <input type="checkbox" checked={on} onChange={(e) => onToggleImage(im.key, e.target.checked)} />
                        {t('pptx.imageTake')}
                      </label>
                      {thumb && (
                        <span className="text-text-muted text-[12px]">
                          {t('pptx.imageSize', { w: thumb.width, h: thumb.height })} · {t('pptx.slideOne', { n: im.slide })}
                        </span>
                      )}
                      {crop && <span className="text-text-muted text-[12px]">{t('pptx.cropped')}</span>}
                      <span className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={!on}
                          onClick={() => setEditing(im.key)}
                          className="bg-surface border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px] disabled:opacity-50"
                        >
                          {t('pptx.cropButton')}
                        </button>
                        {crop && (
                          <button
                            type="button"
                            onClick={() => onCrop(im, null, false)}
                            className="bg-surface border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px]"
                          >
                            {t('pptx.cropRemove')}
                          </button>
                        )}
                      </span>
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

/** Zuschneiden eines Folienbilds (gezeigt wie importiert: mit PowerPoint-Zuschnitt und Drehung). */
function CropPanel({
  im,
  media,
  initial,
  sameSize,
  onApply,
  onCancel,
}: {
  im: DraftImage
  media: Map<string, Uint8Array>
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
    const bytes = media.get(im.image.path)
    if (!bytes) return
    void (async () => {
      const r = await renderImage(imageBlob(bytes, im.image.mime), im.image, { maxSize: EDIT_SIZE })
      const blob = await canvasToBlob(r.canvas, 'image/jpeg', 0.9)
      if (!alive) return
      url = URL.createObjectURL(blob)
      setView({ url, w: r.fullWidth, h: r.fullHeight })
    })()
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [im, media])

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
            {t('pptx.cropAll', { n: sameSize })}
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
