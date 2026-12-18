import { useEffect, useRef, useState } from 'react'
import type { Case, FieldDef, Settings, SlideshowOrder, TagGroup } from '@/lib/types'
import { filledVisibleFields } from '@/lib/fields'
import { FieldsPanel } from './FieldTexts'
import { caseChips } from '@/lib/tags'
import { coverHash, coverSliceIndex, isStack, sliceCount } from '@/lib/caseMedia'
import { useMediaUrl } from '@/hooks/useMediaUrl'
import { useStackUrls } from '@/hooks/useStackUrls'
import { WheelStepper, applySliceNav, stackKey } from '@/lib/stack/navigation'
import { StackTools } from './StackTools'
import { TagChip } from './TagChip'
import { useT } from '@/i18n/useT'
import { SurfaceThemeContext } from '@/hooks/useReadableText'

/**
 * Diashow — zentraler Lern-Modus, eigener Vollbild-Modus (baut auf der Optik der
 * Lightbox auf). Läuft über das beim Öffnen eingefrorene, bild-only Set des
 * aktuell gefilterten/sortierten Bestands.
 *
 * Zwei unabhängige Sichtbarkeits-Begriffe halten den „Aufdecken"-Mechanismus
 * sauber:
 *  - metaMode ('visible' | 'hidden'): persistente Wahl für die ganze Show.
 *  - revealed: transient pro Bild, nur in 'hidden' relevant; wird bei jeder
 *    Navigation zurückgesetzt (nächstes Bild ist wieder verborgen).
 *
 * Space-Regel (eindeutig nach Zustand): ist gerade etwas zu enthüllen
 * (hidden & !revealed) → aufdecken + Auto pausieren; sonst → Play/Pause.
 *
 * Stapel (#41): gezeigt wird die erste Serie. ↑/↓ (Pos1/Ende) blättern die
 * Schichten, das Mausrad nur mit „Stapel durchblättern“ (S). Die übrige
 * Stapel-Bedienung kommt mit der Überarbeitung der Diashow (#36).
 */
