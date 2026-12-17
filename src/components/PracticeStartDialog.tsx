import { useMemo, useState } from 'react'
import type { Case, FieldDef, LearningState, PracticeOrder, Settings, TaskKind } from '@/lib/types'
import { useT } from '@/i18n/useT'
import { useCan, useFeatureGate } from '@/store/planContext'
import { LockBadge } from './PlanLock'
import { dueCounts, type PracticeMode, type SessionSize } from '@/lib/practice/queue'
import { boxConfigOf } from '@/lib/practice/leitner'
import { PRACTICE_TASKS, type RevealTiming } from '@/lib/practice/tasks'
import { Modal, ModalButton } from './Modal'

/** Was der Start-Dialog an die Sitzung übergibt. */
export interface PracticeStart {
  cases: Case[]
  mode: PracticeMode
  size: SessionSize
  newPerSession: number
  order: PracticeOrder
  task: TaskKind
  reveal: RevealTiming
}

/**
 * Start-Dialog des Übungsmodus: Quelle (Auswahl oder aktuelle Ansicht), Modus
 * (fällige Fälle mit Plan / alle frei), Mischen, Übungsart, Auflösung.
 * Ungeeignete Fälle (Textfälle ohne Frage) werden genannt und übersprungen.
 */
export function PracticeStartDialog({
  viewCases,
  selectionCases,
  learning,
  fieldDefs,
  settings,
  now,
  onStart,
  onClose,
}: {
  /** Gefiltertes Set der aktuellen Ansicht. */
  viewCases: Case[]
  /** Mehrfachauswahl (> 1) in Anzeige-Reihenfolge, sonst leer. */
  selectionCases: Case[]
  learning: Record<string, LearningState>
  fieldDefs: FieldDef[]
  settings: Settings
  now: number
  onStart: (start: PracticeStart) => void
  onClose: () => void
}) {
  const t = useT()
  const hasSelection = selectionCases.length > 0
  const [source, setSource] = useState<'selection' | 'view'>(hasSelection ? 'selection' : 'view')
  // Üben mit Planung gibt es ab Plus; Gratis übt frei (protokolliert nur).
  const canSchedule = useCan('scheduledPractice')
  const gate = useFeatureGate()
  const [mode, setMode] = useState<PracticeMode>(canSchedule ? 'due' : 'all')
  const [shuffle, setShuffle] = useState(true)
  const [taskKind, setTaskKind] = useState<TaskKind>('selfRating')
  const task = PRACTICE_TASKS[taskKind]!
  const [reveal, setReveal] = useState<RevealTiming>(task.revealTimings[0])

  const sourceCases = source === 'selection' ? selectionCases : viewCases
  const eligible = useMemo(
    () => sourceCases.filter((c) => task.eligible(c, { fieldDefs, settings })),
    [sourceCases, task, fieldDefs, settings],
  )
  const excluded = sourceCases.length - eligible.length
  const counts = useMemo(
    () =>
      dueCounts(
        eligible,
        learning,
        now,
        boxConfigOf(settings),
        settings.practiceSessionSize,
        settings.practiceNewPerSession,
      ),
    [eligible, learning, now, settings],
  )
  const total =
    mode === 'due'
      ? Math.min(counts.due, settings.practiceSessionSize) + counts.newNext
      : Math.min(eligible.length, settings.practiceSessionSize)

  const chooseTask = (k: TaskKind) => {
    setTaskKind(k)
    const next = PRACTICE_TASKS[k]!
    if (!next.revealTimings.includes(reveal)) setReveal(next.revealTimings[0])
  }

  return (
    <Modal
      title={t('practice.start.title')}
      onClose={onClose}
      maxWidth={520}
      footer={
        <>
          <ModalButton onClick={onClose}>{t('common.cancel')}</ModalButton>
          <ModalButton
            variant="primary"
            disabled={total === 0}
            onClick={() =>
              onStart({
                cases: eligible,
                mode,
                size: settings.practiceSessionSize,
                newPerSession: settings.practiceNewPerSession,
                order: mode === 'all' && !shuffle ? 'sorted' : settings.practiceOrder,
                task: taskKind,
                reveal,
              })
            }
          >
            {t('practice.start.go', { n: total })}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-5 p-5 text-[13px]">
        <Group label={t('practice.start.source')}>
          {hasSelection && (
            <Radio checked={source === 'selection'} onChange={() => setSource('selection')}>
              {t('practice.start.sourceSelection', { n: selectionCases.length })}
            </Radio>
          )}
          <Radio checked={source === 'view'} onChange={() => setSource('view')}>
            {t('practice.start.sourceFilter', { n: viewCases.length })}
          </Radio>
        </Group>

        <Group label={t('practice.start.mode')}>
          <Radio
            checked={mode === 'due'}
            onChange={() => {
              if (gate('scheduledPractice')) setMode('due')
            }}
            hint={t('practice.start.modeDueHint', {
              due: counts.due,
              fresh: counts.newNext,
              freshTotal: counts.newTotal,
              perDay: settings.practiceNewPerSession,
            })}
          >
            {t('practice.start.modeDue')}
            {!canSchedule && <LockBadge feature="scheduledPractice" />}
          </Radio>
          <Radio
            checked={mode === 'all'}
            onChange={() => setMode('all')}
            hint={t('practice.start.modeAllHint', { n: eligible.length })}
          >
            {t('practice.start.modeAll')}
          </Radio>
          {mode === 'all' && (
            <label className="text-text ml-6 flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} />
              {t('practice.start.shuffle')}
            </label>
          )}
        </Group>

        <Group label={t('practice.start.task')}>
          <select
            value={taskKind}
            onChange={(e) => chooseTask(e.target.value as TaskKind)}
            className="bg-bg border-border text-text focus:border-accent w-fit rounded-[3px] border px-2 py-1 outline-none"
          >
            {Object.keys(PRACTICE_TASKS).map((k) => (
              <option key={k} value={k}>
                {t(`practice.task.${k as TaskKind}`)}
              </option>
            ))}
          </select>
        </Group>

        <Group label={t('practice.start.reveal')}>
          {(['immediate', 'end'] as const).map((r) => (
            <Radio
              key={r}
              checked={reveal === r}
              disabled={!task.revealTimings.includes(r)}
              onChange={() => setReveal(r)}
            >
              {t(r === 'immediate' ? 'practice.start.revealImmediate' : 'practice.start.revealEnd')}
            </Radio>
          ))}
          {task.revealTimings.length === 1 && (
            <p className="text-text-muted text-xs">{t('practice.start.revealFixed')}</p>
          )}
        </Group>

        {excluded > 0 && (
          <p className="text-text-muted text-xs">{t('practice.start.excluded', { n: excluded })}</p>
        )}
        {total === 0 && <p className="text-text text-[13px]">{t('practice.start.nothing')}</p>}
      </div>
    </Modal>
  )
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="text-text mb-1.5 text-xs font-semibold tracking-[0.08em] uppercase">{label}</legend>
      {children}
    </fieldset>
  )
}

function Radio({
  checked,
  onChange,
  disabled = false,
  hint,
  children,
}: {
  checked: boolean
  onChange: () => void
  disabled?: boolean
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label
      className={[
        'flex items-start gap-2',
        disabled ? 'cursor-default opacity-40' : 'cursor-pointer',
      ].join(' ')}
    >
      <input type="radio" className="mt-0.5" checked={checked} disabled={disabled} onChange={onChange} />
      <span className="flex flex-col">
        <span className="text-text">{children}</span>
        {hint && checked && <span className="text-text-muted text-xs leading-relaxed">{hint}</span>}
      </span>
    </label>
  )
}
