import { useMemo, useState } from 'react'
import type { Case, FieldDef, LearningState, PracticeOrder, PracticeRepeat, Settings, TaskKind } from '@/lib/types'
import { useT } from '@/i18n/useT'
import { useCan, useFeatureGate } from '@/store/planContext'
import { LockBadge } from './PlanLock'
import { boxStats, dueCounts, type PracticeMode, type SessionSize } from '@/lib/practice/queue'
import { boxConfigOf } from '@/lib/practice/leitner'
import { PRACTICE_TASKS, type RevealTiming } from '@/lib/practice/tasks'
import { Modal, ModalButton } from './Modal'
import { PracticeRepeatSelect } from './PracticeRepeatSelect'
import { GearIcon } from './toolbar/icons'
import type { RepeatPolicy } from '@/lib/practice/session'

/** Was der Start-Dialog an die Sitzung übergibt. */
export interface PracticeStart {
  cases: Case[]
  mode: PracticeMode
  size: SessionSize
  newPerSession: number
  order: PracticeOrder
  /** Wiederholung nicht gewusster Karten (nur diese Sitzung). */
  repeat: RepeatPolicy
  task: TaskKind
  reveal: RevealTiming
}

type Scope = 'selection' | 'view' | 'all'

/** Ganze Zahl 0–999 aus einem Eingabefeld (leer/ungültig → null). */
function parseCount(raw: string, min: number): number | null {
  if (!/^\d+$/.test(raw)) return null
  const n = Number(raw)
  return n >= min && n <= 999 ? n : null
}

/**
 * Start-Dialog des Übungsmodus (Karteikasten): Umfang (Auswahl, aktuelle
 * Ansicht, alle Fälle), Verteilung auf die Fächer, fällige Karten oder frei
 * üben, Anzahl (oder alle fälligen), neue Karten höchstens, Reihenfolge,
 * Übungsart, Auflösung. Ungeeignete Fälle (Textfälle ohne Frage) werden
 * genannt und übersprungen. Anzahl und Reihenfolge gelten nur für diese
 * Sitzung; die Vorgaben stehen in den Einstellungen (Tab Üben).
 */
