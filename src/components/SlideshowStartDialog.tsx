import { useMemo, useState } from 'react'
import type { Case, Settings } from '@/lib/types'
import { useT } from '@/i18n/useT'
import { Modal, ModalButton } from './Modal'
import { Group, Radio } from './DialogControls'
import { isStack } from '@/lib/caseMedia'
import { slideshowCases } from '@/lib/slideshow/cases'
import {
  CINE_FPS_RANGE,
  DURATION_RANGE,
  REVEAL_AT_CHOICES,
  type SlideshowSettings,
} from '@/lib/slideshow/settings'

type Scope = 'selection' | 'view' | 'all'

/** Ganze Zahl im Bereich aus einem Eingabefeld (leer/ungültig → null). */
function parseIn(raw: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(raw)) return null
  const n = Number(raw)
  return n >= min && n <= max ? n : null
}

/**
 * Start-Dialog der Diashow (#36), aufgebaut wie der Übungs-Dialog: Umfang,
 * Reihenfolge, automatisch oder nur per Taste, Dauer je Fall, Aufdecken,
 * Restzeit, Stapel als Film. Alle Werte außer dem Umfang merkt sich PAKS
 * (Einstellungen); der Umfang ist wie beim Üben vorbelegt. Nicht passende
 * Zeilen sind grau statt ausgeblendet, damit der Dialog nicht springt.
 * Enter startet.
 */
