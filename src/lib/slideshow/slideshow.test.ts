import { describe, expect, it } from 'vitest'
import { createCase } from '@/lib/case'
import { DEFAULT_SLIDESHOW_SETTINGS as D, normalizeSlideshowSettings, type SlideshowSettings } from './settings'
import { cineFrame, cinePassFrames, cinePassMs, cineResumeMs } from './cine'
import { initialShow, planCase, showReducer, type CasePlan, type ShowAction, type ShowState } from './timeline'
import { formatRemaining, progressView, segmentAt } from './progress'
import { buildOrder, firstShowableSeries, slideshowCases } from './cases'
import { normalizeSettings } from '@/lib/persistence/format'

// Zeitplan-Tests rechnen mit 10 s je Fall, unabhängig von der Vorgabe.
const cfg = (patch: Partial<SlideshowSettings> = {}): SlideshowSettings => ({ ...D, slideshowIntervalSec: 10, ...patch })
const run = (s: ShowState, ...actions: ShowAction[]) => actions.reduce(showReducer, s)

describe('Einstellungen der Diashow', () => {
  it('Vorgaben für neue Nutzer: 20 s je Fall, Aufdecken nach der Hälfte', () => {
    expect(normalizeSlideshowSettings({})).toEqual(D)
    expect(D.slideshowIntervalSec).toBe(20)
    expect(planCase(D)).toEqual({ beforeMs: 10_000, afterMs: 10_000 })
  })
  it('übernimmt die alte Wahl: Infos verborgen → zweiphasig, Durchblättern → Aufdecken per Taste', () => {
    const s = normalizeSlideshowSettings({ slideshowMetaHidden: true, slideshowAutoDrill: false, slideshowIntervalSec: 5 })
    expect(s.slideshowReveal).toBe('twoPhase')
    expect(s.slideshowRevealAt).toBe('manual')
    expect(s.slideshowIntervalSec).toBe(5)
    expect(normalizeSlideshowSettings({ slideshowMetaHidden: false }).slideshowReveal).toBe('immediate')
  })
  it('gespeicherte Einstellungen: alte Schlüssel übernommen und entfernt', () => {
    const s = normalizeSettings({ slideshowMetaHidden: true, slideshowAutoDrill: true, slideshowIntervalSec: 8, theme: 'dark' })
    expect(s).toMatchObject({ slideshowReveal: 'twoPhase', slideshowRevealAt: 0.5, slideshowIntervalSec: 8, theme: 'dark' })
    expect('slideshowMetaHidden' in s).toBe(false)
    expect('slideshowAutoDrill' in s).toBe(false)
  })
  it('neue Werte gehen vor; Bereiche werden eingehalten', () => {
    const s = normalizeSlideshowSettings({
      slideshowReveal: 'immediate',
      slideshowMetaHidden: true,
      slideshowRevealAt: 0.75,
      slideshowIntervalSec: 999,
      slideshowCineFps: 1,
      slideshowCineMode: 'bounce',
      slideshowStackTiming: 'duration',
    })
    expect(s.slideshowReveal).toBe('immediate')
    expect(s.slideshowRevealAt).toBe(0.75)
    expect(s.slideshowIntervalSec).toBe(120)
    expect(s.slideshowCineFps).toBe(5)
    expect(s.slideshowCineMode).toBe('bounce')
    expect(s.slideshowStackTiming).toBe('duration')
    expect(normalizeSlideshowSettings({ slideshowRevealAt: 0.33 }).slideshowRevealAt).toBe(0.5)
  })
  it('Vollbild: Vorgabe an, gespeicherter Wert gilt', () => {
    expect(normalizeSlideshowSettings({}).slideshowFullscreen).toBe(true)
    expect(normalizeSlideshowSettings({ slideshowFullscreen: false }).slideshowFullscreen).toBe(false)
    expect(normalizeSlideshowSettings({ slideshowFullscreen: 'nein' }).slideshowFullscreen).toBe(true)
  })
})

