import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { shortcutFor } from '@/lib/shortcuts'
import { saveBackup } from '@/lib/backupActions'
import { useStore } from '@/store/StoreProvider'
import { isAnyModalOpen } from './modalStack'
import { nextToolbarLevel, toolbarLayout } from '@/lib/toolbarLayout'
import { feedbackUrl, openExternal } from '@/lib/legal'
import { useLocale, useT } from '@/i18n/useT'
import { usePlan } from '@/store/planContext'
import { AboutDialog } from './AboutDialog'
import type { Theme } from '@/lib/types'
import type { SettingsTab } from './SettingsModal'
import { StorageMenu } from './toolbar/StorageMenu'
import { AccountMenu } from './toolbar/AccountMenu'
import { BetaBadge, FeedbackButton } from './BetaBadge'
import { LockBadge } from './PlanLock'
import { MenuButton, SplitButton, ToolbarButton, ToolbarDivider, type MenuEntry } from './toolbar/Menu'
import {
  DuplicateIcon,
  GearIcon,
  ImportIcon,
  InboxIcon,
  InfoIcon,
  MessageIcon,
  MoonIcon,
  MoreIcon,
  PackageIcon,
  PlayIcon,
  PlusIcon,
  PracticeIcon,
  RedoIcon,
  ScaleIcon,
  SunIcon,
  UndoIcon,
} from './toolbar/icons'

// =============================================================================
// Symbolleiste (ersetzt die frühere Kopfzeile)
// =============================================================================
// Eine Zeile, wenig Höhe: links die Wortmarke mit Auflösung (Pflicht zur
// Abgrenzung von gleichnamigen Apps) und Beta-Abzeichen, dann die Gruppen
// Fälle · Lernen · Pakete, rechts Sicherung, Feedback, Konto und ⚙. Jede Gruppe ist ein
// geteilter Knopf (häufigster Befehl + ▾) oder ein Menüknopf. Gesperrte
// Einträge bleiben sichtbar; der Klick öffnet den Sperr-Hinweis.
// Schmale Fenster: Stufen in lib/toolbarLayout.ts (Auflösung → Wörter →
// Feedback → Text des Speicherstands → Pakete und Rückgängig ins Menü „⋯“),
// gemessen statt an festen Breiten; die Leiste bricht nie um.

export interface AppToolbarProps {
  onAddCase: () => void
  onImport: () => void
  /** Eingang: Anzahl wartender Dateien (null = Eingang nicht aktiv). */
  inboxCount: number | null
  onOpenInbox: () => void
  onFindDuplicates: () => void
  onPractice: () => void
  /** Heute fällig / neu im aktuellen Set; null = ohne Wiederholungsplan (Tarif). */
  practiceCounts: { due: number; fresh: number } | null
  onSlideshow: () => void
  onInstallPackage: () => void
  onCreatePackage: () => void
  /** Darf der Tarif Pakete erstellen? (Sonst Schloss am Eintrag.) */
  canCreatePackage: boolean
  onManagePackages: () => void
  /** Einstellungen öffnen, optional mit einem bestimmten Tab. */
  onOpenSettings: (tab?: SettingsTab) => void
  theme: Theme
  onToggleTheme: () => void
  canUndo: boolean
  onUndo: () => void
  canRedo: boolean
  onRedo: () => void
  /** Tastenkürzel aktiv? (Nicht bei Dialog, Großansicht, Diashow, Übung.) */
  shortcutsEnabled: boolean
  onFocusSearch: () => void
}

/** Breite der Leiste, laufend gemessen. */
function useWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 1600 : window.innerWidth))
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.getBoundingClientRect().width)
    const ro = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return width
}

/**
 * Breite, die der Inhalt der Leiste ohne Schrumpfen bräuchte: Summe der
 * Kinder samt Außenabständen und Lücken. Absolut liegende Teile (offene Menüs,
 * Dialoge) zählen nicht; der Platzhalter in der Mitte hat keine eigene Breite.
 */
