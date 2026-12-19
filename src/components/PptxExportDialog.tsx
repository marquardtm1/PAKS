import { useEffect, useMemo, useRef, useState } from 'react'
import type { Case } from '@/lib/types'
import type { Snapshot } from '@/lib/persistence/format'
import { useT } from '@/i18n/useT'
import type { MessageKey } from '@/i18n/de'
import { Modal, ModalButton } from './Modal'
import { Group, Radio } from './DialogControls'
import { useDraftDirty } from '@/hooks/useDraftDirty'
import { hasStack } from '@/lib/caseMedia'
import { formatDate } from '@/lib/dates'
import { visibleFields } from '@/lib/fields'
import { mediaService } from '@/lib/persistence/mediaService'
import { downloadBytes } from '@/lib/persistence/backup'
import { prepareExport } from '@/lib/pptxExport/prepare'
import {
  SIZE_HINT_BYTES,
  SIZE_MAX_BYTES,
  buildPlan,
  defaultPlacement,
  planMedia,
  type ElementKey,
  type MarksMode,
  type Placement,
  type SeriesMode,
  type SlideLayout,
  type StackMode,
} from '@/lib/pptxExport/plan'
import { SHRINK_LONG_PX, pptxFilename, type PptxExportSettings } from '@/lib/pptxExport/settings'

type Scope = 'single' | 'selection' | 'view' | 'all'

const MB = 1024 * 1024
const formatMb = (bytes: number) => (bytes < 10 * MB ? (bytes / MB).toFixed(1) : String(Math.round(bytes / MB)))

/**
 * PowerPoint-Export (#45). Die Präsentation entsteht ganz im Browser; nichts
 * geht an einen Server. Inhalte laufen über die Weitergabe-Prüfung
 * (prepareExport → stripForSharing); private Felder und eigene Notiz nur auf
 * ausdrückliche Wahl, der Lernstand nie. Die Wahl (außer Umfang und
 * Privatem) merkt sich PAKS.
 */
