import type { Case, LearningState } from '@/lib/types'
import { useT } from '@/i18n/useT'
import { coverHash, isTextCase, stackBadge } from '@/lib/caseMedia'
import { StackBadge } from './StackTools'
import { useMediaUrl } from '@/hooks/useMediaUrl'
import type { BoxMove, SessionSummary } from '@/lib/practice/session'
import { boxStats } from '@/lib/practice/queue'
import type { BoxConfig } from '@/lib/practice/leitner'
import { BoxTable } from './PracticeStartDialog'
import type { PracticeTask } from '@/lib/practice/tasks'
import { OUTCOME_COLORS } from '@/lib/practice/outcomeColors'

/**
 * Abschlussübersicht einer Übungssitzung — aufgabenneutral: zählt je
 * Ergebnis-Kategorie des Aufgabentyps und listet die nicht gewussten Fälle als
 * Kacheln (Klick öffnet die Vollbild-Ansicht). Immer die Verteilung der
 * Karten der Sitzung auf die Fächer; im Karteikasten mit Veränderung und den
 * Karten, die auf- bzw. abgestiegen sind, nach freiem Üben ohne Veränderung. Wiederverwendbar für spätere
 * Übungsarten (z. B. Befund finden mit Treffer/Übersehen/Fehlalarm).
 */
export function PracticeSummary({
  summary,
  task,
  caseById,
  sessionCaseIds,
  learning,
  boxes,
  scheduled,
  onOpenCase,
  onRepeatFailed,
  canUndo,
  onUndo,
  onClose,
}: {
  summary: SessionSummary
  task: PracticeTask
  caseById: Map<string, Case>
  /** Alle Fälle der Sitzung (für die Fächer-Verteilung). */
  sessionCaseIds: string[]
  /** Lernstand nach der Sitzung. */
  learning: Record<string, LearningState>
  boxes: BoxConfig
  /** Geplantes Üben (Karteikasten)? Sonst frei: Fächer unverändert. */
  scheduled: boolean
  /** Fall aus der Liste „nicht gewusst" öffnen (Liste + Position). */
  onOpenCase: (ids: string[], index: number) => void
  onRepeatFailed: () => void
  canUndo: boolean
  onUndo: () => void
  onClose: () => void
}) {
  const t = useT()
  const failed = summary.failedCaseIds.filter((id) => caseById.has(id))
  const minutes = Math.floor(summary.totalDurationMs / 60000)
  const seconds = Math.round((summary.totalDurationMs % 60000) / 1000)
  const time = `${minutes}:${String(seconds).padStart(2, '0')}`

  // Fachwechsel: nur, wenn Antworten Fächer bestimmt haben (geplantes Üben).
  const moves = summary.moves.filter((m) => caseById.has(m.caseId))
  const up = moves.filter((m) => m.to > (m.from ?? 1))
  const down = moves.filter((m) => m.to < (m.from ?? 1))
  const sessionCases = [...new Set(sessionCaseIds)].map((id) => caseById.get(id)).filter((c): c is Case => !!c)
  const stats = boxStats(sessionCases, learning, 0, boxes)
  const delta: Record<number, number> = {}
  for (const m of moves) {
    delta[m.to] = (delta[m.to] ?? 0) + 1
    delta[m.from ?? 0] = (delta[m.from ?? 0] ?? 0) - 1
  }
  // Stand des Karteikastens: immer, nach freiem Üben ohne Veränderung.
  const boxBlock = sessionCases.length > 0 && (
    <div className="bg-surface-2/40 border-border flex flex-col gap-2 rounded-[var(--radius-card)] border p-4">
      <BoxTable stats={stats} delta={moves.length > 0 ? delta : undefined} hideDue />
      {!scheduled && (
        <p className="text-text-muted text-center text-[11px]">{t('practice.summary.boxesFree')}</p>
      )}
    </div>
  )
  const moveLabel = (m: BoxMove) =>
    `${m.from === null ? t('practice.boxNew') : m.from} → ${m.to}`

  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-col gap-6 px-6 py-8">
      <h2 className="text-center text-xl font-semibold text-white">{t('practice.summary.title')}</h2>

      {summary.answers === 0 ? (
        <>
          <p className="text-text-muted text-center">{t('practice.summary.empty')}</p>
          {boxBlock}
        </>
      ) : (
        <>
          <div className="text-text-muted flex flex-wrap justify-center gap-x-5 gap-y-1 text-[13px]">
            <span className="text-text">{t('practice.summary.cases', { n: summary.casesAnswered })}</span>
            {summary.answers !== summary.casesAnswered && (
              <span>{t('practice.summary.answers', { n: summary.answers })}</span>
            )}
            {summary.casesSkipped > 0 && (
              <span>{t('practice.summary.skipped', { n: summary.casesSkipped })}</span>
            )}
            <span>{t('practice.summary.duration', { time })}</span>
          </div>

          <div className="flex flex-wrap justify-center gap-3">
            {task.outcomes.map((o) => (
              <div
                key={o.key}
                className="bg-surface-2 border-border flex min-w-[96px] flex-col items-center rounded-[var(--radius-card)] border px-4 py-2.5"
              >
                <span className="text-2xl font-semibold tabular-nums" style={{ color: OUTCOME_COLORS[o.key] }}>
                  {summary.byOutcome[o.key] ?? 0}
                </span>
                <span className="text-text-muted text-xs">{t(o.labelKey)}</span>
              </div>
            ))}
          </div>
          <p className="text-text-muted -mt-3 text-center text-[11px]">
            {t('practice.summary.firstTry')}
          </p>

          {boxBlock}

          {up.length > 0 && (
            <TileList
              heading={t('practice.summary.up', { n: up.length })}
              ids={up.map((m) => m.caseId)}
              badges={up.map(moveLabel)}
              badgeTone="up"
              caseById={caseById}
              onOpenCase={onOpenCase}
            />
          )}
          {down.length > 0 && (
            <TileList
              heading={t('practice.summary.down', { n: down.length })}
              ids={down.map((m) => m.caseId)}
              badges={down.map(moveLabel)}
              badgeTone="down"
              caseById={caseById}
              onOpenCase={onOpenCase}
            />
          )}

          {failed.length === 0 ? (
            <p className="text-text text-center">{t('practice.summary.allKnown')}</p>
          ) : (
            <TileList
              heading={t('practice.summary.failed', { n: failed.length })}
              ids={failed}
              caseById={caseById}
              onOpenCase={onOpenCase}
            />
          )}
        </>
      )}

      <div className="flex flex-wrap justify-center gap-3 pt-2">
        {canUndo && (
          <SummaryButton onClick={onUndo} title={t('practice.session.undoTitle')}>
            ↶ {t('practice.session.undo')}
          </SummaryButton>
        )}
        {failed.length > 0 && (
          <SummaryButton onClick={onRepeatFailed} primary>
            {t('practice.summary.repeatFailed')}
          </SummaryButton>
        )}
        <SummaryButton onClick={onClose}>{t('practice.summary.close')}</SummaryButton>
      </div>
    </div>
  )
}