function measureToolbar(el: HTMLElement): { content: number; available: number } {
  const cs = getComputedStyle(el)
  const gap = parseFloat(cs.columnGap) || 0
  let sum = 0
  let n = 0
  for (const child of Array.from(el.children) as HTMLElement[]) {
    const ccs = getComputedStyle(child)
    if (ccs.position === 'absolute' || ccs.position === 'fixed' || ccs.display === 'none') continue
    n++
    if (child.dataset.toolbarSpacer !== undefined) continue
    sum +=
      child.getBoundingClientRect().width + (parseFloat(ccs.marginLeft) || 0) + (parseFloat(ccs.marginRight) || 0)
  }
  const available = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0)
  return { content: sum + gap * Math.max(0, n - 1), available }
}

/**
 * Stufe der Leiste (lib/toolbarLayout.ts): bei jeder Änderung von Breite oder
 * Inhalt ab Stufe 0 neu, dann vor dem Zeichnen so lange eine Stufe weiter, bis
 * der Inhalt passt. Kein Flackern, weil alles im Layout-Effekt passiert.
 */
function useToolbarLevel(ref: React.RefObject<HTMLElement | null>, contentKey: string): number {
  const width = useWidth(ref)
  const key = `${Math.round(width)}|${contentKey}`
  const [fit, setFit] = useState({ key: '', level: 0 })
  const level = fit.key === key ? fit.level : 0
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { content, available } = measureToolbar(el)
    const next = nextToolbarLevel(level, content, available)
    if (next !== level || fit.key !== key) setFit({ key, level: next })
  }, [ref, level, fit.key, key])
  return level
}