export function SlideshowStartDialog({
  viewCases,
  selectionCases,
  allCases,
  settings,
  onStart,
  onClose,
}: {
  viewCases: Case[]
  /** Mehrfachauswahl (> 1) in Anzeige-Reihenfolge, sonst leer. */
  selectionCases: Case[]
  allCases: Case[]
  settings: Settings
  /** Start mit den zeigbaren Fällen; die Einstellungen werden dabei gemerkt. */
  onStart: (cases: Case[], chosen: SlideshowSettings) => void
  onClose: () => void
}) {
  const t = useT()
  const hasSelection = selectionCases.length > 0
  const [scope, setScope] = useState<Scope>(hasSelection ? 'selection' : 'view')
  const [order, setOrder] = useState(settings.slideshowOrder)
  const [auto, setAuto] = useState(settings.slideshowAuto)
  const [durationText, setDurationText] = useState(String(settings.slideshowIntervalSec))
  const [reveal, setReveal] = useState(settings.slideshowReveal)
  const [revealAt, setRevealAt] = useState(settings.slideshowRevealAt)
  const [timer, setTimer] = useState(settings.slideshowTimer)
  const [cine, setCine] = useState(settings.slideshowCine)
  const [fpsText, setFpsText] = useState(String(settings.slideshowCineFps))
  const [cineMode, setCineMode] = useState(settings.slideshowCineMode)
  const [stackTiming, setStackTiming] = useState(settings.slideshowStackTiming)
  const [fullscreen, setFullscreen] = useState(settings.slideshowFullscreen)

  const scopeCases = scope === 'selection' ? selectionCases : scope === 'all' ? allCases : viewCases
  const { shown, skipped } = useMemo(() => slideshowCases(scopeCases), [scopeCases])
  const hasStacks = useMemo(() => shown.some((c) => c.items.some(isStack)), [shown])

  const duration = parseIn(durationText, DURATION_RANGE.min, DURATION_RANGE.max)
  const fps = parseIn(fpsText, CINE_FPS_RANGE.min, CINE_FPS_RANGE.max)
  const valid = (!auto || duration !== null) && (!hasStacks || !cine || fps !== null)
  const canStart = shown.length > 0 && valid
  // Grau nur, wenn nicht schon die ganze Gruppe „Stapel“ grau ist (sonst doppelt abgedunkelt).
  const cineDim = hasStacks && !cine
  const timingOff = !cine || !auto

  const start = () => {
    if (!canStart) return
    onStart(shown, {
      slideshowOrder: order,
      slideshowAuto: auto,
      slideshowIntervalSec: duration ?? settings.slideshowIntervalSec,
      slideshowReveal: reveal,
      slideshowRevealAt: revealAt,
      slideshowTimer: timer,
      slideshowCine: cine,
      slideshowCineFps: fps ?? settings.slideshowCineFps,
      slideshowCineMode: cineMode,
      slideshowStackTiming: stackTiming,
      slideshowFullscreen: fullscreen,
    })
  }

  const inputClass =
    'bg-bg border-border text-text focus:border-accent w-16 rounded-[3px] border px-1.5 py-0.5 text-[13px] outline-none'
  const selectClass =
    'bg-bg border-border text-text focus:border-accent w-fit rounded-[3px] border px-2 py-1 outline-none'
  const row = 'flex flex-wrap items-center gap-x-5 gap-y-1.5'

  return (
    <Modal
      title={t('slideshowStart.title')}
      onClose={onClose}
      maxWidth={560}
      footer={
        <>
          <ModalButton onClick={onClose}>{t('common.cancel')}</ModalButton>
          <ModalButton variant="primary" disabled={!canStart} onClick={start}>
            {t('slideshowStart.go', { n: shown.length })}
          </ModalButton>
        </>
      }
    >
      <div
        className="flex flex-col gap-5 p-5 text-[13px]"
        onKeyDown={(e) => {
          // Enter startet (nicht in Auswahllisten, dort wählt Enter den Eintrag).
          if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'SELECT') {
            e.preventDefault()
            start()
          }
        }}
      >
        <Group label={t('slideshowStart.scope')}>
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
          {skipped > 0 && (
            <p className="text-text-muted text-xs leading-relaxed">{t('slideshowStart.skipped', { n: skipped })}</p>
          )}
        </Group>

        <Group label={t('slideshowStart.order')}>
          <div className={row}>
            <Radio checked={order === 'grid'} onChange={() => setOrder('grid')}>
              {t('slideshowStart.orderGrid')}
            </Radio>
            <Radio checked={order === 'shuffle'} onChange={() => setOrder('shuffle')}>
              {t('slideshowStart.orderShuffle')}
            </Radio>
          </div>
        </Group>

        <Group label={t('slideshowStart.advance')}>
          <div className={row}>
            <Radio checked={auto} onChange={() => setAuto(true)}>
              {t('slideshowStart.advanceAuto')}
            </Radio>
            <Radio checked={!auto} onChange={() => setAuto(false)}>
              {t('slideshowStart.advanceManual')}
            </Radio>
          </div>
          <label className={['text-text flex items-center gap-2', auto ? '' : 'opacity-50'].join(' ')}>
            {t('slideshowStart.duration')}
            <input
              type="text"
              inputMode="numeric"
              value={durationText}
              disabled={!auto}
              onChange={(e) => setDurationText(e.target.value.trim())}
              aria-invalid={auto && duration === null}
              className={inputClass}
            />
            {t('slideshowStart.seconds', { min: DURATION_RANGE.min, max: DURATION_RANGE.max })}
          </label>
          <label className={['text-text flex cursor-pointer items-center gap-2', auto ? '' : 'opacity-50'].join(' ')}>
            <input type="checkbox" checked={timer} disabled={!auto} onChange={(e) => setTimer(e.target.checked)} />
            {t('slideshowStart.timer')}
          </label>
        </Group>

        <Group label={t('slideshowStart.display')}>
          <Radio
            checked={reveal === 'twoPhase'}
            onChange={() => setReveal('twoPhase')}
            hint={t('slideshowStart.twoPhaseHint')}
          >
            {t('slideshowStart.twoPhase')}
          </Radio>
          <Radio checked={reveal === 'immediate'} onChange={() => setReveal('immediate')}>
            {t('slideshowStart.immediate')}
          </Radio>
          <label
            className={[
              'text-text flex items-center gap-2',
              reveal === 'twoPhase' && auto ? '' : 'opacity-50',
            ].join(' ')}
          >
            {t('slideshowStart.revealAt')}
            <select
              value={String(revealAt)}
              disabled={reveal !== 'twoPhase' || !auto}
              onChange={(e) => setRevealAt(e.target.value === 'manual' ? 'manual' : Number(e.target.value))}
              className={selectClass}
            >
              {REVEAL_AT_CHOICES.map((f) => (
                <option key={f} value={String(f)}>
                  {t(`slideshowStart.revealAt${f === 0.25 ? 'Quarter' : f === 0.5 ? 'Half' : 'ThreeQuarters'}`)}
                </option>
              ))}
              <option value="manual">{t('slideshowStart.revealAtManual')}</option>
            </select>
          </label>
          {reveal === 'twoPhase' && !auto && (
            <p className="text-text-muted text-xs leading-relaxed">{t('slideshowStart.revealManualHint')}</p>
          )}
          <label className="text-text flex cursor-pointer items-center gap-2" title={t('slideshowStart.fullscreenHint')}>
            <input type="checkbox" checked={fullscreen} onChange={(e) => setFullscreen(e.target.checked)} />
            {t('slideshowStart.fullscreen')}
          </label>
        </Group>

        <Group label={t('slideshowStart.stacks')} disabled={!hasStacks}>
          <div className={row}>
            <Radio checked={cine} onChange={() => setCine(true)}>
              {t('slideshowStart.cineOn')}
            </Radio>
            <Radio checked={!cine} onChange={() => setCine(false)}>
              {t('slideshowStart.cineOff')}
            </Radio>
          </div>
          <div className={row}>
            <label className={['text-text flex items-center gap-2', cineDim ? 'opacity-50' : ''].join(' ')}>
              {t('slideshowStart.fps')}
              <input
                type="text"
                inputMode="numeric"
                value={fpsText}
                disabled={!cine}
                onChange={(e) => setFpsText(e.target.value.trim())}
                aria-invalid={cine && fps === null}
                className={inputClass}
              />
              {t('slideshowStart.fpsUnit', { min: CINE_FPS_RANGE.min, max: CINE_FPS_RANGE.max })}
            </label>
            <Radio checked={cineMode === 'loop'} disabled={cineDim} onChange={() => setCineMode('loop')}>
              {t('slideshowStart.loop')}
            </Radio>
            <Radio checked={cineMode === 'bounce'} disabled={cineDim} onChange={() => setCineMode('bounce')}>
              {t('slideshowStart.bounce')}
            </Radio>
          </div>
          <div className="flex flex-col gap-1.5">
            <Radio
              checked={stackTiming === 'onePass'}
              disabled={hasStacks && timingOff}
              onChange={() => setStackTiming('onePass')}
            >
              {t('slideshowStart.onePass')}
            </Radio>
            <Radio
              checked={stackTiming === 'duration'}
              disabled={hasStacks && timingOff}
              onChange={() => setStackTiming('duration')}
            >
              {t('slideshowStart.durationRules')}
            </Radio>
          </div>
          {!hasStacks && <p className="text-text-muted text-xs">{t('slideshowStart.noStacks')}</p>}
        </Group>

        {shown.length === 0 && <p className="text-text text-[13px]">{t('slideshowStart.nothing')}</p>}
      </div>
    </Modal>
  )
}
