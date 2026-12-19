import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { Case, FieldDef, Settings, TagGroup } from '@/lib/types'
import type { PersonalNotes } from '@/lib/filter'
import { useT } from '@/i18n/useT'
import { caseChips } from '@/lib/tags'
import { isStack, sliceCount } from '@/lib/caseMedia'
import { TagChip } from './TagChip'
import { CaseViewer, type SlideshowViewerOptions } from './CaseViewer'
import { PanelIcon } from './CaseSidePanel'
import { type MediaStageHandle } from './MediaStage'
import { SurfaceThemeContext } from '@/hooks/useReadableText'
import { useIdleHide } from '@/hooks/useIdleHide'
import { buildOrder, firstShowableSeries } from '@/lib/slideshow/cases'
import { initialShow, planCase, showReducer, type CasePlan } from '@/lib/slideshow/timeline'
import { formatRemaining, progressView, segmentAt } from '@/lib/slideshow/progress'
import { cinePassMs } from '@/lib/slideshow/cine'
import { CINE_FPS_RANGE } from '@/lib/slideshow/settings'

/** Zeitgeber der Diashow (ms); der Balken gleitet per CSS dazwischen. */
const TICK_MS = 100

/**
 * Diashow (#36) auf der gemeinsamen Bildbühne der Übung (CaseViewer): Fall-
 * Infos im Seitenpanel, zwei Phasen (erst Bild und Frage-Felder, dann
 * Markierungen, Titel, Kategorien und übrige Felder) oder alles sofort,
 * automatisch mit Dauer je Fall oder nur per Taste. Ablauf im reinen Reducer
 * (lib/slideshow/timeline.ts), Einstellungen aus dem Start-Dialog.
 *
 * Tasten: Leertaste Pause/Weiter · Enter aufdecken · ← / → Fall (hebt eine
 * Pause auf) · ↑/↓ Pos1/Ende Schichten · Bild↑/↓ Serie · Rad: mit „Stapel
 * durchblättern“ (S) Schichten, sonst Fall · C Film an/aus · + / −
 * Geschwindigkeit · I Infos · F Vollbild · Strg+Rad Zoom · B/V Werkzeug ·
 * Esc beenden und Vollbild verlassen (fängt der Browser das Esc ab und
 * verlässt nur das Vollbild, beendet ein zweites Esc).
 * Vollbild beim Start; Bedienelemente und Mauszeiger blenden sich nach
 * kurzer Zeit ohne Maus aus (bei „Restzeit zeigen“ bleibt unten eine Linie).
 * Wer selbst eingreift (Blättern, Rad, Zoom, Verschieben, Serienwechsel),
 * hält Timer und Film gemeinsam an.
 */
export function Slideshow(props: React.ComponentProps<typeof SlideshowView>) {
  return (
    <SurfaceThemeContext value="dark">
      <SlideshowView {...props} />
    </SurfaceThemeContext>
  )
}