/**
 * Vollbild-Ansicht: immer dunkel (CSS-Klasse theme-dark am Wurzelelement), auch
 * im hellen Design; Kinder rechnen lesbare Schriftfarben deshalb für Dunkel.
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
  updateSettings,
  onClose,
}: {
  cases: Case[]
  tagGroups: TagGroup[]
  fieldDefs: FieldDef[]
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
  onClose: () => void
}) {
  const t = useT()
  const n = cases.length

  // Persistierte Modus-Wahl liegt in den Settings; Änderungen schreiben direkt
  // durch (gemerkt fürs nächste Mal).
  const orderMode = settings.slideshowOrder
  const metaMode: 'visible' | 'hidden' = settings.slideshowReveal === 'twoPhase'
    ? 'hidden'
    : 'visible'
  const intervalSec = settings.slideshowIntervalSec
  const autoDrill = settings.slideshowRevealAt !== 'manual'

  // order = Permutation der Indizes (grid = Identität, shuffle = Mischung). pos =
  // Position darin. So gilt „jeder Fall einmal vor Wiederholung" automatisch.
  const [order, setOrder] = useState<number[]>(() => buildOrder(orderMode, n))
  const [pos, setPos] = useState(0)
  const [revealed, setRevealed] = useState(false)
  // Immer pausiert starten (auch nach einem früheren Auto-Lauf + Esc): die Show
  // soll beim Öffnen nie mitten im Lauf sein.
  const [playing, setPlaying] = useState(settings.slideshowAuto)
  // true, sobald das Set einmal komplett durchgesehen ist (Ende erreicht) →
  // anhalten statt endlos loopen.
  const [finished, setFinished] = useState(false)
  const [notesOpen, setNotesOpen] = useState(settings.notesExpandedByDefault)

  const rootRef = useRef<HTMLDivElement>(null)
  const wheelLockRef = useRef(0)

  // Reihenfolge-Modus (oder Set-Größe) gewechselt → Permutation neu bauen und an
  // den Anfang springen (Bild wieder verborgen, Durchlauf zurückgesetzt).
  useEffect(() => {
    setOrder(buildOrder(orderMode, n))
    setPos(0)
    setRevealed(false)
    setFinished(false)
  }, [orderMode, n])

  const caseIndex = order[pos] ?? 0
  const current: Case | undefined = cases[caseIndex]
  const metaShown = metaMode === 'visible' || revealed

  // Schicht des Stapels (erste Serie); beim Fallwechsel auf die Vorschau-Schicht.
  const stackItem = current && isStack(current.items[0]) ? current.items[0] : undefined
  const [slice, setSlice] = useState(() => coverSliceIndex(stackItem))
  const [sliceCaseId, setSliceCaseId] = useState(current?.id)
  if (current?.id !== sliceCaseId) {
    setSliceCaseId(current?.id)
    setSlice(coverSliceIndex(stackItem))
  }
  const stackWheel = settings.stackScroll
  const wheelStepper = useRef(new WheelStepper())
  const anyStack = cases.some((c) => isStack(c.items[0]))

  // ── Navigation ────────────────────────────────────────────────────────────
  // Weiter: nächste Position. Am Ende des Durchlaufs NICHT loopen, sondern
  // anhalten (finished) — bei Shuffle gilt das nach einem vollständigen Durchlauf.
  const advance = () => {
    setRevealed(false)
    if (pos + 1 < order.length) {
      setPos(pos + 1)
    } else {
      setPlaying(false)
      setFinished(true)
    }
  }
  const back = () => {
    if (pos === 0) return
    setRevealed(false)
    setFinished(false)
    setPos(pos - 1)
  }

  // Von vorn beginnen (nach „fertig" oder per Knopf): bei Shuffle frisch mischen.
  const restart = () => {
    setOrder(buildOrder(orderMode, n))
    setPos(0)
    setRevealed(false)
    setFinished(false)
  }

  // Manuelle Navigation pausiert den Auto-Modus (lokal).
  const navManual = (dir: 1 | -1) => {
    setPlaying(false)
    if (dir === 1) advance()
    else back()
  }

  const reveal = () => setRevealed(true)

  // Explizites Play/Pause. Ist die Show fertig, beginnt Play von vorn.
  const togglePlay = () => {
    if (finished) {
      restart()
      setPlaying(true)
      return
    }
    setPlaying(!playing)
  }

  // ── Auto-Timer ──────────────────────────────────────────────────────────────
  // tickRef trägt stets die frische Logik; das Intervall wird nur bei
  // playing/intervalSec neu gesetzt (nicht bei jedem pos-Wechsel).
  const tickRef = useRef<() => void>(() => {})
  tickRef.current = () => {
    // Aufdeck-Drill: in 'hidden' erst auflösen, beim nächsten Tick weiter.
    if (autoDrill && metaMode === 'hidden' && !revealed) {
      setRevealed(true)
    } else {
      advance()
    }
  }
  useEffect(() => {
    if (!playing) return
    const ms = intervalSec * 1000
    const id = setInterval(() => tickRef.current(), ms)
    return () => clearInterval(id)
  }, [playing, intervalSec])

  // ── Tastatur ────────────────────────────────────────────────────────────────
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {})
  keyRef.current = (e: KeyboardEvent) => {
    // Leertaste IMMER zuerst und bedingungslos abfangen: preventDefault am
    // document (Bubble-Phase) unterbindet die native Aktion JEDES fokussierten
    // Bedienelements — also auch das Öffnen des Intervall-Dropdowns oder ein
    // erneutes Auslösen des zuletzt geklickten Knopfes. Damit steuert Space immer
    // die Diashow, egal worauf der Fokus liegt.
    if (e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space') {
      e.preventDefault()
      // Die eine Regel: gibt es etwas aufzudecken → aufdecken + pausieren;
      // sonst Play/Pause.
      if (metaMode === 'hidden' && !revealed) {
        reveal()
        setPlaying(false)
      } else {
        togglePlay()
      }
      return
    }
    if (e.key === 'Escape') {
      onClose()
      return
    }
    // Übrige Tasten (Pfeile, h): in einem fokussierten Formularfeld (Intervall-
    // Select) die nativen Tasten lassen.
    const el = document.activeElement
    if (
      el &&
      (el.tagName === 'SELECT' ||
        el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA')
    ) {
      return
    }
    const nav = stackKey(e)
    if (nav && nav.kind !== 'series' && stackItem) {
      e.preventDefault()
      setSlice((s) => applySliceNav(nav, s, sliceCount(stackItem)))
      return
    }
    if ((e.key === 's' || e.key === 'S') && anyStack && !e.ctrlKey && !e.metaKey && !e.altKey) {
      updateSettings({ stackScroll: !stackWheel })
      return
    }
    if (e.key === 'ArrowLeft') {
      navManual(-1)
    } else if (e.key === 'ArrowRight') {
      navManual(1)
    } else if (e.key === 'h' || e.key === 'H') {
      toggleMeta()
    }
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => keyRef.current(e)
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [])

  // ── Mausrad (wie Lightbox: blanker Wheel blättert, mit Cooldown) ────────────
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return
      const target = e.target as HTMLElement
      if (target.closest('[data-scrollable]')) return
      if (stackItem && stackWheel) {
        e.preventDefault()
        const steps = wheelStepper.current.push(e.deltaY, e.deltaMode)
        const count = sliceCount(stackItem)
        if (steps !== 0) setSlice((s) => Math.min(count - 1, Math.max(0, s + steps)))
        return
      }
      if (Math.abs(e.deltaY) < 1) return
      e.preventDefault()
      const now = Date.now()
      if (now < wheelLockRef.current) return
      wheelLockRef.current = now + 250
      navManual(e.deltaY > 0 ? 1 : -1)
    }
    root.addEventListener('wheel', onWheel, { passive: false })
    return () => root.removeEventListener('wheel', onWheel)
  })

  const toggleMeta = () => {
    const nextHidden = metaMode === 'visible'
    updateSettings({ slideshowReveal: nextHidden ? 'twoPhase' : 'immediate' })
    // Beim Wechsel in 'hidden' das aktuelle Bild wieder verbergen.
    if (nextHidden) setRevealed(false)
  }

  if (!current) return null

  const chips = metaShown ? caseChips(current, tagGroups) : []
  const fieldEntries = metaShown ? filledVisibleFields(current, fieldDefs) : []
  const hasNotes = fieldEntries.length > 0
  const concealed = metaMode === 'hidden' && !revealed

  return (
    <div
      ref={rootRef}
      onMouseDown={(e) => {
        // Diashow-Chrome (Knöpfe) soll keinen Fokus fangen, damit Leertaste/Pfeile
        // global bei der Diashow bleiben und nicht versehentlich den zuletzt
        // geklickten Knopf erneut auslösen. Klicks feuern trotzdem; Textauswahl in
        // den Notizen (kein <button>) bleibt unberührt.
        const target = e.target as HTMLElement
        if (target.closest('button')) e.preventDefault()
      }}
      className="theme-dark fixed inset-0 z-50 flex flex-col bg-black"
    >
      {/* Kopfzeile: Fortschritt links, Titel mittig (nur wenn Metadaten gezeigt),
          Schließen rechts. */}
      <div className="flex shrink-0 items-center gap-3 px-5 py-3.5">
        <span className="text-text-muted flex-1 text-xs tabular-nums">
          {pos + 1} / {n}
        </span>
        <h2 className="max-w-[55%] flex-1 text-center text-lg font-semibold break-words whitespace-normal text-white">
          {metaShown ? current.title || t('viewer.untitled') : ''}
        </h2>
        <div className="flex flex-1 items-center justify-end gap-3">
          {anyStack && (
            <StackTools
              wheel={{ on: stackWheel, onToggle: () => updateSettings({ stackScroll: !stackWheel }) }}
            />
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t('slideshow.closeLabel')}
            title={t('slideshow.closeTitle')}
            className="text-text-muted hover:text-text shrink-0 px-1.5 text-2xl leading-none"
          >
            ×
          </button>
        </div>
      </div>

      {/* Bildbereich mit Navigationspfeilen. Im verborgenen Zustand deckt ein
          Klick auf das Bild auf (aktiver Abruf: erst überlegen, dann auflösen). */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-16">
        <NavArrow side="left" onClick={() => navManual(-1)} />

        <button
          type="button"
          onClick={concealed ? reveal : undefined}
          aria-label={concealed ? t('slideshow.revealLabel') : undefined}
          className={[
            'flex h-full w-full items-center justify-center',
            concealed ? 'cursor-pointer' : 'cursor-default',
          ].join(' ')}
        >
          {stackItem ? (
            <SlideStack
              hashes={stackItem.slices.map((s) => s.media)}
              slice={Math.min(slice, stackItem.slices.length - 1)}
              alt={metaShown ? current.title : t('slideshow.imageAlt')}
            />
          ) : (
            <SlideImage
              hash={coverHash(current)}
              alt={metaShown ? current.title : t('slideshow.imageAlt')}
            />
          )}
        </button>
        {stackItem && (
          <span className="pointer-events-none absolute top-3 right-20 rounded bg-black/60 px-2 py-0.5 text-[12px] text-white tabular-nums">
            {t('stack.counter', { n: Math.min(slice, stackItem.slices.length - 1) + 1, total: stackItem.slices.length })}
          </span>
        )}

        <NavArrow side="right" onClick={() => navManual(1)} />

        {/* Aufdecken gehört zur Bild-Ebene und liegt ABSOLUT über dem Bild —
            erscheint/verschwindet ohne die Bedienleiste zu verschieben. */}
        {concealed && !finished && (
          <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={reveal}
              className="bg-accent border-accent hover:bg-accent-hover pointer-events-auto rounded-[var(--radius-card)] border px-4 py-1.5 text-[13px] font-medium text-white shadow-lg transition-colors"
            >
              {t('slideshow.reveal')}
            </button>
            <span className="text-text-muted text-[12px]">
              {t('slideshow.revealHint')}
            </span>
          </div>
        )}

        {/* „Fertig"-Hinweis am Ende des Sets — dezent, mit Neustart/Beenden. */}
        {finished && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/70">
            <div className="text-center">
              <div className="text-lg font-semibold text-white">{t('slideshow.finished')}</div>
              <div className="text-text-muted mt-1 text-[13px]">
                {t(n === 1 ? 'slideshow.endOne' : 'slideshow.endOther', { count: n })}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={restart}
                className="bg-accent border-accent hover:bg-accent-hover rounded-[var(--radius-card)] border px-3.5 py-1.5 text-[13px] font-medium text-white transition-colors"
              >
                {t('slideshow.restart')}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-3.5 py-1.5 text-[13px] transition-colors"
              >
                {t('slideshow.end')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Metadaten (nur wenn gezeigt): Chips + aufklappbare Notizen — wie Lightbox. */}
      {metaShown && (chips.length > 0 || hasNotes) && (
        <div className="mx-auto w-full max-w-[1000px] shrink-0 px-5 pb-2">
          {chips.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 py-2">
              {chips.map((chip, i) => (
                <TagChip key={i} chip={chip} />
              ))}
            </div>
          )}
          <FieldsPanel
            entries={fieldEntries}
            open={notesOpen}
            onToggle={() => setNotesOpen((v) => !v)}
            maxHeightClass="max-h-[24vh]"
          />
        </div>
      )}

      <ControlBar
        playing={playing}
        onTogglePlay={togglePlay}
        intervalSec={intervalSec}
        onIntervalChange={(s) => updateSettings({ slideshowIntervalSec: s })}
        orderMode={orderMode}
        onOrderChange={(o) => updateSettings({ slideshowOrder: o })}
        metaHidden={metaMode === 'hidden'}
        onToggleMeta={toggleMeta}
        autoDrill={autoDrill}
        onAutoDrillChange={(d) => updateSettings({ slideshowRevealAt: d ? 0.5 : 'manual' })}
      />
    </div>
  )
}

