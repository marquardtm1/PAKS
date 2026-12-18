import { useRef, useState } from 'react'
import type { MediaItem } from '@/lib/types'
import { buildItem, isStack, itemCoverHash } from '@/lib/caseMedia'
import { extractVideoThumbnail } from '@/lib/video'
import { useMediaUrl } from '@/hooks/useMediaUrl'
import { useT } from '@/i18n/useT'
import { StackPreview } from './StackPreview'
import { ImageCropDialog } from './ImageCropDialog'
import { StackImportDialog, type StackSource } from './StackImportDialog'

type Stored = { hash: string; mime: string; size?: number }

const smallBtn =
  'bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2 py-1 text-[12px] transition-colors disabled:opacity-40 disabled:hover:border-border'

/**
 * Bereich „Medien“ im Formular (#41): alle Serien eines Falls — Einzelbilder,
 * Stapel, Videos — hinzufügen, umordnen, benennen, entfernen; Einzelbilder
 * zuschneiden. Ein eingebetteter Stapel blättert erst nach einem Klick hinein.
 */
export function SeriesEditor({
  series,
  onChange,
  store,
  onCropped,
}: {
  series: MediaItem[]
  onChange: (next: MediaItem[]) => void
  /** Datei im Bild-Speicher ablegen (sperrt solange das Speichern des Formulars). */
  store: (data: Blob) => Promise<Stored>
  /** Ein Einzelbild wurde zugeschnitten: Original zum Löschen vormerken. */
  onCropped: (originalHash: string) => void
}) {
  const t = useT()
  const [stackSource, setStackSource] = useState<StackSource | null>(null)
  const [cropIndex, setCropIndex] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const imageInput = useRef<HTMLInputElement>(null)
  const stackInput = useRef<HTMLInputElement>(null)
  const videoStackInput = useRef<HTMLInputElement>(null)
  const videoInput = useRef<HTMLInputElement>(null)

  const update = (i: number, patch: Partial<MediaItem>) =>
    onChange(series.map((it, k) => (k === i ? { ...it, ...patch } : it)))
  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= series.length) return
    const next = [...series]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  const remove = (i: number) => {
    if (!window.confirm(t('series.removeConfirm'))) return
    onChange(series.filter((_, k) => k !== i))
  }

  async function addImages(files: FileList | null) {
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith('image/'))
    if (!list.length) return
    setBusy(true)
    try {
      const items: MediaItem[] = []
      for (const f of list) {
        const s = await store(f)
        items.push(buildItem({ kind: 'image', media: s.hash, mime: s.mime }))
      }
      onChange([...series, ...items])
    } finally {
      setBusy(false)
    }
  }
  async function addVideo(file: File | undefined) {
    if (!file || !file.type.startsWith('video/')) return
    setBusy(true)
    try {
      const s = await store(file)
      let poster: string | undefined
      try {
        poster = (await store(await extractVideoThumbnail(file))).hash
      } catch {
        // Vorschaubild ist Komfort.
      }
      onChange([...series, buildItem({ kind: 'video', media: s.hash, mime: s.mime, poster })])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {series.length === 0 && (
        <p className="text-text-muted text-[13px]">{t('series.empty')}</p>
      )}
      {series.map((it, i) => (
        <div
          key={it.id}
          className="border-border bg-surface-2 flex items-start gap-3 rounded-[var(--radius-card)] border p-2"
        >
          {isStack(it) ? (
            <StackPreview item={it} className="h-[120px] w-[120px]" />
          ) : (
            <SeriesThumb item={it} />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="text-text-muted text-[12px]">
              {isStack(it)
                ? t('series.kindStack', { n: it.slices.length })
                : it.kind === 'image'
                  ? t('stack.seriesImage')
                  : t('stack.seriesVideo')}
              {i === 0 && <span className="text-accent-text"> · {t('series.first')}</span>}
            </div>
            <input
              value={it.label ?? ''}
              onChange={(e) => update(i, { label: e.target.value || undefined })}
              placeholder={t('series.namePlaceholder', { n: i + 1 })}
              aria-label={t('series.name')}
              className="bg-bg border-border text-text focus:border-accent w-full rounded-[var(--radius-card)] border px-2 py-1 text-[13px] outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={smallBtn} disabled={i === 0} onClick={() => move(i, -1)} aria-label={t('series.up')} title={t('series.up')}>
                ▲
              </button>
              <button type="button" className={smallBtn} disabled={i === series.length - 1} onClick={() => move(i, 1)} aria-label={t('series.down')} title={t('series.down')}>
                ▼
              </button>
              {it.kind === 'image' && (
                <button
                  type="button"
                  className={smallBtn}
                  onClick={() => {
                    if (it.annotations?.length && !window.confirm(t('series.cropDropsMarkings'))) return
                    setCropIndex(i)
                  }}
                >
                  {t('series.crop')}
                </button>
              )}
              <button
                type="button"
                className={smallBtn + ' hover:border-danger hover:text-danger'}
                onClick={() => remove(i)}
              >
                {t('series.remove')}
              </button>
            </div>
          </div>
        </div>
      ))}

      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={smallBtn} disabled={busy} onClick={() => imageInput.current?.click()}>
          {t('series.addImage')}
        </button>
        <button type="button" className={smallBtn} disabled={busy} onClick={() => stackInput.current?.click()}>
          {t('series.addStack')}
        </button>
        <button type="button" className={smallBtn} disabled={busy} onClick={() => videoStackInput.current?.click()}>
          {t('series.addVideoStack')}
        </button>
        <button type="button" className={smallBtn} disabled={busy} onClick={() => videoInput.current?.click()}>
          {t('series.addVideo')}
        </button>
      </div>
      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void addImages(e.target.files)
          e.target.value = ''
        }}
      />
      <input
        ref={stackInput}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'))
          if (files.length) setStackSource({ kind: 'images', files })
          e.target.value = ''
        }}
      />
      <input
        ref={videoStackInput}
        type="file"
        accept="video/*,.mp4,.mov,.m4v"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) setStackSource({ kind: 'video', file })
          e.target.value = ''
        }}
      />
      <input
        ref={videoInput}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          void addVideo(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      {stackSource && (
        <StackImportDialog
          source={stackSource}
          submitLabel={t('series.addStackSubmit')}
          onImport={(r) => {
            onChange([...series, r.item])
            setStackSource(null)
          }}
          onClose={() => setStackSource(null)}
        />
      )}
      {cropIndex !== null && series[cropIndex]?.media && (
        <ImageCropDialog
          hash={series[cropIndex].media!}
          onDone={(s) => {
            const old = series[cropIndex]
            if (old.media) onCropped(old.media)
            // Neuer Ausschnitt → neue Koordinaten: Markierungen passen nicht mehr.
            onChange(
              series.map((it, k) =>
                k === cropIndex
                  ? { ...buildItem({ kind: 'image', media: s.hash, mime: s.mime }), label: old.label }
                  : it,
              ),
            )
            setCropIndex(null)
          }}
          onClose={() => setCropIndex(null)}
        />
      )}
    </div>
  )
}

function SeriesThumb({ item }: { item: MediaItem }) {
  const url = useMediaUrl(itemCoverHash(item))
  return (
    <div className="relative h-[120px] w-[120px] shrink-0 overflow-hidden rounded-[var(--radius-card)] bg-black">
      {url && <img src={url} alt="" className="absolute inset-0 h-full w-full object-contain" />}
      {item.kind !== 'image' && (
        <span className="absolute inset-0 flex items-center justify-center text-xl text-white/80">▶</span>
      )}
    </div>
  )
}
