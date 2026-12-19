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
import { BetaBadge, BetaDialog, FeedbackButton } from './BetaBadge'
import { LockBadge } from './PlanLock'
import { MenuButton, ToolbarButton, ToolbarDivider, type MenuEntry } from './toolbar/Menu'
import {
  DuplicateIcon,
  PresentationIcon,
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
// Eine Zeile, fest 56 px hoch: links die Wortmarke mit Auflösung (Pflicht zur
// Abgrenzung von gleichnamigen Apps) und Beta-Abzeichen, dann die Gruppen
// Fälle (＋ Fall · Importieren · ▾ Eingang/Duplikate) und Lernen (Üben ·
// Diashow) mit kleiner Überschrift, das Menü Pakete und Rückgängig, jeweils
// durch einen Trennstrich getrennt (auch vor dem rechten Block); rechts
// Sicherung, Feedback, Konto und ⚙. Häufige Befehle stehen direkt da, seltene
// im Menü. Gesperrte Einträge bleiben sichtbar; der Klick öffnet den
// Sperr-Hinweis. Schmale Fenster: Stufen in lib/toolbarLayout.ts, gemessen
// statt an festen Breiten; die Leiste bricht nie um und springt nicht.

export interface AppToolbarProps {
  onAddCase: () => void
  onImport: () => void
  /** Eingang: Anzahl wartender Dateien (null = Eingang nicht aktiv). */
  inboxCount: number | null
  onOpenInbox: () => void
  onFindDuplicates: () => void
  /** Als PowerPoint exportieren (#45). */
  onExportPptx: () => void
  /** Darf der Tarif exportieren? (Sonst Schloss am Eintrag.) */
  canExportPptx: boolean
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

/** Breite der Kinder eines Flex-Containers samt Außenabständen und Lücken; absolut liegende Teile (offene Menüs, Dialoge) zählen nicht. */
function childrenWidth(el: HTMLElement): number {
  const gap = parseFloat(getComputedStyle(el).columnGap) || 0
  let sum = 0
  let n = 0
  for (const child of Array.from(el.children) as HTMLElement[]) {
    const ccs = getComputedStyle(child)
    if (ccs.position === 'absolute' || ccs.position === 'fixed' || ccs.display === 'none') continue
    n++
    sum +=
      child.getBoundingClientRect().width + (parseFloat(ccs.marginLeft) || 0) + (parseFloat(ccs.marginRight) || 0)
  }
  return sum + gap * Math.max(0, n - 1)
}

/**
 * Breite, die der Inhalt der Leiste ohne Schrumpfen bräuchte: linker Bereich
 * (Wortmarke und Gruppen, nach seinem Inhalt gemessen, nicht nach seiner
 * dehnbaren Breite) plus rechter Block, gegenüber der Innenbreite der Leiste.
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
    sum += child.dataset.toolbarFill !== undefined ? childrenWidth(child) : child.getBoundingClientRect().width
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
  const [betaOpen, setBetaOpen] = useState(false)
  const headerRef = useRef<HTMLElement>(null)
  const { snapshot, fileStatus, fileSaveState } = useStore()
  const { plan } = usePlan()
  const locale = useLocale()
  const counts = props.practiceCounts
  const hasDue = counts !== null && counts.due > 0
  // Alles, was die Breite der Knöpfe ändert: dann wird die Stufe neu bestimmt.
  const contentKey = [
    locale,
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

  // ▾ der Gruppe Fälle: nur die selteneren Befehle (Fall und Importieren stehen direkt da).
  const caseItems: MenuEntry[] = []
  if (props.inboxCount !== null && props.inboxCount > 0) {
    caseItems.push(
      {
        kind: 'item',
        id: 'inbox',
        label: t('inbox.sidebar'),
        title: t('inbox.sidebarTitle'),
        icon: <InboxIcon size={15} />,
        badge: <CountBadge>{props.inboxCount}</CountBadge>,
        onSelect: props.onOpenInbox,
      },
      { kind: 'separator', id: 'sep' },
    )
  }
  caseItems.push({
    kind: 'item',
    id: 'duplicates',
    label: t('sidebar.duplicates'),
    icon: <DuplicateIcon size={15} />,
    onSelect: props.onFindDuplicates,
  })
  caseItems.push({
    kind: 'item',
    id: 'pptx-export',
    label: t('pptxExport.menu'),
    icon: <PresentationIcon size={15} />,
    badge: props.canExportPptx ? undefined : <LockBadge feature="pptxExport" />,
    onSelect: props.onExportPptx,
  })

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

  const inbox = props.inboxCount !== null && props.inboxCount > 0 ? props.inboxCount : null
  const practiceTitle = counts
    ? t('practice.sidebarTitle', { due: counts.due, fresh: counts.fresh })
    : t('toolbar.practiceTitle')

  // Schmal: erst Pakete und Rückgängig/Wiederherstellen im Menü „⋯“, dann auch
  // die Gruppen Lernen und Fälle (lib/toolbarLayout.ts).
  const overflowItems: MenuEntry[] = []
  if (layout.casesInOverflow) {
    overflowItems.push(
      {
        kind: 'item',
        id: 'add',
        label: t('toolbar.addCaseShort'),
        title: t('toolbar.addCaseTitle'),
        icon: <PlusIcon size={15} />,
        onSelect: props.onAddCase,
      },
      {
        kind: 'item',
        id: 'import',
        label: t('toolbar.importShort'),
        title: t('toolbar.importTitle'),
        icon: <ImportIcon size={15} />,
        onSelect: props.onImport,
      },
      ...caseItems.map((it) => ({ ...it, id: 'case-' + it.id })),
      { kind: 'separator', id: 'sep-cases' },
    )
  }
  if (layout.learnInOverflow) {
    overflowItems.push(
      {
        kind: 'item',
        id: 'practice',
        label: t('practice.sidebar'),
        title: practiceTitle,
        icon: <DotIcon icon={<PracticeIcon size={15} />} dot={hasDue} />,
        onSelect: props.onPractice,
      },
      {
        kind: 'item',
        id: 'slideshow',
        label: t('toolbar.slideshow'),
        title: t('toolbar.slideshowTitle'),
        icon: <PlayIcon size={15} />,
        onSelect: props.onSlideshow,
      },
      { kind: 'separator', id: 'sep-learn' },
    )
  }
  overflowItems.push(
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
  )
  // Punkt am „⋯“, wenn darin etwas wartet (fällige Karten, Dateien im Eingang).
  const overflowDot = (layout.learnInOverflow && hasDue) || (layout.casesInOverflow && inbox !== null)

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
    ...(layout.showBeta
      ? []
      : [
          {
            kind: 'item' as const,
            id: 'beta',
            label: t('beta.title'),
            title: t('beta.badgeTitle'),
            onSelect: () => setBetaOpen(true),
          },
        ]),
    {
      kind: 'item',
      id: 'about',
      label: t('about.title'),
      icon: <InfoIcon size={15} />,
      onSelect: () => setAboutOpen(true),
    },
  ]

  const secondary = labels && layout.secondaryLabels

  return (
    <header
      ref={headerRef}
      aria-label={t('toolbar.label')}
      className="bg-surface border-border relative z-30 flex h-14 min-w-0 shrink-0 items-end gap-1 border-b px-4 pb-[6px]"
    >
      {/* Linker Bereich: dehnt sich, schrumpft aber nie unter null — so bleibt der
          rechte Block immer am rechten Rand im Fenster. */}
      <div data-toolbar-fill="" className="flex min-w-0 flex-1 items-end gap-1">
        {/* Wortmarke: Kurzform groß + Auflösung daneben, alles in einer Zeile. */}
        <div className="mr-3 flex h-[30px] shrink-0 items-center whitespace-nowrap">
          <div className="flex items-baseline gap-2.5">
            <span className="text-accent-text text-[22px] leading-none font-bold tracking-[0.04em]">
              PA<span className="text-text-muted font-semibold">KS</span>
            </span>
            {layout.showSubtitle && (
              <>
                <span aria-hidden="true" className="border-border h-4 self-center border-l" />
                <span className="text-text-muted text-[13px] leading-none">{t('header.subtitle')}</span>
              </>
            )}
            {layout.showBeta && <BetaBadge />}
          </div>
        </div>

        {!layout.casesInOverflow && (
          <>
            <ToolbarGroup heading={t('toolbar.casesMenu')} showHeading={labels}>
              <ToolbarButton
                icon={<PlusIcon />}
                label={t('toolbar.addCaseShort')}
                showLabel={labels}
                title={t('toolbar.addCaseTitle')}
                onClick={props.onAddCase}
              />
              <ToolbarButton
                icon={<ImportIcon />}
                label={t('toolbar.importShort')}
                showLabel={secondary}
                title={t('toolbar.importTitle')}
                onClick={props.onImport}
                badge={inbox !== null ? <CountBadge title={t('inbox.sidebarTitle')}>{inbox}</CountBadge> : undefined}
              />
              <MenuButton label={t('toolbar.casesMore')} showLabel={false} items={caseItems} />
            </ToolbarGroup>
            <GroupDivider />
          </>
        )}

        {!layout.learnInOverflow && (
          <>
            <ToolbarGroup heading={t('toolbar.learnMenu')} showHeading={labels}>
              {/* „fällig · neu“ nur im Tooltip; solange Karten fällig sind, ein Punkt am Symbol. */}
              <ToolbarButton
                icon={<DotIcon icon={<PracticeIcon />} dot={hasDue} />}
                label={t('practice.sidebar')}
                showLabel={labels}
                title={practiceTitle}
                onClick={props.onPractice}
              />
              <ToolbarButton
                icon={<PlayIcon />}
                label={t('toolbar.slideshow')}
                showLabel={secondary}
                title={t('toolbar.slideshowTitle')}
                onClick={props.onSlideshow}
              />
            </ToolbarGroup>
            <GroupDivider />
          </>
        )}

        {layout.overflow ? (
          <MenuButton
            icon={<DotIcon icon={<MoreIcon />} dot={overflowDot} />}
            label={t('toolbar.more')}
            showLabel={false}
            caret={false}
            items={overflowItems}
          />
        ) : (
          <>
            <MenuButton icon={<PackageIcon />} label={t('toolbar.packages')} showLabel={labels} items={packageItems} />
            <GroupDivider />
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
      </div>

      {/* Rechter Block: immer sichtbar am rechten Rand. Deckend, damit er im
          Notfall (Fenster schmaler als die letzte Stufe) über dem linken Bereich liegt. */}
      <div className="bg-surface relative flex shrink-0 items-center gap-1">
        <ToolbarDivider />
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
      {betaOpen && <BetaDialog onClose={() => setBetaOpen(false)} />}
    </header>
  )
}

/**
 * Gruppe der Leiste: kleine Überschrift über den Knöpfen. Ohne Überschrift
 * (schmales Fenster) bleibt ihr Platz frei, damit die Leiste nicht springt.
 */
function ToolbarGroup({
  heading,
  showHeading,
  children,
}: {
  heading: string
  showHeading: boolean
  children: React.ReactNode
}) {
  return (
    <div role="group" aria-label={heading} className="flex shrink-0 flex-col">
      <span
        aria-hidden="true"
        className={[
          'text-text-muted h-[14px] px-2 text-[10px] leading-[14px] font-semibold tracking-[0.08em] whitespace-nowrap uppercase',
          showHeading ? '' : 'invisible',
        ].join(' ')}
      >
        {heading}
      </span>
      <div className="flex items-center">{children}</div>
    </div>
  )
}

/** Trennstrich zwischen zwei Gruppen, auf Höhe der Knöpfe. */
function GroupDivider() {
  return (
    <div className="flex h-[30px] shrink-0 items-center">
      <ToolbarDivider />
    </div>
  )
}

/** Symbol mit kleinem Punkt oben rechts (z. B. „Karten fällig“). */
function DotIcon({ icon, dot }: { icon: React.ReactNode; dot: boolean }) {
  return (
    <span className="relative inline-flex">
      {icon}
      {dot && (
        <span
          aria-hidden="true"
          className="bg-accent ring-surface absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2"
        />
      )}
    </span>
  )
}

/** Kleiner Zähler (Eingang). */
function CountBadge({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className="bg-accent/15 text-accent-text rounded-full px-1.5 text-[11px] leading-[18px] font-semibold tabular-nums"
    >
      {children}
    </span>
  )
}