/** Untere Bedienleiste: die drei Optionen + Play/Pause + Intervall. Das Aufdecken
 *  liegt bewusst NICHT hier, sondern als Overlay auf der Bild-Ebene (kein Sprung). */
function ControlBar({
  playing,
  onTogglePlay,
  intervalSec,
  onIntervalChange,
  orderMode,
  onOrderChange,
  metaHidden,
  onToggleMeta,
  autoDrill,
  onAutoDrillChange,
}: {
  playing: boolean
  onTogglePlay: () => void
  intervalSec: number
  onIntervalChange: (s: number) => void
  orderMode: SlideshowOrder
  onOrderChange: (o: SlideshowOrder) => void
  metaHidden: boolean
  onToggleMeta: () => void
  autoDrill: boolean
  onAutoDrillChange: (d: boolean) => void
}) {
  const t = useT()
  return (
    <div className="border-border/60 bg-surface/80 shrink-0 border-t backdrop-blur">
      <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-center gap-x-5 gap-y-2 px-5 py-2.5 text-[13px]">
        {/* Auto/Manuell + Intervall */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-pressed={playing}
            title={playing ? t('slideshow.pause') : t('slideshow.autoPlay')}
            className="bg-surface-2 border-border text-text hover:border-accent inline-flex h-[30px] w-[30px] items-center justify-center rounded-[var(--radius-card)] border transition-colors"
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <label className="text-text-muted flex items-center gap-1.5">
            <span>{t('slideshow.interval')}</span>
            <select
              value={intervalSec}
              onChange={(e) => {
                onIntervalChange(Number(e.target.value))
                // Fokus nicht am Select kleben lassen — sonst fingen Pfeiltasten
                // dort an, den Wert zu ändern.
                e.currentTarget.blur()
              }}
              className="bg-bg border-border text-text focus:border-accent rounded-[var(--radius-card)] border px-1.5 py-1 outline-none"
            >
              {[...new Set([3, 5, 8, 10, 15, 20, 30, 60, intervalSec])].sort((a, b) => a - b).map((s) => (
                <option key={s} value={s}>
                  {t('slideshow.intervalOption', { n: s })}
                </option>
              ))}
            </select>
          </label>
        </div>

        <Divider />

        {/* Reihenfolge */}
        <Segmented
          label={t('slideshow.order')}
          value={orderMode}
          onChange={onOrderChange}
          options={[
            { value: 'grid', label: t('slideshow.orderGrid') },
            { value: 'shuffle', label: t('slideshow.orderShuffle') },
          ]}
        />

        <Divider />

        {/* Metadaten */}
        <Segmented
          label={t('slideshow.meta')}
          value={metaHidden ? 'hidden' : 'visible'}
          onChange={(v) => {
            if ((v === 'hidden') !== metaHidden) onToggleMeta()
          }}
          options={[
            { value: 'visible', label: t('slideshow.metaVisible') },
            { value: 'hidden', label: t('slideshow.metaHidden') },
          ]}
        />

        {/* Auto-Verhalten nur relevant bei verborgenen Metadaten */}
        {metaHidden && (
          <>
            <Divider />
            <Segmented
              label={t('slideshow.auto')}
              value={autoDrill ? 'drill' : 'flip'}
              onChange={(v) => onAutoDrillChange(v === 'drill')}
              options={[
                { value: 'flip', label: t('slideshow.autoFlip') },
                { value: 'drill', label: t('slideshow.autoDrill') },
              ]}
            />
          </>
        )}
      </div>
    </div>
  )
}

function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-text-muted">{label}</span>
      <div className="flex">
        {options.map((opt, i) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            aria-pressed={value === opt.value}
            className={[
              'border px-2.5 py-1 transition-colors',
              i === 0 ? 'rounded-l-[var(--radius-card)]' : 'rounded-r-[var(--radius-card)] border-l-0',
              value === opt.value
                ? 'bg-accent border-accent text-white'
                : 'bg-surface-2 border-border text-text-muted hover:text-text',
            ].join(' ')}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function Divider() {
  return <span aria-hidden="true" className="bg-border hidden h-5 w-px sm:block" />
}

function NavArrow({ side, onClick }: { side: 'left' | 'right'; onClick: () => void }) {
  const t = useT()
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === 'left' ? t('viewer.prevCase') : t('viewer.nextCase')}
      className={[
        'text-text-muted hover:bg-surface-2 hover:text-text absolute top-1/2 z-10 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full text-3xl leading-none transition-colors',
        side === 'left' ? 'left-2' : 'right-2',
      ].join(' ')}
    >
      {side === 'left' ? '‹' : '›'}
    </button>
  )
}

function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <polygon points="6 4 20 12 6 20 6 4" />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  )
}

// ── Reihenfolge-Helfer ────────────────────────────────────────────────────────

/** Identität (grid) oder gemischte Permutation (shuffle) der Indizes 0..n-1. */
function buildOrder(mode: SlideshowOrder, n: number): number[] {
  const ids = Array.from({ length: n }, (_, i) => i)
  return mode === 'shuffle' ? shuffle(ids) : ids
}

/** Fisher-Yates-Mischung (neue Liste). */
function shuffle(input: number[]): number[] {
  const a = [...input]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Aktuelle Schicht eines Stapels (mit Vorladen der Nachbarschichten). */
function SlideStack({ hashes, slice, alt }: { hashes: string[]; slice: number; alt: string }) {
  const url = useStackUrls(hashes, slice)
  if (!url) return null
  return <img src={url} alt={alt} draggable={false} className="max-h-full max-w-full object-contain" />
}

/** Titelbild der aktuellen Folie aus dem Bild-Speicher. */
function SlideImage({ hash, alt }: { hash: string | undefined; alt: string }) {
  const url = useMediaUrl(hash)
  if (!url) return null
  return <img src={url} alt={alt} className="max-h-full max-w-full object-contain" />
}
