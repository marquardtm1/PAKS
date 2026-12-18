import { useEffect, useMemo, useRef, useState } from 'react'
import type { Case, FieldDef, LearningState, Settings } from '@/lib/types'
import { useT } from '@/i18n/useT'
import {
  caseKind,
  coverSliceIndex,
  frameAnnotations,
  isStack,
  sliceCount,
  videoPathOf,
} from '@/lib/caseMedia'
import { WheelStepper, applySliceNav, stackKey } from '@/lib/stack/navigation'
import { StackStage, type StackTool } from './StackStage'
import { StackTools } from './StackTools'
import { SeriesBar } from './SeriesBar'
import { colorHex, computeAnnotationIndices, hasLabel } from '@/lib/annotations'
import { AnnShapeIcon } from './Lightbox'
import { useMediaUrl } from '@/hooks/useMediaUrl'
import { dayStart, practiceNow } from '@/lib/practice/clock'
import { applyAnswer, boxOf, dueAt } from '@/lib/practice/leitner'
import { fieldsWithRole, titleRoleOf } from '@/lib/practice/roles'
import { withPersonalNote } from '@/lib/fields'
import type { PersonalNotes } from '@/lib/filter'
import {
  answer,
  currentCaseId,
  finish,
  reveal,
  startSession,
  summarize,
  undo,
  canUndo,
  willRequeue,
  type LearningChange,
  type SessionConfig,
  type SessionState,
} from '@/lib/practice/session'
import { PRACTICE_TASKS, type SelfRatingAnswer } from '@/lib/practice/tasks'
import { FieldTextList } from './FieldTexts'
import { CaseSidePanel, PanelIcon, PanelSection } from './CaseSidePanel'
import { MediaStage, type MediaStageHandle } from './MediaStage'
import { PracticeSummary } from './PracticeSummary'
import { OUTCOME_COLORS } from '@/lib/practice/outcomeColors'
import { SurfaceThemeContext, useReadableText } from '@/hooks/useReadableText'

const DAY_MS = 86_400_000

/**
 * Vollbild-Übungssitzung. Ablauf und Rückgängig liegen im reinen Reducer
 * (lib/practice/session.ts); diese Ansicht zeigt den aktuellen Fall, nimmt
 * Tasten entgegen (Leertaste aufdecken, 1–4 bewerten, Strg+Z zurück, Esc
 * beenden) und meldet jede Lernstand-Änderung an den Aufrufer, der sie
 * speichert (ohne globalen Rückgängig-Verlauf).
 */
/**
 * Vollbild-Ansicht: immer dunkel (CSS-Klasse theme-dark am Wurzelelement), auch
 * im hellen Design; Kinder rechnen lesbare Schriftfarben deshalb für Dunkel.
 */
export function PracticeSession(props: React.ComponentProps<typeof PracticeSessionView>) {
  return (
    <SurfaceThemeContext value="dark">
      <PracticeSessionView {...props} />
    </SurfaceThemeContext>
  )
}