/** Abzeichen auf der Kachel: Aufstieg grün, Abstieg rot (weiße Schrift auf voller Farbe). */
type BadgeTone = 'up' | 'down'

/** Überschrift + Kacheln; Klick öffnet die Vollbild-Ansicht über diese Liste. */
function TileList({
  heading,
  ids,
  badges,
  badgeTone,
  caseById,
  onOpenCase,
}: {
  heading: string
  ids: string[]
  badges?: string[]
  badgeTone?: BadgeTone
  caseById: Map<string, Case>
  onOpenCase: (ids: string[], index: number) => void
}) {
  const t = useT()
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-text text-xs font-semibold tracking-[0.08em] uppercase">{heading}</h3>
        <span className="text-text-muted text-[11px]">{t('practice.summary.openHint')}</span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
        {ids.map((id, i) => (
          <SummaryTile
            key={id}
            c={caseById.get(id)!}
            badge={badges?.[i]}
            badgeTone={badgeTone}
            onClick={() => onOpenCase(ids, i)}
          />
        ))}
      </div>
    </div>
  )
}

function SummaryTile({
  c,
  badge,
  badgeTone,
  onClick,
}: {
  c: Case
  badge?: string
  badgeTone?: BadgeTone
  onClick: () => void
}) {
  const url = useMediaUrl(coverHash(c))
  const stack = stackBadge(c)
  return (
    <button
      type="button"
      onClick={onClick}
      className="bg-surface-2 border-border hover:border-accent flex flex-col overflow-hidden rounded-[var(--radius-card)] border text-left transition-colors"
    >
      <div className="relative aspect-square w-full bg-black">
        {url ? (
          <img src={url} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
        ) : isTextCase(c) ? (
          <div className="text-text-muted absolute inset-0 flex items-center justify-center text-2xl">📝</div>
        ) : null}
        {badge && (
          <span
            className={[
              'absolute top-1.5 right-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums shadow-sm',
              badgeTone === 'down' ? 'bg-danger-fill' : badgeTone === 'up' ? 'bg-success-fill' : 'bg-black/75',
            ].join(' ')}
          >
            {badge}
          </span>
        )}
        {stack && <StackBadge slices={stack.slices} series={stack.series} />}
      </div>
      <div className="text-text truncate px-2 py-1.5 text-[12px]">{c.title || '—'}</div>
    </button>
  )
}

function SummaryButton({
  onClick,
  primary = false,
  title,
  children,
}: {
  onClick: () => void
  primary?: boolean
  title?: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={[
        'rounded-[var(--radius-card)] border px-4 py-2 text-[13px] transition-colors',
        primary
          ? 'bg-accent border-accent text-white hover:bg-accent-hover'
          : 'bg-surface-2 border-border text-text hover:border-accent',
      ].join(' ')}
    >
      {children}
    </button>
  )
}