export function PracticeStartDialog({
  viewCases,
  selectionCases,
  allCases,
  learning,
  fieldDefs,
  settings,
  now,
  onStart,
  onOpenSettings,
  onClose,
}: {
  /** Gefiltertes Set der aktuellen Ansicht. */
  viewCases: Case[]
  /** Mehrfachauswahl (> 1) in Anzeige-Reihenfolge, sonst leer. */
  selectionCases: Case[]
  /** Alle Fälle in Anzeige-Sortierung. */
  allCases: Case[]
  learning: Record<string, LearningState>
  fieldDefs: FieldDef[]
  settings: Settings
  now: number
  onStart: (start: PracticeStart) => void
  /** Einstellungen im Tab Üben öffnen (über dem Dialog). */
  onOpenSettings: () => void
  onClose: () => void
}) {
  const t = useT()
  const hasSelection = selectionCases.length > 0
  const [scope, setScope] = useState<Scope>(hasSelection ? 'selection' : 'view')
  // Üben mit Karteikasten gibt es ab Plus; Gratis übt frei (protokolliert nur).
  const canSchedule = useCan('scheduledPractice')
  const gate = useFeatureGate()
  const [mode, setMode] = useState<PracticeMode>(canSchedule ? 'due' : 'all')
  const [sizeText, setSizeText] = useState(String(settings.practiceSessionSize))
  const [allOfThem, setAllOfThem] = useState(false)
  const [newText, setNewText] = useState(String(settings.practiceNewPerSession))
  const [order, setOrder] = useState<PracticeOrder>(settings.practiceOrder)
  const [repeatMode, setRepeatMode] = useState<PracticeRepeat>(settings.practiceRepeat)
  const [repeatTimes, setRepeatTimes] = useState(settings.practiceRepeatTimes)
  const [taskKind, setTaskKind] = useState<TaskKind>('selfRating')
  const task = PRACTICE_TASKS[taskKind]!
  const [reveal, setReveal] = useState<RevealTiming>(task.revealTimings[0])

  const cfg = useMemo(() => boxConfigOf(settings), [settings])
  const scopeCases = scope === 'selection' ? selectionCases : scope === 'all' ? allCases : viewCases
  const eligible = useMemo(
    () => scopeCases.filter((c) => task.eligible(c, { fieldDefs, settings })),
    [scopeCases, task, fieldDefs, settings],
  )
  const excluded = scopeCases.length - eligible.length
  const stats = useMemo(() => boxStats(eligible, learning, now, cfg), [eligible, learning, now, cfg])

  const sizeNum = parseCount(sizeText, 1)
  const newNum = parseCount(newText, 0)
  const size: SessionSize = allOfThem ? 'allDue' : (sizeNum ?? settings.practiceSessionSize)
  const newPerSession = newNum ?? settings.practiceNewPerSession
  const counts = useMemo(
    () => dueCounts(eligible, learning, now, cfg, size, newPerSession),
    [eligible, learning, now, cfg, size, newPerSession],
  )
  const dueTaken = size === 'allDue' ? counts.due : Math.min(counts.due, size)
  const total =
    mode === 'due'
      ? dueTaken + counts.newNext
      : size === 'allDue'
        ? eligible.length
        : Math.min(eligible.length, size)
  const inputsValid = (allOfThem || sizeNum !== null) && (mode === 'all' || newNum !== null)

  const chooseTask = (k: TaskKind) => {
    setTaskKind(k)
    const next = PRACTICE_TASKS[k]!
    if (!next.revealTimings.includes(reveal)) setReveal(next.revealTimings[0])
  }

  const inputClass =
    'bg-bg border-border text-text focus:border-accent w-16 rounded-[3px] border px-1.5 py-0.5 text-[13px] outline-none disabled:opacity-40'
  const selectClass =
    'bg-bg border-border text-text focus:border-accent w-fit rounded-[3px] border px-2 py-1 outline-none'

  return (
    <Modal
      title={t('practice.start.title')}
      onClose={onClose}
      maxWidth={560}
      footer={
        <>
          <ModalButton onClick={onClose}>{t('common.cancel')}</ModalButton>
          <ModalButton
            variant="primary"
            disabled={total === 0 || !inputsValid}
            onClick={() =>
              onStart({
                cases: eligible,
                mode,
                size,
                newPerSession,
                order,
                repeat: { mode: repeatMode, times: repeatTimes },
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
        </Group>

        <BoxTable
          stats={stats}
          action={
            <button
              type="button"
              onClick={onOpenSettings}
              title={t('practice.start.boxSettingsTitle')}
              aria-label={t('practice.start.boxSettingsTitle')}
              className="text-text-muted hover:text-text hover:bg-surface-2 -my-1 inline-flex size-6 items-center justify-center rounded-[var(--radius-card)] transition-colors"
            >
              <GearIcon size={16} />
            </button>
          }
        />

        <Group label={t('practice.start.mode')}>
          <Radio
            checked={mode === 'due'}
            onChange={() => {
              if (gate('scheduledPractice')) setMode('due')
            }}
            hint={t('practice.start.modeDueHint')}
          >
            {t('practice.start.modeDue')}
            {!canSchedule && <LockBadge feature="scheduledPractice" />}
          </Radio>
          <Radio checked={mode === 'all'} onChange={() => setMode('all')} hint={t('practice.start.modeAllHint')}>
            {t('practice.start.modeAll')}
          </Radio>
        </Group>

        <Group label={t('practice.start.amount')}>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <label className="text-text flex items-center gap-2">
              {t('practice.start.size')}
              <input
                type="text"
                inputMode="numeric"
                value={sizeText}
                disabled={allOfThem}
                onChange={(e) => setSizeText(e.target.value.trim())}
                aria-invalid={!allOfThem && sizeNum === null}
                className={inputClass}
              />
            </label>
            <label className="text-text flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={allOfThem} onChange={(e) => setAllOfThem(e.target.checked)} />
              {mode === 'due' ? t('practice.start.allDue') : t('practice.start.allCards')}
            </label>
          </div>
          {mode === 'due' && (
            <label className="text-text flex items-center gap-2">
              {t('practice.start.newMax')}
              <input
                type="text"
                inputMode="numeric"
                value={newText}
                onChange={(e) => setNewText(e.target.value.trim())}
                aria-invalid={newNum === null}
                className={inputClass}
              />
            </label>
          )}
          <p className="text-text-muted text-xs leading-relaxed">
            {mode === 'due'
              ? t('practice.start.dueSummary', { due: dueTaken, fresh: counts.newNext, total })
              : t('practice.start.freeSummary', { total })}
          </p>
        </Group>

        <Group label={t('practice.start.order')}>
          <select value={order} onChange={(e) => setOrder(e.target.value as PracticeOrder)} className={selectClass}>
            <option value="mixed">{t('practice.order.mixed')}</option>
            <option value="sorted">{t('practice.order.sorted')}</option>
            <option value="box">{t('practice.order.box')}</option>
          </select>
        </Group>

        <Group label={t('practice.start.repeat')}>
          <label className="text-text flex flex-wrap items-center gap-2">
            {t('practice.repeat.label')}
            <PracticeRepeatSelect
              mode={repeatMode}
              times={repeatTimes}
              onChange={(m, n) => {
                setRepeatMode(m)
                setRepeatTimes(n)
              }}
              selectClass={selectClass}
            />
          </label>
          <p className="text-text-muted text-xs leading-relaxed">{t('practice.start.repeatHint')}</p>
        </Group>

        <Group label={t('practice.start.task')}>
          <select
            value={taskKind}
            onChange={(e) => chooseTask(e.target.value as TaskKind)}
            className={selectClass}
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

/** Verteilung der Karten des Umfangs: neu und je Fach (davon fällig). */
export function BoxTable({
  stats,
  delta,
  hideDue = false,
  action,
}: {
  stats: ReturnType<typeof boxStats>
  /** Optional: Veränderung je Spalte (Abschlussübersicht); Schlüssel 0 = neu. */
  delta?: Record<number, number>
  /** Fällige nicht zeigen (Abschlussübersicht). */
  hideDue?: boolean
  /** Knopf rechts neben der Überschrift (z. B. Einstellungen). */
  action?: React.ReactNode
}) {
  const t = useT()
  const cols = [
    { key: 0, label: t('practice.boxNew'), total: stats.fresh, due: null as number | null },
    ...stats.boxes.map((b) => ({ key: b.box, label: String(b.box), total: b.total, due: hideDue ? null : b.due })),
  ]
  const max = Math.max(1, ...cols.map((c) => c.total))
  return (
    <div className="flex flex-col gap-1.5">
      <div className="mb-0.5 flex items-center gap-2">
        <span className="text-text text-xs font-semibold tracking-[0.08em] uppercase">
          {t('practice.start.boxes')}
        </span>
        {action}
      </div>
      <div className="flex items-end gap-1.5">
        {cols.map((c) => {
          const d = delta?.[c.key] ?? 0
          return (
            <div key={c.key} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <span className="text-text text-[13px] tabular-nums">
                {c.total}
                {d !== 0 && (
                  <span className={['ml-1 text-[11px]', d > 0 ? 'text-[#2ea043]' : 'text-[#e5534b]'].join(' ')}>
                    {d > 0 ? `+${d}` : d}
                  </span>
                )}
              </span>
              <div className="bg-border/40 relative h-10 w-full overflow-hidden rounded-[3px]">
                <div
                  className={['absolute inset-x-0 bottom-0', c.key === 0 ? 'bg-text-muted/50' : 'bg-accent/70'].join(' ')}
                  style={{ height: `${(c.total / max) * 100}%` }}
                />
                {c.due !== null && c.due > 0 && (
                  <div
                    className="absolute inset-x-0 bottom-0 bg-[#d18616]"
                    style={{ height: `${(c.due / max) * 100}%` }}
                  />
                )}
              </div>
              <span className="text-text-muted text-[11px]">
                {c.key === 0 ? c.label : t('practice.box', { n: c.key })}
              </span>
              {c.due !== null && (
                <span className="text-[11px] text-[#d18616] tabular-nums">
                  {c.due > 0 ? t('practice.start.dueIn', { n: c.due }) : '\u00a0'}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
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