export function AppToolbar(props: AppToolbarProps) {
  const t = useT()
  const [aboutOpen, setAboutOpen] = useState(false)
  const headerRef = useRef<HTMLElement>(null)
  const { snapshot, fileStatus, fileSaveState } = useStore()
  const { plan } = usePlan()
  const locale = useLocale()
  const counts = props.practiceCounts
  // Alles, was die Breite der Knöpfe ändert: dann wird die Stufe neu bestimmt.
  const contentKey = [
    locale,
    counts ? `${counts.due}/${counts.fresh}` : '-',
    props.inboxCount ?? '-',
    fileStatus,
    fileSaveState,
    plan.hasAccount,
    plan.loggedIn,
    plan.tierKey,
  ].join('|')
  const layout = toolbarLayout(useToolbarLevel(headerRef, contentKey))
  const labels = layout.groupLabels
  const feedback = feedbackUrl()

  // Tastenkürzel (lib/shortcuts.ts). Einzeltasten nur ohne offenes Overlay
  // und nicht in Eingabefeldern; Strg+S fängt immer das „Seite speichern“ des
  // Browsers ab und sichert, solange kein Dialog offen ist.
  const handlers = {
    addCase: props.onAddCase,
    import: props.onImport,
    practice: props.onPractice,
    slideshow: props.onSlideshow,
    search: props.onFocusSearch,
    saveBackup: () => {
      if (snapshot && !isAnyModalOpen()) void saveBackup(snapshot)
    },
  }
  const handlersRef = useRef(handlers)
  useEffect(() => {
    handlersRef.current = handlers
  })
  const enabled = props.shortcutsEnabled
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = shortcutFor(e)
      if (!action) return
      if (action === 'saveBackup') {
        e.preventDefault()
        if (!e.repeat) handlersRef.current.saveBackup()
        return
      }
      if (!enabled || e.repeat || isAnyModalOpen()) return
      const el = document.activeElement as HTMLElement | null
      if (
        el &&
        (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
      )
        return
      e.preventDefault()
      handlersRef.current[action]()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [enabled])

  const caseItems: MenuEntry[] = [
    { kind: 'item', id: 'add', label: t('sidebar.addCase'), icon: <PlusIcon size={15} />, shortcut: 'N', onSelect: props.onAddCase },
    { kind: 'item', id: 'import', label: t('toolbar.import'), icon: <ImportIcon size={15} />, shortcut: 'I', onSelect: props.onImport },
  ]
  if (props.inboxCount !== null && props.inboxCount > 0) {
    caseItems.push({
      kind: 'item',
      id: 'inbox',
      label: t('inbox.sidebar'),
      title: t('inbox.sidebarTitle'),
      icon: <InboxIcon size={15} />,
      badge: <CountBadge>{props.inboxCount}</CountBadge>,
      onSelect: props.onOpenInbox,
    })
  }
  caseItems.push(
    { kind: 'separator', id: 'sep' },
    {
      kind: 'item',
      id: 'duplicates',
      label: t('sidebar.duplicates'),
      icon: <DuplicateIcon size={15} />,
      onSelect: props.onFindDuplicates,
    },
  )

  const learnItems: MenuEntry[] = [
    {
      kind: 'item',
      id: 'practice',
      label: t('toolbar.practiceStart'),
      icon: <PracticeIcon size={15} />,
      shortcut: 'U',
      onSelect: props.onPractice,
    },
    { kind: 'item', id: 'slideshow', label: t('toolbar.slideshow'), icon: <PlayIcon size={15} />, shortcut: 'D', onSelect: props.onSlideshow },
  ]

  const packageItems: MenuEntry[] = [
    {
      kind: 'item',
      id: 'install',
      label: t('package.sidebarInstall'),
      icon: <PackageIcon size={15} />,
      onSelect: props.onInstallPackage,
    },
    {
      kind: 'item',
      id: 'create',
      label: t('package.sidebarCreate'),
      icon: <PackageIcon size={15} />,
      badge: props.canCreatePackage ? undefined : <LockBadge feature="packageCreate" />,
      onSelect: props.onCreatePackage,
    },
    { kind: 'separator', id: 'sep' },
    {
      kind: 'item',
      id: 'manage',
      label: t('toolbar.packagesManage'),
      onSelect: props.onManagePackages,
    },
  ]

  // Schmal: Pakete und Rückgängig/Wiederherstellen im Menü „⋯“.
  const overflowItems: MenuEntry[] = [
    {
      kind: 'item',
      id: 'undo',
      label: t('grid.undo'),
      icon: <UndoIcon size={15} />,
      disabled: !props.canUndo,
      onSelect: props.onUndo,
    },
    {
      kind: 'item',
      id: 'redo',
      label: t('grid.redo'),
      icon: <RedoIcon size={15} />,
      disabled: !props.canRedo,
      onSelect: props.onRedo,
    },
    { kind: 'separator', id: 'sep-packages' },
    ...packageItems.map((it) => ({ ...it, id: 'pkg-' + it.id })),
  ]

  const settingsItems: MenuEntry[] = [
    {
      kind: 'item',
      id: 'settings',
      label: t('toolbar.settings'),
      title: t('sidebar.settingsTitle'),
      icon: <GearIcon size={15} />,
      onSelect: () => props.onOpenSettings(),
    },
    {
      kind: 'item',
      id: 'theme',
      label: props.theme === 'dark' ? t('sidebar.toLight') : t('sidebar.toDark'),
      icon: props.theme === 'dark' ? <SunIcon size={15} /> : <MoonIcon size={15} />,
      onSelect: props.onToggleTheme,
    },
    { kind: 'separator', id: 'sep' },
    ...(feedback && !layout.feedbackInline
      ? [
          {
            kind: 'item' as const,
            id: 'feedback',
            label: t('beta.feedback'),
            title: t('beta.feedbackTitle'),
            icon: <MessageIcon size={15} />,
            onSelect: () => openExternal(feedback),
          },
        ]
      : []),
    {
      kind: 'item',
      id: 'legal',
      label: t('toolbar.legal'),
      icon: <ScaleIcon size={15} />,
      onSelect: () => props.onOpenSettings('legal'),
    },
    {
      kind: 'item',
      id: 'about',
      label: t('about.title'),
      icon: <InfoIcon size={15} />,
      onSelect: () => setAboutOpen(true),
    },
  ]

  return (
    <header
      ref={headerRef}
      aria-label={t('toolbar.label')}
      className="bg-surface border-border relative z-30 flex shrink-0 items-center gap-1 border-b px-4 py-1.5"
    >
      {/* Wortmarke: Kurzform groß + Auflösung daneben, alles in einer Zeile. */}
      <div className="mr-3 flex items-baseline gap-2.5 whitespace-nowrap">
        <span className="text-accent text-[22px] leading-none font-bold tracking-[0.04em]">
          PA<span className="text-text-muted font-semibold">KS</span>
        </span>
        {layout.showSubtitle && (
          <>
            <span aria-hidden="true" className="border-border h-4 self-center border-l" />
            <span className="text-text-muted text-[13px] leading-none">{t('header.subtitle')}</span>
          </>
        )}
        <BetaBadge />
      </div>

      <SplitButton
        icon={<PlusIcon />}
        label={t('toolbar.addCaseShort')}
        showLabel={labels}
        title={t('toolbar.addCaseTitle')}
        onClick={props.onAddCase}
        badge={
          props.inboxCount !== null && props.inboxCount > 0 ? (
            <CountBadge title={t('inbox.sidebarTitle')}>{props.inboxCount}</CountBadge>
          ) : undefined
        }
        menuLabel={t('toolbar.casesMenu')}
        items={caseItems}
      />
      <SplitButton
        icon={<PracticeIcon />}
        label={t('practice.sidebar')}
        showLabel={labels}
        title={counts ? t('practice.sidebarTitle', { due: counts.due, fresh: counts.fresh }) : t('toolbar.practiceTitle')}
        onClick={props.onPractice}
        badge={
          counts ? (
            <span className="text-text-muted text-[11px] tabular-nums">
              {t(labels ? 'practice.sidebarCount' : 'toolbar.practiceCountShort', {
                due: counts.due,
                fresh: counts.fresh,
              })}
            </span>
          ) : undefined
        }
        menuLabel={t('toolbar.learnMenu')}
        items={learnItems}
      />
      {layout.overflow ? (
        <MenuButton
          icon={<MoreIcon />}
          label={t('toolbar.more')}
          showLabel={false}
          caret={false}
          items={overflowItems}
        />
      ) : (
        <>
          <MenuButton icon={<PackageIcon />} label={t('toolbar.packages')} showLabel={labels} items={packageItems} />
          <ToolbarDivider />
          <ToolbarButton
            icon={<UndoIcon />}
            label={t('grid.undo')}
            showLabel={false}
            title={props.canUndo ? t('grid.undoTitle') : t('grid.undoNothing')}
            disabled={!props.canUndo}
            onClick={props.onUndo}
          />
          <ToolbarButton
            icon={<RedoIcon />}
            label={t('grid.redo')}
            showLabel={false}
            title={props.canRedo ? t('grid.redoTitle') : t('grid.redoNothing')}
            disabled={!props.canRedo}
            onClick={props.onRedo}
          />
        </>
      )}

      <div data-toolbar-spacer="" className="min-w-0 flex-1" />

      <div className="flex items-center gap-1">
        <StorageMenu
          showLabel={layout.storageLabel}
          saveShortcut={t('toolbar.saveShortcut')}
          onOpenDataSettings={() => props.onOpenSettings('data')}
        />
        {layout.feedbackInline && <FeedbackButton />}
        <AccountMenu onOpenAccount={() => props.onOpenSettings('account')} />
        <MenuButton
          icon={<GearIcon />}
          label={t('sidebar.settings')}
          showLabel={false}
          caret={false}
          items={settingsItems}
          align="right"
        />
      </div>

      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
    </header>
  )
}

/** Kleiner Zähler (Eingang). */
function CountBadge({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className="bg-accent/15 text-accent rounded-full px-1.5 text-[11px] leading-[18px] font-semibold tabular-nums"
    >
      {children}
    </span>
  )
}
