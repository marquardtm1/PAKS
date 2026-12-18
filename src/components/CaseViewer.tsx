import { useEffect, useRef, useState } from 'react'
import type { Case, FieldDef, Settings } from '@/lib/types'
import { useT } from '@/i18n/useT'
import { caseKind, coverSliceIndex, frameAnnotations, isStack, sliceCount, videoPathOf } from '@/lib/caseMedia'
import { WheelStepper, applySliceNav, stackKey } from '@/lib/stack/navigation'
import { StackStage, type StackTool } from './StackStage'
import { StackTools } from './StackTools'
import { SeriesBar } from './SeriesBar'
import { colorHex, computeAnnotationIndices, hasLabel } from '@/lib/annotations'
import { AnnColorDot, AnnShapeIcon } from './Lightbox'
import { useMediaUrl } from '@/hooks/useMediaUrl'
import { fieldsWithRole, titleRoleOf } from '@/lib/practice/roles'
import { withPersonalNote } from '@/lib/fields'
import { FieldTextList } from './FieldTexts'
import { CaseSidePanel, PanelSection } from './CaseSidePanel'
import { MediaStage, type MediaStageHandle } from './MediaStage'
import { useReadableText } from '@/hooks/useReadableText'
import { useCine } from '@/hooks/useCine'
import type { CineMode } from '@/lib/slideshow/settings'

/*
 * Gemeinsame Bildbühne von Übung und Diashow (#36): Serienleiste, Stapel mit
 * Blättern, Bild mit Zoom, Video; Frage und Lösung im Seitenpanel (#34).
 * Vor dem Aufdecken nur Bild und Frage-Felder (Übungs-Rollen), danach
 * Markierungen, Antwortfelder samt eigener Notiz.
 */

/**
 * Ein Fall: Bild/Video/Text als Frage, nach dem Aufdecken die Auflösung.
 * Stapel (#41): Mausrad und ↑/↓ (Pos1/Ende) blättern die Schichten direkt —
 * in der Übung wechselt das Rad nie den Fall; Bild↑/Bild↓ wechselt die Serie.
 * Markierungen (je Schicht) erst nach dem Aufdecken.
 */
/** Was die Diashow anders macht als die Übung. */
export interface SlideshowViewerOptions {
  /** Erste zeigbare Serie (Textserien und Pfad-Videos überspringen). */
  initialSeries: number
  /** Rad blättert bei Stapeln die Schichten („Stapel durchblättern“), sonst wechselt es den Fall. */
  wheelSlices: boolean
  /** Schalter „Stapel durchblättern“ (S) oben rechts; nur wenn die Diashow Stapel enthält. */
  wheelToggle?: { on: boolean; onToggle: () => void }
  /** Rad wechselt den Fall (−1 zurück, 1 weiter). */
  onWheelCase: (dir: number) => void
  /** Selbst eingegriffen (Blättern, Rad, Serienwechsel, Ziehen) → Timer und Film halten an. */
  onInteract: () => void
  /** Länge des eingebetteten Videos, sobald bekannt. */
  onVideoMs: (ms: number) => void
  /** Zusätzliche Fall-Infos nach dem Aufdecken (Kategorien), vor den Feldern. */
  answerExtra?: React.ReactNode
  /** Stapel als Film: an/aus, Geschwindigkeit, Art; läuft nur, solange nicht angehalten. */
  cine?: { on: boolean; fps: number; mode: CineMode; running: boolean }
  /** Bedienelemente ausgeblendet (Maus still): Serienleiste und Stapel-Werkzeuge mit. */
  controlsHidden?: boolean
  /** Nicht angehalten: ein Video spielt, bei Pause (Leertaste) hält es an. */
  playing?: boolean
}

