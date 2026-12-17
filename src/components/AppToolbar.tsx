import { useState } from 'react'
import { useT } from '@/i18n/useT'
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
  MoonIcon,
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
}

export function AppToolbar(props: AppToolbarProps) {
  const t = useT()
  const [aboutOpen, setAboutOpen] = useState(false)

  const caseItems: MenuEntry[] = [
    { kind: 'item', id: 'add', label: t('sidebar.addCase'), icon: <PlusIcon size={15} />, onSelect: props.onAddCase },
    { kind: 'item', id: 'import', label: t('toolbar.import'), icon: <ImportIcon size={15} />, onSelect: props.onImport },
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

  const counts = props.practiceCounts
  const learnItems: MenuEntry[] = [
    {
      kind: 'item',
      id: 'practice',
      label: t('toolbar.practiceStart'),
      icon: <PracticeIcon size={15} />,
      onSelect: props.onPractice,
    },
    { kind: 'item', id: 'slideshow', label: t('toolbar.slideshow'), icon: <PlayIcon size={15} />, onSelect: props.onSlideshow },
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
      aria-label={t('toolbar.label')}
      className="bg-surface border-border relative z-30 flex shrink-0 items-center gap-1 border-b px-4 py-1.5"
    >
      {/* Wortmarke: Kurzform groß + Auflösung daneben, alles in einer Zeile. */}
      <div className="mr-3 flex items-baseline gap-2.5 whitespace-nowrap">
        <span className="text-accent text-[22px] leading-none font-bold tracking-[0.04em]">
          PA<span className="text-text-muted font-semibold">KS</span>
        </span>
        <span aria-hidden="true" className="border-border hidden h-4 self-center border-l sm:block" />
        <span className="text-text-muted hidden text-[13px] leading-none sm:block">{t('header.subtitle')}</span>
        <BetaBadge />
      </div>

      <SplitButton
        icon={<PlusIcon />}
        label={t('toolbar.addCaseShort')}
        title={t('sidebar.addCase')}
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
        title={counts ? t('practice.sidebarTitle', { due: counts.due, fresh: counts.fresh }) : t('practice.sidebar')}
        onClick={props.onPractice}
        badge={
          counts ? (
            <span className="text-text-muted text-[11px] tabular-nums">
              {t('practice.sidebarCount', { due: counts.due, fresh: counts.fresh })}
            </span>
          ) : undefined
        }
        menuLabel={t('toolbar.learnMenu')}
        items={learnItems}
      />
      <MenuButton icon={<PackageIcon />} label={t('toolbar.packages')} items={packageItems} />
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

      <div className="min-w-0 flex-1" />

      <div className="flex items-center gap-1">
        <StorageMenu showLabel onOpenDataSettings={() => props.onOpenSettings('data')} />
        <FeedbackButton />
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
