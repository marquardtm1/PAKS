import { useT } from '@/i18n/useT'
import type { CaseDraft } from '@/lib/pptx/toCases'
import type { Thumb } from '@/lib/pptx/thumbs'
import { thumbKey } from '@/lib/pptx/thumbs'
import type { CropRect } from '@/lib/stack/crop'
import { CroppedThumb } from './PptxCaseDetail'

/** Ein Bild aus der ganzen Folie (Bildtafel oder Folie aus dem PDF). */
export interface WholePicture {
  key: string
  slide: number
  thumb?: Thumb
  /** Kurzbezeichnung, z. B. „Tafel“. */
  badge: string
}

/**
 * Ein künftiger Fall in der Vorschau des PowerPoint-Imports (#44): Auswahl,
 * Folien, Titel, Bilder (Klick nimmt ein Bild heraus bzw. wieder auf), Anfang
 * von Text und Notizen, Abzeichen und Hinweis „möglicher Patientenbezug“.
 * Die Folie selbst kann der Browser nicht zeichnen — gezeigt wird, was
 * importiert wird.
 */
export function PptxCaseCard({
  draft,
  title,
  selected,
  allowed,
  imageOn,
  thumbs,
  crops,
  notesFieldId,
  pairs,
  onSelect,
  onTitle,
  onToggleImage,
  onSplitAfter,
  onDetails,
  wholes = [],
  imageShown = () => true,
}: {
  draft: CaseDraft
  title: string
  selected: boolean
  /** false = wird weggelassen (Folien ohne Bild bei „weglassen“). */
  allowed: boolean
  imageOn: (key: string, path: string) => boolean
  thumbs: Record<string, Thumb>
  crops: Record<string, CropRect>
  notesFieldId: string | null
  /** Folienpaare: erste Folie als Frage kennzeichnen. */
  pairs: boolean
  onSelect: (on: boolean) => void
  onTitle: (title: string) => void
  onToggleImage: (key: string, on: boolean) => void
  onSplitAfter: (slideNumber: number) => void
  /** Einzelansicht öffnen (fehlt = kein Knopf). */
  onDetails?: () => void
  /** Bildtafeln bzw. ganze Folien dieses Falls (stehen vorn). */
  wholes?: WholePicture[]
  /** Einzelbilder dieser Folie zeigen (bei „Ganze Folie“ ohne weitere Serien nicht). */
  imageShown?: (slide: number) => boolean
}) {
  const t = useT()
  const first = draft.slides[0]
  const last = draft.slides[draft.slides.length - 1]
  const text = Object.entries(draft.fields)
    .filter(([id]) => id !== notesFieldId)
    .map(([, v]) => v)
    .join('\n\n')
  const notes = notesFieldId ? (draft.fields[notesFieldId] ?? '') : ''
  const skipped = draft.skippedImages + draft.linkedMedia + draft.audio + draft.unsupportedVideos
  const dim = !selected || !allowed

  return (
    <div
      className={[
        // Abgewählt: gestrichelt und ohne Fläche, nur die Bilder blass (Schrift bleibt lesbar).
        'border-border rounded-[var(--radius-card)] border p-3',
        dim ? 'bg-bg border-dashed' : 'bg-surface-2',
      ].join(' ')}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className="text-text flex cursor-pointer items-center gap-2 text-[13px] font-semibold">
          <input
            type="checkbox"
            checked={selected && allowed}
            disabled={!allowed}
            onChange={(e) => onSelect(e.target.checked)}
          />
          {draft.slides.length === 1
            ? t('pptx.slideOne', { n: first })
            : t('pptx.slideRange', { from: first, to: last })}
        </label>
        {draft.slides.length > 1 && (
          <span className="text-text-muted flex flex-wrap items-center gap-1 text-[12px]">
            {draft.slides.map((n, i) => (
              <span key={n} className="flex items-center gap-1">
                {pairs && (
                  <span className="text-text-muted">{i === 0 ? t('pptx.question') : t('pptx.answer')}</span>
                )}
                <span className="text-text">{n}</span>
                {i < draft.slides.length - 1 && (
                  <button
                    type="button"
                    onClick={() => onSplitAfter(n)}
                    title={t('pptx.splitTitle', { n })}
                    className="text-accent-text hover:bg-surface rounded-[3px] px-1 underline-offset-2 hover:underline"
                  >
                    {t('pptx.split')}
                  </button>
                )}
              </span>
            ))}
          </span>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-1.5 text-[11px]">
          {draft.hidden && <Badge>{t('pptx.badgeHidden')}</Badge>}
          {draft.textOnly && <Badge>{t('pptx.badgeText')}</Badge>}
          {draft.videos.length > 0 && (
            <Badge>
              {draft.videos.length === 1 ? t('pptx.badgeVideoOne') : t('pptx.badgeVideoOther', { n: draft.videos.length })}
            </Badge>
          )}
          {skipped > 0 && <Badge title={t('pptx.badgeSkippedTitle')}>{t('pptx.badgeSkipped')}</Badge>}
          {draft.freeRotation > 0 && <Badge title={t('pptx.badgeRotationTitle')}>{t('pptx.badgeRotation')}</Badge>}
        </span>
      </div>

      {draft.sensitive && (
        <p className="text-warning mt-1.5 text-[12px] font-semibold" title={t('pptx.sensitiveTitle')}>
          ⚠ {t('pptx.sensitive')}
        </p>
      )}
      {!allowed && <p className="text-text-muted mt-1.5 text-[12px]">{t('pptx.skippedCase')}</p>}

      <input
        value={title}
        onChange={(e) => onTitle(e.target.value)}
        aria-label={t('pptx.titleLabel')}
        disabled={!allowed}
        className="bg-bg border-border text-text focus:border-accent mt-2 w-full rounded-[3px] border px-2 py-1 text-[13px] outline-none"
      />

      {(wholes.length > 0 || draft.images.some((im) => imageShown(im.slide)) || draft.videos.length > 0) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {wholes.map((w) => (
            <span
              key={w.key}
              title={w.badge}
              className="border-accent relative flex h-16 min-w-16 items-center justify-center overflow-hidden rounded-[3px] border bg-black"
            >
              <CroppedThumb thumb={w.thumb} crop={crops[w.key]} dim={dim} />
              <span className="bg-surface text-text absolute bottom-0 left-0 rounded-tr-[3px] px-1 text-[10px]">{w.badge}</span>
            </span>
          ))}
          {draft.images.filter((im) => imageShown(im.slide)).map((im) => {
            const on = imageOn(im.key, im.image.path)
            const th = thumbs[thumbKey(im.image)]
            return (
              <button
                key={im.key}
                type="button"
                onClick={() => onToggleImage(im.key, !on)}
                title={on ? t('pptx.imageOn') : t('pptx.imageOff')}
                aria-pressed={on}
                className={[
                  'relative flex h-16 min-w-10 items-center justify-center overflow-hidden rounded-[3px] border bg-black',
                  on ? 'border-border' : 'border-danger border-dashed',
                ].join(' ')}
              >
                <CroppedThumb thumb={th} crop={crops[im.key]} dim={!on || dim} />
                {!on && <span className="text-danger absolute inset-0 flex items-center justify-center text-xl">✕</span>}
              </button>
            )
          })}
          {draft.videos.map((v) => {
            const on = imageOn(v.key, v.video.path)
            const th = v.video.poster ? thumbs[thumbKey(v.video.poster)] : undefined
            return (
              <button
                key={v.key}
                type="button"
                onClick={() => onToggleImage(v.key, !on)}
                title={on ? t('pptx.videoOn') : t('pptx.videoOff')}
                aria-pressed={on}
                className={[
                  'relative flex h-16 min-w-16 items-center justify-center overflow-hidden rounded-[3px] border bg-black',
                  on ? 'border-border' : 'border-danger border-dashed',
                ].join(' ')}
              >
                {th && <img src={th.url} alt="" className={['h-16 w-auto', on && !dim ? '' : 'opacity-30'].join(' ')} />}
                <span className="absolute inset-0 flex items-center justify-center text-xl text-white">{on ? '▶' : '✕'}</span>
              </button>
            )
          })}
        </div>
      )}

      <div className="mt-2 flex items-end gap-3">
        <div className="min-w-0 flex-1 text-[12px] leading-snug">
          {text ? (
            <p className="text-text-muted line-clamp-2 whitespace-pre-line">{text}</p>
          ) : (
            !notes && <p className="text-text-muted italic">{t('pptx.noText')}</p>
          )}
          {notes && <p className="text-note mt-0.5 line-clamp-2 whitespace-pre-line">{notes}</p>}
        </div>
        {onDetails && (
        <button
          type="button"
          onClick={onDetails}
          className="bg-surface border-border text-text hover:border-accent shrink-0 rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px]"
        >
          {t('pptx.details')}
        </button>
        )}
      </div>
    </div>
  )
}

function Badge({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className="bg-surface border-border text-text-muted rounded-[3px] border px-1.5 py-0.5">
      {children}
    </span>
  )
}