export function CaseViewer({
  c,
  revealed,
  fieldDefs,
  settings,
  personalNote,
  stageRef,
  stageKey,
  panelOpen,
  slideshow,
}: {
  c: Case
  revealed: boolean
  fieldDefs: FieldDef[]
  settings: Settings
  personalNote?: string
  stageRef: React.RefObject<MediaStageHandle | null>
  stageKey: string
  /** Seitenpanel (Frage/Lösung) eingeblendet? */
  panelOpen: boolean
  /** Diashow (#36): Abweichungen von der Übung. Fehlt = Übung. */
  slideshow?: SlideshowViewerOptions
}) {
  const t = useT()
  const readable = useReadableText('dark')
  const kind = caseKind(c)
  // Serie und Schicht (CaseViewer ist je Fall neu, kein Zurücksetzen nötig).
  const [series, setSeries] = useState(slideshow?.initialSeries ?? 0)
  const item = c.items[Math.min(series, Math.max(0, c.items.length - 1))]
  const itemIsStack = isStack(item)
  const [slice, setSlice] = useState(() => coverSliceIndex(c.items[slideshow?.initialSeries ?? 0]))
  const count = sliceCount(item)
  const at = Math.min(slice, Math.max(0, count - 1))
  const [stackTool, setStackTool] = useState<StackTool>('scroll')
  const viewRef = useRef<HTMLDivElement>(null)
  const stepper = useRef(new WheelStepper())
  const nav = useRef({ itemIsStack, count, series, items: c.items.length, slideshow })
  nav.current = { itemIsStack, count, series, items: c.items.length, slideshow }
  const goSeries = (next: number) => {
    if (next < 0 || next >= c.items.length) return
    setSeries(next)
    setSlice(coverSliceIndex(c.items[next]))
  }
  // Film (Diashow): gilt für die gezeigte Serie, wenn sie ein Stapel ist.
  // Diashow: Video hält mit der Show an und läuft mit ihr weiter (nicht nach dem Ende neu).
  const videoRef = useRef<HTMLVideoElement>(null)
  const videoPlaying = slideshow?.playing
  useEffect(() => {
    const v = videoRef.current
    if (!v || videoPlaying === undefined) return
    if (!videoPlaying) v.pause()
    else if (v.paused && !v.ended) void v.play().catch(() => {})
  }, [videoPlaying, item?.id])
  const cine = slideshow?.cine
  useCine({
    running: !!cine?.on && cine.running && itemIsStack,
    count,
    fps: cine?.fps ?? 10,
    mode: cine?.mode ?? 'loop',
    current: at,
    onFrame: setSlice,
    resetKey: series,
  })
  const goSeriesRef = useRef(goSeries)
  goSeriesRef.current = goSeries

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      const n = nav.current
      const k = stackKey(e)
      if (k?.kind === 'series') {
        if (n.items > 1) {
          e.preventDefault()
          n.slideshow?.onInteract()
          goSeriesRef.current(n.series + k.delta)
        }
        return
      }
      if (k && n.itemIsStack) {
        e.preventDefault()
        n.slideshow?.onInteract()
        setSlice((s) => applySliceNav(k, Math.min(s, n.count - 1), n.count))
        return
      }
      const key = e.key.toLowerCase()
      if ((key === 'b' || key === 'v') && n.itemIsStack && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        setStackTool(key === 'b' ? 'scroll' : 'pan')
      }
    }
    document.addEventListener('keydown', onKey)
    const root = viewRef.current
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return
      if ((e.target as HTMLElement).closest('[data-scrollable]')) return
      const n = nav.current
      // Diashow: das Rad blättert Schichten nur mit „Stapel durchblättern“, sonst den Fall.
      const slices = n.itemIsStack && (!n.slideshow || n.slideshow.wheelSlices)
      if (!slices && !n.slideshow) return
      e.preventDefault()
      const steps = stepper.current.push(e.deltaY, e.deltaMode)
      if (!steps) return
      if (!slices) {
        n.slideshow?.onWheelCase(Math.sign(steps))
        return
      }
      n.slideshow?.onInteract()
      const total = n.count
      setSlice((s) => Math.min(total - 1, Math.max(0, Math.min(s, total - 1) + steps)))
    }
    // Diashow: Ziehen im Bild (Verschieben, Blättern, Regler, Serienleiste) zählt als Eingreifen.
    let down: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY }
    }
    const onMove = (e: PointerEvent) => {
      if (!down || !e.buttons) return
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) {
        down = null
        nav.current.slideshow?.onInteract()
      }
    }
    const onUp = () => {
      down = null
    }
    root?.addEventListener('wheel', onWheel, { passive: false })
    root?.addEventListener('pointerdown', onDown)
    root?.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      document.removeEventListener('keydown', onKey)
      root?.removeEventListener('wheel', onWheel)
      root?.removeEventListener('pointerdown', onDown)
      root?.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [])

  const stageHash =
    item?.kind === 'image' ? item.media : item?.kind === 'video' || item?.kind === 'video-ref' ? item.poster : undefined
  const coverUrl = useMediaUrl(stageHash)
  const videoUrl = useMediaUrl(item?.kind === 'video' ? item.media : undefined)
  // Diashow: der Titel erscheint erst nach dem Aufdecken.
  const titleRole = slideshow ? 'answer' : titleRoleOf(c, settings)
  const questionFields = fieldsWithRole(c, fieldDefs, 'question')
  const answerFields = withPersonalNote(
    fieldsWithRole(c, fieldDefs, 'answer'),
    personalNote,
    t('caseForm.personalNote'),
  )
  const annotations = item?.kind === 'image' || itemIsStack ? frameAnnotations(item, at) : []
  const indices = computeAnnotationIndices(annotations)
  // Markierungen: bei Stapeln über alle Schichten (mit Schicht, Klick springt hin).
  // Beschriftete mit Text, die übrigen darunter unter „Ohne Beschriftung“.
  type Entry = { a: (typeof annotations)[number]; slice: number; n: number | undefined }
  const labeled: Entry[] = []
  const unlabeled: Entry[] = []
  const collect = (a: Entry['a'], s: number, n: number | null | undefined) =>
    (hasLabel(a) ? labeled : unlabeled).push({ a, slice: s, n: n ?? undefined })
  if (itemIsStack) {
    item.slices.forEach((sl, s) => {
      const list = sl.annotations ?? []
      const idx = computeAnnotationIndices(list)
      for (const a of list) collect(a, s, idx.get(a.id))
    })
  } else {
    for (const a of annotations) collect(a, 0, indices.get(a.id))
  }
  const sliceButton = (s: number) =>
    itemIsStack && (
      <button
        type="button"
        onClick={() => setSlice(s)}
        title={t('stack.sliceJump', { n: s + 1 })}
        className={`shrink-0 text-[11px] tabular-nums ${s === at ? 'text-text' : 'text-text-muted'} hover:underline`}
      >
        {t('stack.sliceShort', { n: s + 1 })}
      </button>
    )
  const title = c.title.trim()
  const isText = kind === 'text'

  const question = (
    <>
      {titleRole === 'question' && title && (
        <h2 className={`font-semibold text-white ${isText ? 'text-2xl' : 'text-lg'}`}>{title}</h2>
      )}
      {questionFields.length > 0 && (
        <FieldTextList
          entries={questionFields}
          textClassName={`${isText ? 'text-[18px]' : 'text-[15px]'} leading-relaxed text-white`}
        />
      )}
    </>
  )
  const hasQuestionText = (titleRole === 'question' && !!title) || questionFields.length > 0
  const hasAnswerText =
    (titleRole === 'answer' && !!title) ||
    !!slideshow?.answerExtra ||
    answerFields.length > 0 ||
    labeled.length > 0 ||
    unlabeled.length > 0
  // Lösung: Titel (Rolle „Lösung“), Antwortfelder samt eigener Notiz und die
  // beschrifteten Markierungen — alles erst nach dem Aufdecken (die
  // Markierungen im Bild ebenso, annotationsVisible={revealed}).
  const answerContent = (
    <>
      {titleRole === 'answer' && title && (
        <h2 className={`mb-2 font-semibold text-white ${isText ? 'text-2xl' : 'text-lg'}`}>{title}</h2>
      )}
      {slideshow?.answerExtra}
      {answerFields.length > 0 && (
        <FieldTextList
          entries={answerFields}
          textClassName={`${isText ? 'text-[17px]' : 'text-[15px]'} leading-relaxed text-white`}
        />
      )}
      {labeled.length > 0 && (
        <div className="mt-3">
          <div className="text-text-muted mb-1 text-[11px] font-semibold tracking-[0.06em] uppercase">
            {t('practice.session.markings')}
          </div>
          <ul className="space-y-0.5">
            {labeled.map(({ a, slice: s, n }) => (
              <li key={a.id} className="flex items-baseline gap-2 text-[15px]" style={{ color: readable(colorHex(a.color)) }}>
                {sliceButton(s)}
                <AnnColorDot color={a.color} />
                {typeof n === 'number' && <span className="text-[12px] font-bold tabular-nums">{n}</span>}
                <span>{a.label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {unlabeled.length > 0 && (
        <div className="mt-3">
          <div className="text-text-muted mb-1 text-[11px] font-semibold tracking-[0.06em] uppercase">
            {t('viewer.markingsUnlabeled', { n: unlabeled.length })}
          </div>
          <ul className="flex flex-wrap gap-x-3 gap-y-1">
            {unlabeled.map(({ a, slice: s, n }) => (
              <li key={a.id} className="flex items-center gap-1.5 text-[13px]" style={{ color: readable(colorHex(a.color)) }}>
                {sliceButton(s)}
                <AnnColorDot color={a.color} />
                <AnnShapeIcon type={a.type} />
                {typeof n === 'number' && <span className="text-[12px] font-bold tabular-nums">{n}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
  const answerBlock = revealed && hasAnswerText && (
    <div className={hasQuestionText ? 'border-border/50 mt-3 border-t pt-3' : ''}>{answerContent}</div>
  )

  if (isText) {
    return (
      <div data-scrollable className="flex min-h-0 flex-1 justify-center overflow-y-auto px-6 py-6">
        <div className="my-auto w-full max-w-[720px]">
          {question}
          {answerBlock}
        </div>
      </div>
    )
  }

  // Bild-/Video-Fall: Frage und Lösung im Seitenpanel rechts (#34). Ob es das
  // Panel gibt, hängt nur davon ab, ob der Fall überhaupt Frage- oder
  // Lösungstext hat — nicht vom Aufdecken; so bleibt die Bildgröße stehen.
  const hasPanelText = hasQuestionText || hasAnswerText
  return (
    <div ref={viewRef} className="relative flex min-h-0 flex-1">
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        {c.items.length > 1 && (
          <SeriesBar
            items={c.items}
            active={series}
            onSelect={goSeries}
            className={[
              'absolute top-3 bottom-3 left-3 z-10 w-[5rem] transition-opacity duration-300',
              slideshow?.controlsHidden ? 'pointer-events-none opacity-0' : '',
            ].join(' ')}
          />
        )}
        {(itemIsStack || slideshow?.wheelToggle) && (
          <div
            data-keep-controls
            className={[
              'absolute top-3 right-3 z-10 transition-opacity duration-300',
              slideshow?.controlsHidden ? 'pointer-events-none opacity-0' : '',
            ].join(' ')}
          >
            <StackTools
              tool={itemIsStack ? stackTool : undefined}
              onTool={setStackTool}
              wheel={slideshow?.wheelToggle}
            />
          </div>
        )}
        {itemIsStack ? (
          <StackStage
            ref={stageRef}
            item={item}
            slice={at}
            onSliceChange={setSlice}
            tool={stackTool}
            alt=""
            resetKey={`${stageKey}:${item.id}`}
            annotations={annotations}
            annotationsVisible={revealed}
            indices={indices}
            className={`absolute inset-y-0 ${c.items.length > 1 ? 'left-[6.5rem]' : 'left-6'} right-16`}
            sliderClassName="top-[8%] right-4 bottom-[12%]"
          />
        ) : item?.kind === 'image' ? (
          <MediaStage
            ref={stageRef}
            src={coverUrl}
            alt=""
            resetKey={`${stageKey}:${item.id}`}
            annotations={annotations}
            annotationsVisible={revealed}
            indices={indices}
            className={`absolute inset-y-0 ${c.items.length > 1 ? 'left-[6.5rem]' : 'left-6'} right-6`}
          />
        ) : item?.kind === 'video' ? (
          <div className="absolute inset-0 flex items-center justify-center px-6">
            <video
              ref={videoRef}
              src={videoUrl ?? undefined}
              poster={coverUrl ?? undefined}
              // Diashow: einmal stumm abspielen; die Länge bestimmt die Dauer mit.
              autoPlay={!!slideshow}
              muted={!!slideshow}
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration
                if (Number.isFinite(d)) slideshow?.onVideoMs(Math.round(d * 1000))
              }}
              controls
              controlsList="nodownload"
              className="max-h-full max-w-full bg-black object-contain"
            />
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6">
            {coverUrl && <img src={coverUrl} alt="" className="max-h-[85%] max-w-full object-contain" draggable={false} />}
            <span className="text-text-muted text-xs">
              {t('practice.session.noMedia', { path: videoPathOf(c) ?? '' })}
            </span>
          </div>
        )}
      </div>
      {hasPanelText && panelOpen && (
        <CaseSidePanel label={t('viewer.panelLabel')}>
          {hasQuestionText && (
            <PanelSection heading={t('practice.session.question')}>
              <div className="flex flex-col gap-2">{question}</div>
            </PanelSection>
          )}
          {hasAnswerText && (
            <PanelSection heading={t('practice.session.answer')}>
              {revealed ? (
                answerContent
              ) : (
                <p className="text-text-muted text-[13px] italic">
                  {slideshow ? t('slideshow.panelHidden') : t('practice.session.panelAnswerHidden')}
                </p>
              )}
            </PanelSection>
          )}
        </CaseSidePanel>
      )}
    </div>
  )
}
