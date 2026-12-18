import { useEffect, useMemo, useRef, useState } from 'react'
import type { Case, FieldDef, LearningState, Settings } from '@/lib/types'
import { useT } from '@/i18n/useT'
import { caseKind } from '@/lib/caseMedia'
import { dayStart, practiceNow } from '@/lib/practice/clock'
import { applyAnswer, boxOf, dueAt } from '@/lib/practice/leitner'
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
import { PanelIcon } from './CaseSidePanel'
import { type MediaStageHandle } from './MediaStage'
import { PracticeSummary } from './PracticeSummary'
import { CaseViewer } from './CaseViewer'
import { OUTCOME_COLORS } from '@/lib/practice/outcomeColors'
import { SurfaceThemeContext } from '@/hooks/useReadableText'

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
      // Leertaste oder Enter deckt auf (Enter wie in der Diashow, #36).
      if (e.key === ' ' || e.code === 'Space' || e.key === 'Enter') {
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
      <div ref={rootRef} className="theme-dark fixed inset-0 z-50 overflow-y-auto bg-black">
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
    <div ref={rootRef} className="theme-dark fixed inset-0 z-50 flex flex-col bg-black">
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
        <CaseViewer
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