function PracticeSessionView({
  queue,
  config,
  cases,
  learning,
  fieldDefs,
  settings,
  personalNotes,
  suspended,
  onLearningChange,
  onOpenCases,
  onRepeat,
  onClose,
}: {
  queue: string[]
  config: SessionConfig
  cases: Case[]
  learning: Record<string, LearningState>
  fieldDefs: FieldDef[]
  settings: Settings
  /** Eigene Notizen — erscheinen in der Auflösung. */
  personalNotes: PersonalNotes
  /** Eine Ansicht liegt darüber (Vollbild aus der Übersicht) → keine Tasten. */
  suspended: boolean
  onLearningChange: (change: LearningChange) => void
  onOpenCases: (ids: string[], index: number) => void
  onRepeat: (ids: string[]) => void
  onClose: () => void
}) {
  const t = useT()
  const task = PRACTICE_TASKS[config.task]!
  // Seitenpanel (Frage/Lösung): Anfangszustand aus den Einstellungen, gilt für die ganze Sitzung.
  const [panelOpen, setPanelOpen] = useState(settings.notesExpandedByDefault)
  const [session, setSession] = useState<SessionState>(() =>
    startSession(queue, config, task, practiceNow()),
  )
  const caseById = useMemo(() => new Map(cases.map((c) => [c.id, c])), [cases])
  const caseId = currentCaseId(session)
  const c = caseId ? caseById.get(caseId) : undefined
  const scheduled = config.mode === 'due' && task.schedules
  const rootRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<MediaStageHandle>(null)
  const isDone = session.phase === 'done'

  const doReveal = () => setSession((s) => reveal(s))
  const doRate = (passed: boolean) => {
    const answerInput: SelfRatingAnswer = { passed }
    const step = answer(
      session,
      task,
      answerInput,
      learning,
      (id) => caseById.get(id),
      practiceNow(),
    )
    setSession(step.state)
    if (step.change) onLearningChange(step.change)
  }
  const doUndo = () => {
    const step = undo(session)
    setSession(step.state)
    if (step.change) onLearningChange(step.change)
  }
  const doFinish = () => setSession((s) => finish(s, practiceNow()))

  // Tastatur. Leertaste nicht an fokussierte Knöpfe weitergeben (sonst löst sie
  // den zuletzt geklickten Knopf erneut aus).
  useEffect(() => {
    if (suspended) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (canUndo(session)) doUndo()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') {
        e.preventDefault()
        if (session.phase === 'done') onClose()
        else doFinish()
        return
      }
      if (session.phase === 'done') return
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault()
        ;(document.activeElement as HTMLElement | null)?.blur?.()
        doReveal()
        return
      }
      // 1 = nicht gewusst, 2 = gewusst. Pfeiltasten bleiben frei (Blättern in Stapeln, #41).
      if ((e.key === '1' || e.key === '2') && config.task === 'selfRating') {
        e.preventDefault()
        doRate(e.key === '2')
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  // Strg/Cmd+Rad zoomt ins Bild (wie in der Lightbox).
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) stageRef.current?.zoomWheel(e)
    }
    root.addEventListener('wheel', onWheel, { passive: false })
    return () => root.removeEventListener('wheel', onWheel)
  }, [isDone])

  if (session.phase === 'done') {
    const summary = summarize(session, task, practiceNow())
    return (
      <div ref={rootRef} className="theme-dark fixed inset-0 z-50 overflow-y-auto bg-black/95">
        <PracticeSummary
          summary={summary}
          task={task}
          caseById={caseById}
          sessionCaseIds={session.queue}
          learning={learning}
          boxes={config.boxes}
          scheduled={scheduled}
          onOpenCase={onOpenCases}
          onRepeatFailed={() => onRepeat(summary.failedCaseIds.filter((id) => caseById.has(id)))}
          canUndo={session.answers.length > 0}
          onUndo={doUndo}
          onClose={onClose}
        />
      </div>
    )
  }

  const revealed = session.phase === 'answer'
  const hasPanel = !!c && caseKind(c) !== 'text'
  const repeat = !!caseId && session.answers.some((a) => a.caseId === caseId)
  const total = session.queue.length
  // Nur der erste Versuch bestimmt das Fach; Wiederholungen werden nur protokolliert.
  const setsBox = scheduled && !repeat
  const currentBox = caseId ? boxOf(learning[caseId], config.boxes) : null

  return (
    <div ref={rootRef} className="theme-dark fixed inset-0 z-50 flex flex-col bg-black/95">
      {/* Kopfzeile */}
      <div className="relative flex shrink-0 items-center gap-3 px-5 py-3.5">
        <span className="text-text-muted text-xs tabular-nums">
          {t('practice.session.progress', { pos: session.pos + 1, total })}
        </span>
        {repeat && (
          <span className="border-danger/60 text-danger rounded-full border px-2 py-0.5 text-[11px]">
            {t('practice.session.again')}
          </span>
        )}
        {scheduled && caseId && !isDone && (
          <span className="border-border text-text-muted rounded-full border px-2 py-0.5 text-[11px]">
            {currentBox === null ? t('practice.boxNew') : t('practice.box', { n: currentBox })}
          </span>
        )}
        {!scheduled && (
          <span className="text-text-muted hidden text-[11px] italic md:inline">{t('practice.session.free')}</span>
        )}
        <div className="ml-auto flex items-center gap-2">
          {hasPanel && (
            <HeaderButton
              onClick={() => setPanelOpen((v) => !v)}
              title={panelOpen ? t('viewer.panelHide') : t('viewer.panelShow')}
              pressed={panelOpen}
            >
              <span className="inline-flex items-center gap-1.5">
                <PanelIcon />
                {t('viewer.panel')}
              </span>
            </HeaderButton>
          )}
          <HeaderButton
            onClick={doUndo}
            disabled={!canUndo(session)}
            title={t('practice.session.undoTitle')}
          >
            ↶ {t('practice.session.undo')}
          </HeaderButton>
          <HeaderButton onClick={doFinish} title={t('practice.session.finishTitle')}>
            {t('practice.session.finish')}
          </HeaderButton>
        </div>
        {/* Fortschrittsbalken */}
        <div className="bg-border/40 absolute inset-x-0 bottom-0 h-0.5">
          <div className="bg-accent h-full transition-[width]" style={{ width: `${(session.pos / total) * 100}%` }} />
        </div>
      </div>

      {c ? (
        <CaseView
          key={session.pos}
          c={c}
          revealed={revealed}
          fieldDefs={fieldDefs}
          settings={settings}
          personalNote={personalNotes[c.id]?.text}
          stageRef={stageRef}
          stageKey={String(session.pos)}
          panelOpen={panelOpen}
        />
      ) : (
        <div className="flex-1" />
      )}

      {/* Fußleiste: aufdecken bzw. bewerten. Feste Höhe, damit das Bild beim
          Aufdecken nicht springt (#34). */}
      <div className="flex h-[88px] shrink-0 items-start justify-center gap-3 px-5 pt-2 pb-5">
        {!revealed && config.reveal === 'immediate' ? (
          <button
            type="button"
            onClick={doReveal}
            className="bg-accent hover:bg-accent-hover flex h-[60px] min-w-[220px] flex-col items-center justify-center rounded-[var(--radius-card)] px-6 text-white transition"
          >
            <span className="text-[15px] font-medium">{t('practice.session.reveal')}</span>
            <span className="text-[11px]">{t('practice.session.revealKey')}</span>
          </button>
        ) : config.task === 'selfRating' && caseId ? (
          task.outcomes.map((o) => {
            const passed = o.key === 'passed'
            const key = passed ? 2 : 1
            // Ziel (Fach nach der Antwort, wann die Karte wiederkommt) nur im Tooltip;
            // das aktuelle Fach steht in der Kopfzeile.
            const requeue = o.repeat && willRequeue(session, caseId)
            const tips: string[] = []
            if (setsBox) {
              const next = applyAnswer(learning[caseId], passed, practiceNow(), config.boxes)
              tips.push(
                t('practice.session.target', {
                  box: boxOf(next, config.boxes) ?? 1,
                  when: whenLabel(dueAt(next, config.boxes) ?? undefined) ?? '',
                }),
              )
            }
            if (requeue) tips.push(t('practice.session.again'))
            return (
              <button
                key={o.key}
                type="button"
                onClick={() => doRate(passed)}
                title={tips.length > 0 ? tips.join(' · ') : undefined}
                className="bg-surface-2 hover:bg-surface-2/70 flex h-[60px] min-w-[170px] flex-col items-center justify-center rounded-[var(--radius-card)] border-2 px-5 transition-colors"
                style={{ borderColor: OUTCOME_COLORS[o.key] }}
              >
                <span className="text-[15px] font-medium" style={{ color: OUTCOME_COLORS[o.key] }}>
                  <span className="text-text-muted mr-1.5 text-[11px]">{key}</span>
                  {t(o.labelKey)}
                </span>
              </button>
            )
          })
        ) : null}
      </div>
    </div>
  )

  function whenLabel(due: number | undefined): string | null {
    if (due === undefined) return null
    const days = Math.round((due - dayStart(practiceNow())) / DAY_MS)
    if (days <= 0) return t('practice.when.today')
    if (days === 1) return t('practice.when.tomorrow')
    return t('practice.when.days', { n: days })
  }
}

