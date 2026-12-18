import type { PracticeRepeat } from '@/lib/types'
import { useT } from '@/i18n/useT'

const MODES: PracticeRepeat[] = ['none', 'once', 'times', 'until']
const TIMES = [2, 3, 4, 5, 6, 7, 8, 9]

/**
 * Wiederholung nicht gewusster Karten: Auswahl der Regel, bei „mehrmals“
 * zusätzlich die Anzahl. Gemeinsam für Einstellungen (Tab Üben, Vorgabe) und
 * Start-Dialog (nur diese Sitzung).
 */
export function PracticeRepeatSelect({
  mode,
  times,
  onChange,
  selectClass,
}: {
  mode: PracticeRepeat
  times: number
  onChange: (mode: PracticeRepeat, times: number) => void
  selectClass: string
}) {
  const t = useT()
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <select
        value={mode}
        aria-label={t('practice.repeat.label')}
        onChange={(e) => onChange(e.target.value as PracticeRepeat, times)}
        className={selectClass}
      >
        {MODES.map((m) => (
          <option key={m} value={m}>
            {t(`practice.repeat.${m}`)}
          </option>
        ))}
      </select>
      {mode === 'times' && (
        <select
          value={times}
          aria-label={t('practice.repeat.timesLabel')}
          onChange={(e) => onChange(mode, Number(e.target.value))}
          className={selectClass}
        >
          {TIMES.map((n) => (
            <option key={n} value={n}>
              {t('practice.repeat.timesCount', { n })}
            </option>
          ))}
        </select>
      )}
    </span>
  )
}