describe('Film eines Stapels', () => {
  it('Durchlauf: Schleife n Bilder, hin und zurück 2n−1', () => {
    expect(cinePassFrames(5, 'loop')).toBe(5)
    expect(cinePassFrames(5, 'bounce')).toBe(9)
    expect(cinePassFrames(1, 'bounce')).toBe(1)
    expect(cinePassMs(10, 10, 'loop')).toBe(1000)
  })
  it('Schleife beginnt wieder vorn, hin und zurück kehrt um', () => {
    const loop = [0, 100, 200, 300, 400].map((t) => cineFrame(t, 3, 10, 'loop', true))
    expect(loop).toEqual([0, 1, 2, 0, 1])
    const bounce = [0, 1, 2, 3, 4, 5, 6].map((i) => cineFrame(i * 100, 3, 10, 'bounce', true))
    expect(bounce).toEqual([0, 1, 2, 1, 0, 1, 2])
  })
  it('ohne Wiederholung bleibt der Film am Ende des Durchlaufs stehen', () => {
    expect(cineResumeMs(450, 4, 5, 10, 'bounce')).toBe(450)
    expect(cineFrame(cineResumeMs(450, 1, 5, 10, 'loop'), 5, 10, 'loop', true)).toBe(1)
    expect(cineFrame(cineResumeMs(0, 3, 5, 20, 'bounce'), 5, 20, 'bounce', true)).toBe(3)
    expect(cineFrame(10_000, 4, 10, 'loop', false)).toBe(3)
    expect(cineFrame(10_000, 4, 10, 'bounce', false)).toBe(0)
  })
})

describe('Zeitplan je Fall', () => {
  it('„Alles sofort“: aufgedeckt, volle Dauer (mindestens Film bzw. Video)', () => {
    expect(planCase(cfg({ slideshowReveal: 'immediate' }))).toEqual({ beforeMs: 0, afterMs: 10_000 })
    expect(planCase(cfg({ slideshowReveal: 'immediate' }), { stackPassMs: 14_000 }).afterMs).toBe(14_000)
  })
  it('zweiphasig: Aufdecken nach dem Anteil der Dauer', () => {
    expect(planCase(cfg({ slideshowRevealAt: 0.25 }))).toEqual({ beforeMs: 2_500, afterMs: 7_500 })
  })
  it('Stapel laufen in beiden Phasen einmal durch, ein Video nur in der ersten', () => {
    expect(planCase(cfg(), { stackPassMs: 8_000 })).toEqual({ beforeMs: 8_000, afterMs: 8_000 })
    expect(planCase(cfg(), { videoMs: 30_000 })).toEqual({ beforeMs: 30_000, afterMs: 5_000 })
  })
  it('Aufdecken nur per Taste: danach volle Dauer', () => {
    expect(planCase(cfg({ slideshowRevealAt: 'manual' }))).toEqual({ beforeMs: null, afterMs: 10_000 })
  })
})