function SlideshowView({
  cases,
  tagGroups,
  fieldDefs,
  settings,
  personalNotes,
  updateSettings,
  onClose,
}: {
  /** Zeigbare Fälle (Start-Dialog), beim Start eingefroren. */
  cases: Case[]
  tagGroups: TagGroup[]
  fieldDefs: FieldDef[]
  settings: Settings
  personalNotes: PersonalNotes
  updateSettings: (patch: Partial<Settings>) => void
  onClose: () => void
}) {
  const t = useT()
  const n = cases.length
  // Reihenfolge und Anzeige-Art gelten für die ganze Show (Werte beim Start).
  const [order] = useState(() => buildOrder(settings.slideshowOrder, n))
  const [cfg] = useState(() => settings)
  const auto = cfg.slideshowAuto
  const [state, dispatch] = useReducer(showReducer, undefined, () =>
    initialShow(n, cfg.slideshowReveal === 'immediate'),
  )
  const [panelOpen, setPanelOpen] = useState(settings.notesExpandedByDefault)
  // Länge des Videos je Position (bestimmt die Dauer mit, sobald bekannt).
  const [videoMs, setVideoMs] = useState<Record<number, number>>({})
  const rootRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<MediaStageHandle>(null)

  // Film (Stapel): an/aus (C) und Geschwindigkeit (+/−) gemerkt wie im Start-Dialog.
  const [cineOn, setCineOn] = useState(cfg.slideshowCine)
  const [fps, setFps] = useState(cfg.slideshowCineFps)

  const pos = state.pos
  const c = cases[order[pos] ?? 0]
  const firstItem = c ? c.items[Math.max(0, firstShowableSeries(c))] : undefined
  const stackCount = isStack(firstItem) ? sliceCount(firstItem) : 0
  // Läuft hier ein Film? (Stapel der ersten Serie mit mehr als einer Schicht)
  const filmHere = cineOn && stackCount > 1
  const stackPassMs =
    filmHere && cfg.slideshowStackTiming === 'onePass' ? cinePassMs(stackCount, fps, cfg.slideshowCineMode) : 0
  const plan: CasePlan = useMemo(
    () => planCase(cfg, { videoMs: videoMs[pos] ?? 0, stackPassMs }),
    [cfg, videoMs, pos, stackPassMs],
  )
  // Bedienelemente ausblenden, solange es läuft (pausiert/Ende: sichtbar).
  const controlsHidden = useIdleHide(!state.paused && !state.finished)

  // Vollbild beim Start, wenn im Start-Dialog gewählt (der Klick bzw. Enter
  // dort erlaubt es); beim Beenden wieder verlassen — außer, es war schon vor
  // der Diashow an. Auch im Fenster gestartet schaltet F um.
  const [isFullscreen, setIsFullscreen] = useState(() => !!document.fullscreenElement)
  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onChange)
    const wasFullscreen = !!document.fullscreenElement
    if (!wasFullscreen && cfg.slideshowFullscreen) {
      // Browser lehnt ab (z. B. ohne Benutzergeste): ohne Vollbild weiter.
      void document.documentElement.requestFullscreen?.().catch(() => {})
    }
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      if (!wasFullscreen && document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    }
    // Nur beim Start: cfg ist für die Dauer der Show eingefroren.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void document.documentElement.requestFullscreen?.().catch(() => {})
  }, [])

  // Anhalten ergibt nur Sinn, wenn etwas läuft: Timer oder Film.
  const canPause = auto || filmHere
  const view = progressView(state, plan, auto)
  const anyStack = useMemo(() => cases.some((x) => x.items.some(isStack)), [cases])
  const stackScroll = settings.stackScroll

  // Zeitgeber: nur automatisch, nicht pausiert, nicht am Ende.
  const planRef = useRef(plan)
  planRef.current = plan
  const running = auto && !state.paused && !state.finished
  useEffect(() => {
    if (!running) return
    let last = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      // Ausgebremster Hintergrund-Tab springt nicht ganze Fälle weiter.
      const dt = Math.min(now - last, 250)
      last = now
      dispatch({ type: 'tick', dt, plan: planRef.current })
    }, TICK_MS)
    return () => window.clearInterval(id)
  }, [running])

  const canPauseRef = useRef(canPause)
  canPauseRef.current = canPause
  const interact = useCallback(() => {
    if (canPauseRef.current) dispatch({ type: 'interact' })
  }, [])
  const toggleCine = useCallback(() => {
    setCineOn(!cineOn)
    updateSettings({ slideshowCine: !cineOn })
  }, [cineOn, updateSettings])
  const changeFps = useCallback(
    (delta: number) => {
      const next = Math.min(CINE_FPS_RANGE.max, Math.max(CINE_FPS_RANGE.min, fps + delta))
      if (next === fps) return
      setFps(next)
      updateSettings({ slideshowCineFps: next })
    },
    [fps, updateSettings],
  )
  const toggleStackScroll = useCallback(
    () => updateSettings({ stackScroll: !stackScroll }),
    [updateSettings, stackScroll],
  )

  // Tastatur.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
        return
      }
      if (state.finished) {
        if (e.key === 'Enter') {
          e.preventDefault()
          dispatch({ type: 'restart' })
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault()
          dispatch({ type: 'go', pos: n - 1 })
        }
        return
      }
      const key = e.key.toLowerCase()
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault()
        // Nicht den zuletzt geklickten Knopf erneut auslösen.
        el?.blur?.()
        if (canPause) dispatch({ type: 'togglePause' })
      } else if (e.key === 'Enter') {
        // Aufdecken; schon aufgedeckt → nächster Fall (wie →).
        e.preventDefault()
        el?.blur?.()
        dispatch({ type: state.revealed ? 'next' : 'reveal' })
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        dispatch({ type: 'next' })
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        dispatch({ type: 'prev' })
      } else if (key === 's' && anyStack) {
        e.preventDefault()
        toggleStackScroll()
      } else if (key === 'c' && anyStack) {
        e.preventDefault()
        toggleCine()
      } else if ((e.key === '+' || e.key === '-' || e.key === '=') && anyStack) {
        e.preventDefault()
        changeFps(e.key === '-' ? -1 : 1)
      } else if (key === 'f') {
        e.preventDefault()
        toggleFullscreen()
      } else if (key === 'i') {
        e.preventDefault()
        setPanelOpen((v) => !v)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [state.finished, state.revealed, canPause, n, anyStack, onClose, toggleStackScroll, toggleCine, changeFps, toggleFullscreen])

  // Strg/Cmd+Rad zoomt ins Bild (wie in der Übung) und zählt als Eingreifen.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      stageRef.current?.zoomWheel(e)
      interact()
    }
    root.addEventListener('wheel', onWheel, { passive: false })
    return () => root.removeEventListener('wheel', onWheel)
  }, [interact, state.finished])

  const viewerOptions: SlideshowViewerOptions = useMemo(() => {
    const chips = c ? caseChips(c, tagGroups) : []
    return {
      initialSeries: c ? Math.max(0, firstShowableSeries(c)) : 0,
      wheelSlices: stackScroll,
      wheelToggle: anyStack ? { on: stackScroll, onToggle: toggleStackScroll } : undefined,
      onWheelCase: (dir) => dispatch({ type: dir > 0 ? 'next' : 'prev' }),
      onInteract: interact,
      onVideoMs: (ms) => setVideoMs((m) => (m[pos] === ms ? m : { ...m, [pos]: ms })),
      cine: { on: cineOn, fps, mode: cfg.slideshowCineMode, running: !state.paused },
      controlsHidden,
      playing: !state.paused,
      // Kategorien erst nach dem Aufdecken, vor den Feldern.
      answerExtra:
        chips.length > 0 ? (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {chips.map((chip, i) => (
              <TagChip key={i} chip={chip} />
            ))}
          </div>
        ) : undefined,
    }
  }, [c, tagGroups, stackScroll, anyStack, toggleStackScroll, interact, pos, cineOn, fps, cfg, state.paused, controlsHidden])

  if (state.finished || !c) {
    return (
      <div
        ref={rootRef}
        className="theme-dark fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-black"
      >
        <h2 className="text-2xl font-semibold text-white">{t('slideshow.finished')}</h2>
        <p className="text-text-muted text-sm">
          {n === 1 ? t('slideshow.endCasesOne') : t('slideshow.endCasesOther', { count: n })}
        </p>
        <div className="flex gap-3">
          <HeaderButton onClick={() => dispatch({ type: 'restart' })} title={t('slideshow.restartTitle')}>
            {t('slideshow.restart')}
          </HeaderButton>
          <HeaderButton onClick={onClose} title={t('slideshow.closeTitle')}>
            {t('slideshow.end')}
          </HeaderButton>
        </div>
      </div>
    )
  }

  const fade = ['transition-opacity duration-300', controlsHidden ? 'pointer-events-none opacity-0' : ''].join(' ')

  return (
    <div
      ref={rootRef}
      // Mauszeiger mit ausblenden — auch über Bild und Bühne, die einen eigenen Zeiger setzen.
      className={[
        'theme-dark fixed inset-0 z-50 flex flex-col bg-black',
        controlsHidden ? 'cursor-none [&_*]:cursor-none!' : '',
      ].join(' ')}
    >
      {/* Kopfzeile (blendet sich aus; Platz bleibt, damit das Bild nicht springt) */}
      <div data-keep-controls className={['flex shrink-0 items-center gap-3 px-5 py-3.5', fade].join(' ')}>
        <span className="text-text-muted text-xs tabular-nums">
          {t('slideshow.position', { pos: pos + 1, total: n })}
        </span>
        {stackCount > 1 && (
          <div className="flex items-center gap-1" title={t('slideshow.filmTitle')}>
            <HeaderButton onClick={toggleCine} pressed={cineOn} title={t('slideshow.filmToggleTitle')}>
              {cineOn ? t('slideshow.filmOn') : t('slideshow.filmOff')}
            </HeaderButton>
            {cineOn && (
              <>
                <HeaderButton onClick={() => changeFps(-1)} title={t('slideshow.slowerTitle')}>
                  −
                </HeaderButton>
                <span className="text-text w-[6.5rem] text-center text-xs tabular-nums">
                  {t('slideshow.fps', { n: fps })}
                </span>
                <HeaderButton onClick={() => changeFps(1)} title={t('slideshow.fasterTitle')}>
                  +
                </HeaderButton>
              </>
            )}
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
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
          <HeaderButton
            onClick={toggleFullscreen}
            pressed={isFullscreen}
            title={isFullscreen ? t('slideshow.fullscreenExitTitle') : t('slideshow.fullscreenTitle')}
          >
            {t('slideshow.fullscreen')}
          </HeaderButton>
          <HeaderButton onClick={onClose} title={t('slideshow.closeTitle')}>
            {t('slideshow.end')}
          </HeaderButton>
        </div>
      </div>

      <CaseViewer
        key={pos}
        c={c}
        revealed={state.revealed}
        fieldDefs={fieldDefs}
        settings={settings}
        personalNote={personalNotes[c.id]?.text}
        stageRef={stageRef}
        stageKey={String(pos)}
        panelOpen={panelOpen}
        slideshow={viewerOptions}
      />

      {/* Fußleiste mit fester Höhe: Aufdecken bzw. „Pausiert“, darunter Pause/Weiter,
          Fortschritt über die ganze Show und Restzeit. */}
      <div data-keep-controls className={['flex h-[88px] shrink-0 flex-col justify-end gap-2.5 px-5 pb-4', fade].join(' ')}>
        <div className="grid h-8 grid-cols-[1fr_auto_1fr] items-center gap-3">
          {/* Tastenlegende: die wichtigsten Tasten, blendet mit der Fußleiste aus. */}
          <span className="text-text-muted min-w-0 truncate text-[11px]">
            {[
              t('slideshow.keysEnter'),
              t('slideshow.keysCase'),
              canPause ? t('slideshow.keysPause') : null,
              t('slideshow.keysEsc'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {state.paused ? (
            <span className="text-text text-[13px]">{t('slideshow.paused')}</span>
          ) : (
            <button
              type="button"
              onClick={() => dispatch({ type: state.revealed ? 'next' : 'reveal' })}
              className="bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-3.5 py-1 text-[13px] transition-colors"
            >
              {state.revealed ? t('slideshow.next') : t('slideshow.reveal')}{' '}
              <span className="text-text-muted ml-1 text-[11px]">Enter</span>
            </button>
          )}
          <span />
        </div>
        <div className="flex items-center gap-3">
          {canPause && (
            <button
              type="button"
              onClick={() => dispatch({ type: 'togglePause' })}
              title={state.paused ? t('slideshow.resumeTitle') : t('slideshow.pauseTitle')}
              aria-label={state.paused ? t('slideshow.resumeTitle') : t('slideshow.pauseTitle')}
              className="text-text hover:bg-surface-2 inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-card)]"
            >
              {state.paused ? <PlayIcon /> : <PauseIcon />}
            </button>
          )}
          <ShowProgress
            n={n}
            pos={pos}
            fill={view.fill}
            revealMark={view.revealMark}
            onGo={(p) => dispatch({ type: 'go', pos: p })}
          />
          {auto && cfg.slideshowTimer && (
            <span className="text-text-muted w-10 shrink-0 text-right text-xs tabular-nums">
              {view.remainingMs !== null ? formatRemaining(view.remainingMs) : ''}
            </span>
          )}
        </div>
      </div>
      {/* Ausgeblendet: bei „Restzeit zeigen“ bleibt unten eine dünne Linie. */}
      {controlsHidden && auto && cfg.slideshowTimer && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5">
          <div
            className="bg-accent h-full transition-[width] duration-100 ease-linear"
            style={{ width: `${((pos + (view.fill ?? 1)) / n) * 100}%` }}
          />
        </div>
      )}
    </div>
  )
}

/**
 * Fortschrittsbalken über die ganze Diashow: ein Abschnitt je Fall mit Lücke
 * dazwischen (springt nur zu Fallanfängen, daher nicht wie ein Videobalken),
 * der überfahrene hebt sich ab, der aktuelle füllt sich, bis zum Aufdecken mit
 * Teilstrich. Klick springt, Ziehen blättert; der Tooltip nennt nur die Nummer.
 */
function ShowProgress({
  n,
  pos,
  fill,
  revealMark,
  onGo,
}: {
  n: number
  pos: number
  /** Füllstand des aktuellen Abschnitts (null = nur Position). */
  fill: number | null
  revealMark: number | null
  onGo: (pos: number) => void
}) {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<{ x: number; seg: number } | null>(null)
  const dragging = useRef(false)
  const lastGo = useRef(-1)
  const at = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (clientX - r.left) / r.width))
    return { x, seg: segmentAt(x, n) }
  }
  const go = (seg: number) => {
    if (seg === lastGo.current) return
    lastGo.current = seg
    onGo(seg)
  }
  // Bis zum aktuellen Fall gefüllt; ohne Füllstand („Nur per Taste“) bis einschließlich Position.
  const done = (pos + (fill ?? 1)) / n
  // Abschnitte mit Lücken, solange sie breit genug bleiben; sonst durchgehend.
  const segmented = n > 1 && n <= 120
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={-1}
      aria-label={t('slideshow.progressLabel')}
      aria-valuemin={1}
      aria-valuemax={n}
      aria-valuenow={pos + 1}
      aria-valuetext={t('slideshow.position', { pos: pos + 1, total: n })}
      className="relative h-5 min-w-0 flex-1 cursor-pointer touch-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        dragging.current = true
        lastGo.current = -1
        const h = at(e.clientX)
        setHover(h)
        go(h.seg)
      }}
      onPointerMove={(e) => {
        const h = at(e.clientX)
        setHover(h)
        if (dragging.current) go(h.seg)
      }}
      onPointerUp={() => {
        dragging.current = false
      }}
      onPointerLeave={() => {
        if (!dragging.current) setHover(null)
      }}
    >
      {segmented ? (
        // Ein Abschnitt je Fall mit Lücke dazwischen; der überfahrene hebt sich ab.
        <div className="absolute inset-x-0 top-1/2 flex h-2 -translate-y-1/2 items-center gap-[3px]">
          {Array.from({ length: n }, (_, i) => {
            const part = i < pos ? 1 : i > pos ? 0 : (fill ?? 1)
            const hot = hover?.seg === i
            return (
              <div
                key={i}
                className={[
                  'relative min-w-0 flex-1 overflow-hidden rounded-[2px] transition-[height,background-color] duration-100',
                  hot ? 'bg-text-muted h-2' : 'bg-border/60 h-1',
                ].join(' ')}
              >
                <div
                  className="bg-accent absolute inset-y-0 left-0 transition-[width] duration-100 ease-linear"
                  style={{ width: `${part * 100}%` }}
                />
                {i === pos && revealMark !== null && (
                  <div className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${revealMark * 100}%` }} />
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <>
          <div className="bg-border/60 absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full">
            <div
              className="bg-accent absolute inset-y-0 left-0 transition-[width] duration-100 ease-linear"
              style={{ width: `${done * 100}%` }}
            />
          </div>
          {revealMark !== null && (
            <div
              className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-white"
              style={{ left: `${((pos + revealMark) / n) * 100}%` }}
            />
          )}
        </>
      )}
      {hover && (
        <div
          className="bg-surface-2 border-border text-text pointer-events-none absolute bottom-full mb-1.5 -translate-x-1/2 rounded-[3px] border px-1.5 py-0.5 text-[11px] whitespace-nowrap tabular-nums"
          style={{ left: `${hover.x * 100}%` }}
        >
          {t('slideshow.position', { pos: hover.seg + 1, total: n })}
        </div>
      )}
    </div>
  )
}

function HeaderButton({
  onClick,
  title,
  pressed,
  children,
}: {
  onClick: () => void
  title?: string
  pressed?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={pressed}
      className="bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-3.5 py-1.5 text-[13px] transition-colors"
    >
      {children}
    </button>
  )
}

function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M4 2.5v11l9-5.5z" />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <rect x="3.5" y="2.5" width="3" height="11" rx="0.5" />
      <rect x="9.5" y="2.5" width="3" height="11" rx="0.5" />
    </svg>
  )
}
