import type { Case } from '@/lib/types'
import { useT } from '@/i18n/useT'
import { coverHash, isTextCase } from '@/lib/caseMedia'
import { useMediaUrl } from '@/hooks/useMediaUrl'
import type { SessionSummary } from '@/lib/practice/session'
import type { PracticeTask } from '@/lib/practice/tasks'
import { OUTCOME_COLORS } from '@/lib/practice/outcomeColors'

/**
 * Abschlussübersicht einer Übungssitzung — aufgabenneutral: zählt je
 * Ergebnis-Kategorie des Aufgabentyps und listet die nicht gewussten Fälle als
 * Kacheln (Klick öffnet die Vollbild-Ansicht). Wiederverwendbar für spätere
 * Übungsarten (z. B. Befund finden mit Treffer/Übersehen/Fehlalarm).
 */
export function PracticeSummary({
  summary,
  task,
  caseById,
  onOpenCase,
  onRepeatFailed,
  canUndo,
  onUndo,
  onClose,
}: {
  summary: SessionSummary
  task: PracticeTask
  caseById: Map<string, Case>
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

  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-col gap-6 px-6 py-8">
      <h2 className="text-center text-xl font-semibold text-white">{t('practice.summary.title')}</h2>

      {summary.answers === 0 ? (
        <p className="text-text-muted text-center">{t('practice.summary.empty')}</p>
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
          <p className="text-text-muted -mt-3 text-center text-[11px] opacity-80">
            {t('practice.summary.firstTry')}
          </p>

          {failed.length === 0 ? (
            <p className="text-text text-center">{t('practice.summary.allKnown')}</p>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-text text-xs font-semibold tracking-[0.08em] uppercase">
                  {t('practice.summary.failed', { n: failed.length })}
                </h3>
                <span className="text-text-muted text-[11px]">{t('practice.summary.openHint')}</span>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
                {failed.map((id, i) => (
                  <SummaryTile key={id} c={caseById.get(id)!} onClick={() => onOpenCase(failed, i)} />
                ))}
              </div>
            </div>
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

function SummaryTile({ c, onClick }: { c: Case; onClick: () => void }) {
  const url = useMediaUrl(coverHash(c))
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
          ? 'bg-accent border-accent text-white hover:brightness-110'
          : 'bg-surface-2 border-border text-text hover:border-accent',
      ].join(' ')}
    >
      {children}
    </button>
  )
}