describe('Ablauf', () => {
  const plan: CasePlan = { beforeMs: 1_000, afterMs: 2_000 }
  const tick = (dt: number): ShowAction => ({ type: 'tick', dt, plan })

  it('deckt nach der ersten Phase auf und geht nach der zweiten weiter', () => {
    let s = initialShow(3, false)
    s = run(s, tick(600))
    expect(s).toMatchObject({ revealed: false, elapsedMs: 600 })
    s = run(s, tick(600))
    expect(s).toMatchObject({ revealed: true, elapsedMs: 200, pos: 0 })
    s = run(s, tick(1_800))
    expect(s).toMatchObject({ pos: 1, revealed: false, elapsedMs: 0 })
  })
  it('am Ende anhalten (Ende-Bildschirm), keine Endlosschleife', () => {
    const s = run(initialShow(1, true), tick(5_000))
    expect(s).toMatchObject({ finished: true, pos: 0 })
    expect(run(s, tick(5_000))).toBe(s)
    expect(run(s, { type: 'restart' })).toMatchObject({ finished: false, pos: 0 })
  })
  it('Aufdecken per Taste startet die zweite Phase', () => {
    const manual: CasePlan = { beforeMs: null, afterMs: 2_000 }
    let s = run(initialShow(2, false), { type: 'tick', dt: 60_000, plan: manual })
    expect(s.revealed).toBe(false)
    s = run(s, { type: 'reveal' })
    expect(s).toMatchObject({ revealed: true, elapsedMs: 0 })
  })
  it('Eingreifen hält an, Leertaste setzt fort, Fallwechsel hebt die Pause auf', () => {
    let s = run(initialShow(3, false), tick(300), { type: 'interact' })
    expect(s.paused).toBe(true)
    expect(run(s, tick(5_000))).toBe(s)
    expect(run(s, { type: 'togglePause' }).paused).toBe(false)
    s = run(s, { type: 'next' })
    expect(s).toMatchObject({ paused: false, pos: 1 })
    s = run(s, { type: 'interact' }, { type: 'prev' })
    expect(s).toMatchObject({ paused: false, pos: 0 })
  })
  it('angesprungener Fall beginnt in Phase 1', () => {
    const s = run(initialShow(5, false), tick(1_500), { type: 'go', pos: 3 })
    expect(s).toMatchObject({ pos: 3, revealed: false, elapsedMs: 0 })
    expect(run(s, { type: 'go', pos: 99 }).pos).toBe(4)
  })
})

describe('Fortschrittsbalken', () => {
  const plan: CasePlan = { beforeMs: 1_000, afterMs: 3_000 }
  it('füllt sich, Teilstrich bis zum Aufdecken, Restzeit', () => {
    const s = { ...initialShow(4, false), elapsedMs: 500 }
    expect(progressView(s, plan, true)).toEqual({ fill: 0.125, revealMark: 0.25, remainingMs: 3_500 })
    const r = { ...s, revealed: true, elapsedMs: 1_000 }
    expect(progressView(r, plan, true)).toEqual({ fill: 0.5, revealMark: null, remainingMs: 2_000 })
  })
  it('„Nur per Taste“: nur Position', () => {
    expect(progressView(initialShow(4, false), plan, false)).toEqual({ fill: null, revealMark: null, remainingMs: null })
  })
  it('Abschnitt unter der Maus und Restzeit-Text', () => {
    expect(segmentAt(0, 20)).toBe(0)
    expect(segmentAt(0.5, 20)).toBe(10)
    expect(segmentAt(1, 20)).toBe(19)
    expect(formatRemaining(7_200)).toBe('0:08')
    expect(formatRemaining(65_000)).toBe('1:05')
  })
})

describe('Fälle und Reihenfolge', () => {
  const img = createCase({ title: 'Bild', items: [{ id: 'a', kind: 'image', media: 'x', mime: 'image/png' }] })
  const text = createCase({ title: 'Text' })
  const ref = createCase({ title: 'Pfad', items: [{ id: 'r', kind: 'video-ref', path: 'C:\\v.mp4' }] })
  const mixed = createCase({
    title: 'Pfad und Video',
    items: [
      { id: 'r', kind: 'video-ref', path: 'C:\\v.mp4' },
      { id: 'v', kind: 'video', media: 'y', mime: 'video/mp4' },
    ],
  })
  it('Bilder, Stapel und eingebettete Videos; Text- und Pfad-Fälle übersprungen', () => {
    const { shown, skipped } = slideshowCases([img, text, ref, mixed])
    expect(shown.map((c) => c.title)).toEqual(['Bild', 'Pfad und Video'])
    expect(skipped).toBe(2)
    expect(firstShowableSeries(mixed)).toBe(1)
  })
  it('wie die Sammlung oder gemischt (jeder Fall genau einmal)', () => {
    expect(buildOrder('grid', 4)).toEqual([0, 1, 2, 3])
    const mixedOrder = buildOrder('shuffle', 10, () => 0.3)
    expect([...mixedOrder].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(mixedOrder).not.toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })
})