/**
 * Ein Fall: Bild/Video/Text als Frage, nach dem Aufdecken die Auflösung.
 * Stapel (#41): Mausrad und ↑/↓ (Pos1/Ende) blättern die Schichten direkt —
 * in der Übung wechselt das Rad nie den Fall; Bild↑/Bild↓ wechselt die Serie.
 * Markierungen (je Schicht) erst nach dem Aufdecken.
 */
function CaseView({
  c,
  revealed,
  fieldDefs,
  settings,
  personalNote,
  stageRef,
  stageKey,
  panelOpen,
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
}) {
  const t = useT()
  const readable = useReadableText('dark')
  const kind = caseKind(c)
  // Serie und Schicht (CaseView ist je Karte neu, kein Zurücksetzen nötig).
  const [series, setSeries] = useState(0)
  const item = c.items[Math.min(series, Math.max(0, c.items.length - 1))]
  const itemIsStack = isStack(item)
  const [slice, setSlice] = useState(() => coverSliceIndex(c.items[0]))
  const count = sliceCount(item)
  const at = Math.min(slice, Math.max(0, count - 1))
  const [stackTool, setStackTool] = useState<StackTool>('scroll')
  const viewRef = useRef<HTMLDivElement>(null)
  const stepper = useRef(new WheelStepper())
  const nav = useRef({ itemIsStack, count, series, items: c.items.length })
  nav.current = { itemIsStack, count, series, items: c.items.length }
  const goSeries = (next: number) => {
    if (next < 0 || next >= c.items.length) return
    setSeries(next)
    setSlice(coverSliceIndex(c.items[next]))
  }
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
          goSeriesRef.current(n.series + k.delta)
        }
        return
      }
      if (k && n.itemIsStack) {
        e.preventDefault()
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
      if (e.ctrlKey || e.metaKey || !nav.current.itemIsStack) return
      if ((e.target as HTMLElement).closest('[data-scrollable]')) return
      e.preventDefault()
      const steps = stepper.current.push(e.deltaY, e.deltaMode)
      const total = nav.current.count
      if (steps) setSlice((s) => Math.min(total - 1, Math.max(0, Math.min(s, total - 1) + steps)))
    }
    root?.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      document.removeEventListener('keydown', onKey)
      root?.removeEventListener('wheel', onWheel)
    }
  }, [])

  const stageHash =
    item?.kind === 'image' ? item.media : item?.kind === 'video' || item?.kind === 'video-ref' ? item.poster : undefined
  const coverUrl = useMediaUrl(stageHash)
  const videoUrl = useMediaUrl(item?.kind === 'video' ? item.media : undefined)
  const titleRole = titleRoleOf(c, settings)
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
    (titleRole === 'answer' && !!title) || answerFields.length > 0 || labeled.length > 0 || unlabeled.length > 0
  // Lösung: Titel (Rolle „Lösung“), Antwortfelder samt eigener Notiz und die
  // beschrifteten Markierungen — alles erst nach dem Aufdecken (die
  // Markierungen im Bild ebenso, annotationsVisible={revealed}).
  const answerContent = (
    <>
      {titleRole === 'answer' && title && (
        <h2 className={`mb-2 font-semibold text-white ${isText ? 'text-2xl' : 'text-lg'}`}>{title}</h2>
      )}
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
                <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorHex(a.color) }} />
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
            className="absolute top-3 bottom-3 left-3 z-10 w-[5rem]"
          />
        )}
        {itemIsStack && (
          <div className="absolute top-3 right-3 z-10">
            <StackTools tool={stackTool} onTool={setStackTool} />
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
              src={videoUrl ?? undefined}
              poster={coverUrl ?? undefined}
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
                <p className="text-text-muted text-[13px] italic">{t('practice.session.panelAnswerHidden')}</p>
              )}
            </PanelSection>
          )}
        </CaseSidePanel>
      )}
    </div>
  )
}

function HeaderButton({
  onClick,
  disabled = false,
  title,
  pressed,
  children,
}: {
  onClick: () => void
  disabled?: boolean
  title?: string
  /** Umschalter: gedrückt? (undefined = gewöhnlicher Knopf) */
  pressed?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={pressed}
      className="bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-3.5 py-1.5 text-[13px] transition-colors disabled:opacity-40 disabled:hover:border-border"
    >
      {children}
    </button>
  )
}