export function PptxExportDialog({
  snapshot,
  singleCase,
  viewCases,
  selectionCases,
  allCases,
  onRemember,
  onDone,
  onClose,
}: {
  snapshot: Snapshot
  /** Aus der Großansicht: nur dieser Fall. */
  singleCase?: Case
  viewCases: Case[]
  /** Mehrfachauswahl (> 1) in Anzeige-Reihenfolge, sonst leer. */
  selectionCases: Case[]
  allCases: Case[]
  onRemember: (chosen: PptxExportSettings) => void
  onDone: (message: string) => void
  onClose: () => void
}) {
  const t = useT()
  const settings = snapshot.settings
  const locale = settings.locale
  // Wählbar ab einem markierten Fall, vorbelegt erst ab zwei: ein einzelner
  // markierter Fall ist meist nur der gerade angeklickte.
  const hasSelection = selectionCases.length > 0
  const preferSelection = selectionCases.length > 1
  const [scope, setScope] = useState<Scope>(singleCase ? 'single' : preferSelection ? 'selection' : 'view')
  const [layout, setLayout] = useState<SlideLayout>(settings.pptxExportLayout)
  const [series, setSeries] = useState<SeriesMode>(settings.pptxExportSeries)
  const [stacks, setStacks] = useState<StackMode>(settings.pptxExportStacks)
  const [marks, setMarks] = useState<MarksMode>(settings.pptxExportMarks)
  const [videos, setVideos] = useState(settings.pptxExportVideos)
  const [theme, setTheme] = useState(settings.pptxExportTheme)
  const [shrink, setShrink] = useState(settings.pptxExportShrink)
  const [titleSlide, setTitleSlide] = useState(settings.pptxExportTitleSlide)
  const [titleText, setTitleText] = useState('')
  const [placement, setPlacement] = useState<Partial<Record<ElementKey, Placement>>>(settings.pptxExportPlacement)
  const [includePrivate, setIncludePrivate] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number; packing: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const busy = progress !== null

  const source = useMemo(
    () =>
      scope === 'single' && singleCase
        ? [singleCase]
        : scope === 'selection'
          ? selectionCases
          : scope === 'all'
            ? allCases
            : viewCases,
    [scope, singleCase, selectionCases, allCases, viewCases],
  )

  const prepared = useMemo(
    () =>
      prepareExport(
        source,
        {
          fieldDefs: snapshot.fieldDefs,
          tagGroups: snapshot.tagGroups,
          packages: snapshot.packages,
          personalNotes: snapshot.personalNotes,
        },
        { includePrivate },
      ),
    [source, snapshot.fieldDefs, snapshot.tagGroups, snapshot.packages, snapshot.personalNotes, includePrivate],
  )

  // Felder zur Wahl: sichtbare, nicht private, die im Umfang Text haben.
  const fieldRows = useMemo(
    () =>
      visibleFields(prepared.fieldDefs).filter((d) =>
        prepared.cases.some((ec) => (ec.case.fields[d.id] ?? '').trim()),
      ),
    [prepared],
  )
  const hiddenFieldIds = useMemo(
    () => prepared.fieldDefs.filter((d) => d.hidden).map((d) => d.id),
    [prepared.fieldDefs],
  )
  const effectivePlacement = useMemo(() => {
    const p: Partial<Record<ElementKey, Placement>> = { ...placement }
    // Ausgeblendete Felder (nicht privat) gehen nicht auf die Folie.
    for (const id of hiddenFieldIds) p[`field:${id}`] = 'omit'
    return p
  }, [placement, hiddenFieldIds])

  const hasStacks = prepared.cases.some((ec) => hasStack(ec.case))
  const hasVideos = prepared.cases.some((ec) => ec.case.items.some((it) => it.kind === 'video'))
  const hasMarks = prepared.cases.some((ec) =>
    ec.case.items.some((it) => (it.annotations?.length ?? 0) > 0 || (it.slices ?? []).some((s) => (s.annotations?.length ?? 0) > 0)),
  )
  const canPrivate = prepared.privateFieldNames.length > 0 || prepared.hasPersonalNotes

  const plan = useMemo(
    () =>
      buildPlan(
        prepared.cases,
        {
          layout,
          series,
          stacks,
          marks,
          videos,
          placement: effectivePlacement,
          titleSlide: titleSlide ? { title: titleText || t('pptxExport.titleDefault'), subtitle: formatDate(Date.now(), locale) } : undefined,
        },
        { fieldDefs: prepared.fieldDefs, tagGroups: prepared.tagGroups, settings, locale },
      ),
    [prepared, layout, series, stacks, marks, videos, effectivePlacement, titleSlide, titleText, settings, locale, t],
  )

  // Geschätzte Dateigröße: Summe der Dateien (Bilder und eingebettete Videos).
  const [size, setSize] = useState<number | null>(null)
  useEffect(() => {
    let active = true
    setSize(null)
    const hashes = planMedia(plan)
    const timer = setTimeout(async () => {
      let sum = 0
      for (const h of hashes) {
        const b = await mediaService.get(h)
        if (!active) return
        sum += b?.size ?? 0
      }
      if (active) setSize(sum)
    }, 250)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [plan])

  const picturesTotal = plan.slides.reduce((n, s) => n + s.pictures.length, 0)
  /** Einzahl/Mehrzahl über getrennte Schlüssel …One/…Other. */
  const plural = (n: number, one: MessageKey, other: MessageKey, params: Record<string, string | number> = {}) =>
    t(n === 1 ? one : other, { n, ...params })
  const nothing = prepared.cases.length === 0
  const tooBig = size !== null && size > SIZE_MAX_BYTES && !shrink
  const blocked = nothing || tooBig
  const [nudge, setNudge] = useState(0)

  const chosen: PptxExportSettings = {
    pptxExportLayout: layout,
    pptxExportSeries: series,
    pptxExportStacks: stacks,
    pptxExportMarks: marks,
    pptxExportVideos: videos,
    pptxExportTheme: theme,
    pptxExportShrink: shrink,
    pptxExportTitleSlide: titleSlide,
    pptxExportPlacement: placement,
  }
  const dirty = useDraftDirty({ scope, chosen, titleText, includePrivate })

  async function create() {
    if (blocked) {
      setNudge((n) => n + 1)
      return
    }
    setError(null)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setProgress({ done: 0, total: picturesTotal, packing: false })
    try {
      const { writePptx } = await import('@/lib/pptxExport/write')
      const result = await writePptx(plan, {
        theme,
        marks,
        maxLong: shrink ? SHRINK_LONG_PX : undefined,
        title: titleSlide ? titleText || t('pptxExport.titleDefault') : t('pptxExport.titleDefault'),
        getMedia: (h) => mediaService.get(h),
        signal: ctrl.signal,
        onProgress: setProgress,
      })
      if (result.missing.length > 0 && !window.confirm(t('pptxExport.missing', { n: result.missing.length }))) {
        setProgress(null)
        return
      }
      downloadBytes(result.bytes, pptxFilename(), 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
      onRemember(chosen)
      onDone(t('pptxExport.saved', { n: plan.slides.length }))
    } catch (e) {
      setProgress(null)
      if ((e as Error)?.name === 'AbortError') return
      setError(t('pptxExport.failed', { error: (e as Error)?.message ?? String(e) }))
    } finally {
      abortRef.current = null
    }
  }

  const cancelRun = () => abortRef.current?.abort()
  const close = () => {
    abortRef.current?.abort()
    onClose()
  }

  const selectClass =
    'bg-bg border-border text-text focus:border-accent rounded-[3px] border px-2 py-0.5 text-[13px] outline-none'
  const row = 'flex flex-wrap items-center gap-x-5 gap-y-1.5'

  const placeRow = (key: ElementKey, label: string, extra?: React.ReactNode) => (
    <label key={key} className="text-text flex items-center justify-between gap-3">
      <span className="min-w-0 truncate">
        {label}
        {extra}
      </span>
      <select
        value={effectivePlacement[key] ?? defaultPlacement(key)}
        onChange={(e) => setPlacement((p) => ({ ...p, [key]: e.target.value as Placement }))}
        className={selectClass}
      >
        <option value="slide">{t('pptxExport.place.slide')}</option>
        <option value="notes">{t('pptxExport.place.notes')}</option>
        <option value="omit">{t('pptxExport.place.omit')}</option>
      </select>
    </label>
  )

  const notAllowed = prepared.excluded.filter((e) => e.reason === 'package-not-allowed')
  const videoRefs = prepared.excluded.filter((e) => e.reason === 'video-ref')
  const warnCount = (kind: string) => plan.warnings.filter((w) => w.kind === kind).length

  return (
    <Modal
      dirty={dirty && !busy}
      title={t('pptxExport.title')}
      onClose={close}
      maxWidth={640}
      footer={
        busy ? (
          <ModalButton onClick={cancelRun}>{t('common.cancel')}</ModalButton>
        ) : (
          <>
            <ModalButton onClick={close}>{t('common.cancel')}</ModalButton>
            <ModalButton variant="primary" muted={blocked} onClick={create}>
              {plural(plan.slides.length, 'pptxExport.createOne', 'pptxExport.createOther')}
            </ModalButton>
          </>
        )
      }
    >
      {busy ? (
        <div className="flex flex-col gap-3 p-5 text-[13px]" role="status">
          <p className="text-text">
            {progress.packing
              ? t('pptxExport.packing')
              : t('pptxExport.progress', { done: progress.done, total: Math.max(progress.total, progress.done) })}
          </p>
          <div className="bg-surface-2 h-2 w-full overflow-hidden rounded-full">
            <div
              className="bg-accent h-full transition-[width]"
              style={{ width: `${progress.packing ? 100 : progress.total ? (100 * progress.done) / progress.total : 0}%` }}
            />
          </div>
          <p className="text-text-muted text-xs leading-relaxed">{t('pptxExport.localOnly')}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-5 p-5 text-[13px]">
          <p className="text-text-muted text-xs leading-relaxed">{t('pptxExport.intro')}</p>

          <Group label={t('pptxExport.scope')}>
            {singleCase && (
              <Radio checked={scope === 'single'} onChange={() => setScope('single')}>
                {t('pptxExport.scopeSingle', { title: singleCase.title || t('pptxExport.untitled') })}
              </Radio>
            )}
            {hasSelection && (
              <Radio checked={scope === 'selection'} onChange={() => setScope('selection')}>
                {t('practice.start.sourceSelection', { n: selectionCases.length })}
              </Radio>
            )}
            <Radio checked={scope === 'view'} onChange={() => setScope('view')}>
              {t('practice.start.sourceFilter', { n: viewCases.length })}
            </Radio>
            <Radio checked={scope === 'all'} onChange={() => setScope('all')}>
              {t('practice.start.sourceAll', { n: allCases.length })}
            </Radio>
            {notAllowed.length > 0 && (
              <details className="text-text-muted text-xs leading-relaxed">
                <summary className="text-text cursor-pointer">
                  {t(notAllowed.length === 1 ? 'pptxExport.notAllowedOne' : 'pptxExport.notAllowedOther', { n: notAllowed.length })}
                </summary>
                <p className="mt-1">{t('pptxExport.notAllowedWhy')}</p>
                <ul className="mt-1 list-disc pl-5">
                  {notAllowed.slice(0, 20).map((e) => (
                    <li key={e.id}>{e.title || t('pptxExport.untitled')}</li>
                  ))}
                  {notAllowed.length > 20 && <li>{t('pptxExport.andMore', { n: notAllowed.length - 20 })}</li>}
                </ul>
              </details>
            )}
            {videoRefs.length > 0 && (
              <p className="text-text-muted text-xs leading-relaxed">
                {plural(videoRefs.length, 'pptxExport.videoRefsOne', 'pptxExport.videoRefsOther')}
              </p>
            )}
            {nothing && (
              <p
                key={nudge}
                role={nudge ? 'alert' : undefined}
                className={[
                  'text-[12px] leading-relaxed',
                  nudge ? 'text-danger animate-[required-nudge_0.35s_ease-out] font-medium' : 'text-text-muted',
                ].join(' ')}
              >
                {t('pptxExport.nothing')}
              </p>
            )}
          </Group>

          <Group label={t('pptxExport.layout')}>
            <Radio checked={layout === 'single'} onChange={() => setLayout('single')} hint={t('pptxExport.layoutSingleHint')}>
              {t('pptxExport.layoutSingle')}
            </Radio>
            <Radio checked={layout === 'quiz'} onChange={() => setLayout('quiz')} hint={t('pptxExport.layoutQuizHint')}>
              {t('pptxExport.layoutQuiz')}
            </Radio>
            <Radio checked={layout === 'image'} onChange={() => setLayout('image')} hint={t('pptxExport.layoutImageHint')}>
              {t('pptxExport.layoutImage')}
            </Radio>
          </Group>

          <Group label={t('pptxExport.content')} disabled={layout === 'image'}>
            <div className="flex flex-col gap-1.5">
              {placeRow('title', t('pptxExport.el.title'))}
              {fieldRows.map((d) => placeRow(`field:${d.id}`, d.name))}
              {placeRow('categories', t('pptxExport.el.categories'))}
              {placeRow('freeTags', t('pptxExport.el.freeTags'))}
              {placeRow('legend', t('pptxExport.el.legend'))}
            </div>
            {layout === 'image' && <p className="text-text-muted text-xs">{t('pptxExport.contentImageHint')}</p>}
            {layout === 'quiz' && <p className="text-text-muted text-xs leading-relaxed">{t('pptxExport.contentQuizHint')}</p>}
          </Group>

          <Group label={t('pptxExport.pictures')}>
            <div className="flex flex-col gap-1.5">
              <span className="text-text-muted text-xs">{t('pptxExport.series')}</span>
              <div className={row}>
                <Radio checked={series === 'each'} onChange={() => setSeries('each')}>
                  {t('pptxExport.seriesEach')}
                </Radio>
                <Radio checked={series === 'grid'} onChange={() => setSeries('grid')}>
                  {t('pptxExport.seriesGrid')}
                </Radio>
                <Radio checked={series === 'first'} onChange={() => setSeries('first')}>
                  {t('pptxExport.seriesFirst')}
                </Radio>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className={['text-text-muted text-xs', hasStacks ? '' : 'opacity-50'].join(' ')}>{t('pptxExport.stacks')}</span>
              <div className={row}>
                <Radio checked={stacks === 'cover'} disabled={!hasStacks} onChange={() => setStacks('cover')}>
                  {t('pptxExport.stacksCover')}
                </Radio>
                <Radio checked={stacks === 'annotated'} disabled={!hasStacks} onChange={() => setStacks('annotated')}>
                  {t('pptxExport.stacksAnnotated')}
                </Radio>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className={['text-text-muted text-xs', hasMarks ? '' : 'opacity-50'].join(' ')}>{t('pptxExport.marks')}</span>
              <div className={row}>
                <Radio checked={marks === 'shapes'} disabled={!hasMarks} onChange={() => setMarks('shapes')} title={t('pptxExport.marksShapesTitle')}>
                  {t('pptxExport.marksShapes')}
                </Radio>
                <Radio checked={marks === 'burned'} disabled={!hasMarks} onChange={() => setMarks('burned')} title={t('pptxExport.marksBurnedTitle')}>
                  {t('pptxExport.marksBurned')}
                </Radio>
                <Radio checked={marks === 'none'} disabled={!hasMarks} onChange={() => setMarks('none')}>
                  {t('pptxExport.marksNone')}
                </Radio>
              </div>
            </div>
            <label className={['text-text flex cursor-pointer items-center gap-2', hasVideos ? '' : 'opacity-50'].join(' ')}>
              <input type="checkbox" checked={videos} disabled={!hasVideos} onChange={(e) => setVideos(e.target.checked)} />
              {t('pptxExport.videos')}
            </label>
            <label className="text-text flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={shrink} onChange={(e) => setShrink(e.target.checked)} />
              {t('pptxExport.shrink', { px: SHRINK_LONG_PX })}
            </label>
          </Group>

          <Group label={t('pptxExport.design')}>
            <div className={row}>
              <Radio checked={theme === 'dark'} onChange={() => setTheme('dark')}>
                {t('pptxExport.themeDark')}
              </Radio>
              <Radio checked={theme === 'light'} onChange={() => setTheme('light')}>
                {t('pptxExport.themeLight')}
              </Radio>
            </div>
            <label className="text-text flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={titleSlide} onChange={(e) => setTitleSlide(e.target.checked)} />
              {t('pptxExport.titleSlide')}
            </label>
            {titleSlide && (
              <input
                value={titleText}
                onChange={(e) => setTitleText(e.target.value)}
                placeholder={t('pptxExport.titleDefault')}
                className="bg-bg border-border text-text focus:border-accent rounded-[3px] border px-2 py-1 text-[13px] outline-none"
              />
            )}
          </Group>

          {canPrivate && (
            <Group label={t('pptxExport.private')}>
              <label className="text-text flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={includePrivate}
                  onChange={(e) => setIncludePrivate(e.target.checked)}
                />
                <span className="flex flex-col">
                  <span>{t('pptxExport.privateInclude')}</span>
                  <span className="text-text-muted text-xs leading-relaxed">
                    {includePrivate
                      ? t('pptxExport.privateWarning')
                      : t('pptxExport.privateLeft', {
                          names: [
                            ...prepared.privateFieldNames,
                            ...(prepared.hasPersonalNotes ? [t('pptxExport.slide.personalNote')] : []),
                          ].join(', '),
                        })}
                  </span>
                </span>
              </label>
              {includePrivate && layout !== 'image' && placeRow('private', t('pptxExport.el.private'))}
            </Group>
          )}

          <Group label={t('pptxExport.summary')}>
            <ul className="text-text-muted flex list-disc flex-col gap-1 pl-5 text-xs leading-relaxed">
              <li>
                {plural(prepared.cases.length, 'pptxExport.summaryCasesOne', 'pptxExport.summaryCasesOther')},{' '}
                {plural(plan.slides.length, 'pptxExport.summarySlidesOne', 'pptxExport.summarySlidesOther')}
              </li>
              <li>
                {size === null
                  ? t('pptxExport.sizeEstimating')
                  : t(shrink ? 'pptxExport.sizeAtMost' : 'pptxExport.size', { mb: formatMb(size) })}
              </li>
              {size !== null && size > SIZE_HINT_BYTES && !tooBig && <li className="text-warning">{t('pptxExport.sizeHint')}</li>}
              {tooBig && (
                <li key={nudge} role={nudge ? 'alert' : undefined} className="text-danger font-medium">
                  {t('pptxExport.sizeTooBig', { max: formatMb(SIZE_MAX_BYTES) })}
                </li>
              )}
              {warnCount('video-not-embeddable') > 0 && (
                <li>{plural(warnCount('video-not-embeddable'), 'pptxExport.warnVideoOne', 'pptxExport.warnVideoOther')}</li>
              )}
              {warnCount('video-no-poster') > 0 && (
                <li>{plural(warnCount('video-no-poster'), 'pptxExport.warnNoPosterOne', 'pptxExport.warnNoPosterOther')}</li>
              )}
              {warnCount('text-to-notes') > 0 && (
                <li>{plural(warnCount('text-to-notes'), 'pptxExport.warnTextOne', 'pptxExport.warnTextOther')}</li>
              )}
              <li>{t('pptxExport.neverLearning')}</li>
            </ul>
          </Group>

          {error && <p className="text-danger text-xs leading-relaxed">{error}</p>}
        </div>
      )}
    </Modal>
  )
}

