import { useRef, useState } from 'react'
import { useCan, useFeatureGate } from '@/store/planContext'
import { LockBadge } from './PlanLock'
import type { FieldDef, PracticeOrder, PracticeRole, Settings, TagGroup } from '@/lib/types'
import { MAX_BOXES, MIN_BOXES, canSetBoxDays, resizeBoxDays } from '@/lib/practice/leitner'
import {
  FIELD_ROWS_DEFAULT,
  FIELD_ROWS_MAX,
  FIELD_ROWS_MIN,
  addField,
  moveField,
  renameField,
  setFieldHidden,
  setFieldMultiline,
  setFieldPlaceholder,
  setFieldPracticeRole,
  setFieldPrivate,
  setFieldRows,
} from '@/lib/fieldOps'
import { NOTES_FIELD_ID, effectivePlaceholder, orderedFields } from '@/lib/fields'
import { useLocale, useT } from '@/i18n/useT'
import type { MessageKey } from '@/i18n/de'
import { practiceRoleOf } from '@/lib/practice/roles'
import type { Snapshot } from '@/lib/persistence/format'
import {
  addGroup,
  addValue,
  moveGroup,
  renameGroup,
  renameValue,
  setGroupColor,
  setGroupRequired,
} from '@/lib/tagGroupOps'
import { confirmDeleteGroup, confirmDeleteValue } from '@/lib/tagGroupActions'
import { confirmEndSync } from '@/lib/fileSyncActions'
import { loadBackup, saveBackup } from '@/lib/backupActions'
import { splitFilename } from '@/lib/image'
import { useStore, type MutationOptions } from '@/store/StoreProvider'
import { Modal, ModalButton } from './Modal'
import { PackageManager } from './PackageManager'
import { AccountSettings } from './AccountSettings'
import { LegalSettings } from './LegalSettings'
import type { PackageInstallIntent } from './PackageInstallDialog'
import { EditableText } from './EditableText'
import { PracticeRepeatSelect } from './PracticeRepeatSelect'
import { DownloadIcon, SyncIcon, SyncOffIcon, UploadIcon } from './StorageIcons'

type Mutate = (fn: (s: Snapshot) => Snapshot, opts?: MutationOptions) => void

const sectionHeadingClass =
  'text-text text-xs font-semibold uppercase tracking-[0.08em]'

/**
 * Einstellungs-Dialog, in Tabs gegliedert. Jeder Tab zeigt seine Abschnitte;
 * alle Änderungen laufen wie bisher über applyMutation bzw. updateSettings.
 */
/** Tabs des Einstellungs-Dialogs (Reihenfolge = Anzeige). */
export type SettingsTab =
  | 'appearance'
  | 'categories'
  | 'fields'
  | 'practice'
  | 'data'
  | 'packages'
  | 'account'
  | 'legal'

const TABS: { key: SettingsTab; label: MessageKey }[] = [
  { key: 'appearance', label: 'settings.tab.appearance' },
  { key: 'categories', label: 'settings.tab.categories' },
  { key: 'fields', label: 'settings.tab.fields' },
  { key: 'practice', label: 'settings.tab.practice' },
  { key: 'data', label: 'settings.tab.data' },
  { key: 'packages', label: 'settings.tab.packages' },
  { key: 'account', label: 'settings.tab.account' },
  { key: 'legal', label: 'settings.tab.legal' },
]

/** Zuletzt gewählter Tab — bleibt für die Sitzung, nicht gespeichert. */
let lastTab: SettingsTab = 'appearance'

export function SettingsModal({
  snapshot,
  tagGroups,
  settings,
  updateSettings,
  applyMutation,
  onInstallPackage,
  onNotify,
  onClose,
  initialTab,
}: {
  snapshot: Snapshot
  tagGroups: TagGroup[]
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
  applyMutation: Mutate
  onInstallPackage: (intent: PackageInstallIntent) => void
  onNotify: (message: string) => void
  onClose: () => void
  /** Mit diesem Tab öffnen (sonst der zuletzt gewählte). */
  initialTab?: SettingsTab
}) {
  const t = useT()
  const [tab, setTabState] = useState<SettingsTab>(initialTab ?? lastTab)
  const setTab = (next: SettingsTab) => {
    lastTab = next
    setTabState(next)
  }
  const tabRefs = useRef(new Map<SettingsTab, HTMLButtonElement>())

  // Pfeiltasten in der Tab-Liste (Muster „Tabs“ der ARIA-Praxis).
  const onTabKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex((x) => x.key === tab)
    let j = -1
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') j = (i + 1) % TABS.length
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') j = (i - 1 + TABS.length) % TABS.length
    else if (e.key === 'Home') j = 0
    else if (e.key === 'End') j = TABS.length - 1
    if (j < 0) return
    e.preventDefault()
    const next = TABS[j].key
    setTab(next)
    tabRefs.current.get(next)?.focus()
  }

  return (
    <Modal
      title={t('settings.title')}
      onClose={onClose}
      maxWidth={820}
      footer={<ModalButton onClick={onClose}>{t('common.close')}</ModalButton>}
    >
      <div className="flex h-[min(72vh,680px)] flex-col sm:flex-row">
        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label={t('settings.title')}
          onKeyDown={onTabKey}
          className="border-border bg-bg flex shrink-0 gap-0.5 overflow-x-auto border-b p-2 sm:w-[184px] sm:flex-col sm:overflow-x-visible sm:overflow-y-auto sm:border-r sm:border-b-0"
        >
          {TABS.map(({ key, label }) => {
            const active = key === tab
            return (
              <button
                key={key}
                ref={(el) => {
                  if (el) tabRefs.current.set(key, el)
                  else tabRefs.current.delete(key)
                }}
                type="button"
                role="tab"
                id={`settings-tab-${key}`}
                aria-selected={active}
                aria-controls="settings-tabpanel"
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(key)}
                className={[
                  'shrink-0 rounded-[var(--radius-card)] px-3 py-1.5 text-left text-[13px] whitespace-nowrap transition-colors',
                  active
                    ? 'bg-surface-2 text-text font-semibold'
                    : 'text-text-muted hover:bg-surface-2 hover:text-text',
                ].join(' ')}
              >
                {t(label)}
              </button>
            )
          })}
        </div>

        <div
          role="tabpanel"
          id="settings-tabpanel"
          aria-labelledby={`settings-tab-${tab}`}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          <div key={tab} className="flex flex-col gap-3 p-5">
            {tab === 'appearance' && (
              <>
                <AppearanceSettings settings={settings} updateSettings={updateSettings} />
                <hr className="border-border my-2" />
                <ViewerSettings settings={settings} updateSettings={updateSettings} />
              </>
            )}

            {tab === 'categories' && (
              <CategorySettings tagGroups={tagGroups} mutate={applyMutation} />
            )}

            {tab === 'fields' && (
              <>
                <FieldSettings fieldDefs={snapshot.fieldDefs} mutate={applyMutation} />
                <hr className="border-border my-2" />
                <FilenameImportSettings settings={settings} updateSettings={updateSettings} />
              </>
            )}

            {tab === 'practice' && (
              <PracticeSettings settings={settings} updateSettings={updateSettings} />
            )}

            {tab === 'data' && (
              <>
                <LiveFileSettings />
                <hr className="border-border my-2" />
                <DataBackupSettings snapshot={snapshot} applyMutation={applyMutation} />
              </>
            )}

            {tab === 'account' && <AccountSettings />}

            {tab === 'legal' && <LegalSettings />}

            {tab === 'packages' && (
              <PackageManager
                snapshot={snapshot}
                applyMutation={applyMutation}
                onInstall={onInstallPackage}
                onNotify={onNotify}
              />
            )}
          </div>
        </div>
      </div>
    </Modal>
  )
}

/**
 * Einstellungs-Ansicht „Tag-Gruppen verwalten". Zweistufig: Gruppen (Name,
 * Farbe, Pflicht, Reihenfolge) und je Gruppe deren Werte. Reihenfolge der
 * Gruppen entspricht der Sidebar-Anordnung. Alle Änderungen laufen über reine
 * Snapshot-Transforms (tagGroupOps) via applyMutation.
 */
function CategorySettings({ tagGroups, mutate }: { tagGroups: TagGroup[]; mutate: Mutate }) {
  const t = useT()
  const ordered = [...tagGroups].sort((a, b) => a.order - b.order)
  return (
    <>
      <h3 className={sectionHeadingClass}>{t('settings.groups.heading')}</h3>
      <p className="text-text-muted text-xs leading-relaxed">{t('settings.groups.intro')}</p>

      {ordered.map((group, i) => (
        <GroupEditor
          key={group.id}
          group={group}
          isFirst={i === 0}
          isLast={i === ordered.length - 1}
          mutate={mutate}
        />
      ))}

      <button
        type="button"
        onClick={() => mutate((s) => addGroup(s, t('settings.groups.newName')))}
        className="border-border text-text-muted hover:border-accent hover:text-text rounded-[var(--radius-card)] border border-dashed px-3 py-2 text-[13px] transition-colors"
      >
        {t('settings.groups.add')}
      </button>
    </>
  )
}

/**
 * Lebende Datendatei (Weg B): die App schreibt jede Änderung fortlaufend in eine
 * vom Nutzer gewählte Datei (auf Platte oder USB-Stick) — zusätzlich zum lokalen
 * IndexedDB-Spiegel (Dual-Write). Die Datei ist die portable „source of truth"
 * und zugleich Backup/Transfer; der Spiegel sichert gegen Datei-Schreibfehler ab.
 *
 * Nur in Chromium (Chrome/Edge) verfügbar. Sonst bleibt Weg A (Export/Import)
 * unten der Weg — diese Sektion zeigt dann nur den Hinweis.
 */
function LiveFileSettings() {
  const {
    fileStatus,
    fileName,
    fileError,
    connectFolder,
    reconnectFile,
    disconnectFile,
    snapshot,
    updateSettings,
  } = useStore()
  const t = useT()
  const inboxAllowed = useCan('inbox')
  const gate = useFeatureGate()
  const endSync = () => confirmEndSync(disconnectFile, t('sync.endConfirm'))

  return (
    <div className="flex flex-col gap-3">
      <h3 className={sectionHeadingClass}>{t('sync.title')}</h3>

      {fileStatus === 'unsupported' ? (
        <p className="text-text-muted text-xs leading-relaxed">{t('sync.settings.unsupported')}</p>
      ) : (
        <>
          <p className="text-text-muted text-xs leading-relaxed">{t('sync.settings.intro')}</p>

          {(fileStatus === 'connected' ||
            fileStatus === 'needs-reconnect' ||
            fileStatus === 'error') && (
            <div className="border-border bg-surface-2 flex items-center gap-2 rounded-[var(--radius-card)] border px-3 py-2 text-[13px]">
              <StatusDot status={fileStatus} />
              <span className="text-text min-w-0 flex-1 truncate">
                {fileName ?? t('sync.folderFallback')}
              </span>
              <span className="text-text-muted shrink-0 text-[12px]">
                {fileStatus === 'connected'
                  ? t('sync.state.connected')
                  : fileStatus === 'needs-reconnect'
                    ? t('sync.state.needsReconnect')
                    : t('sync.state.error')}
              </span>
            </div>
          )}

          {fileStatus === 'error' && fileError && (
            <p className="text-danger text-[12px] leading-relaxed">{fileError}</p>
          )}

          <div className="flex flex-wrap gap-2">
            {fileStatus === 'none' && (
              <ModalButton variant="primary" onClick={() => void connectFolder()}>
                <SyncIcon size={14} />
                {t('sync.chooseFolder')}
              </ModalButton>
            )}
            {(fileStatus === 'needs-reconnect' || fileStatus === 'error') && (
              <ModalButton variant="primary" onClick={() => void reconnectFile()}>
                <SyncIcon size={14} />
                {t('sync.again')}
              </ModalButton>
            )}
            {fileStatus !== 'none' && (
              <ModalButton onClick={endSync}>
                <SyncOffIcon size={14} />
                {t('sync.end')}
              </ModalButton>
            )}
          </div>

          <label className="text-text flex cursor-pointer items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={inboxAllowed && (snapshot?.settings.inboxEnabled ?? true)}
              onChange={(e) => {
                if (gate('inbox')) updateSettings({ inboxEnabled: e.target.checked })
              }}
            />
            {t('inbox.settings.label')}
            {!inboxAllowed && <LockBadge feature="inbox" />}
          </label>
          <p className="text-text-muted -mt-1 text-[11px] leading-relaxed opacity-80">
            {t('inbox.settings.hint')}
          </p>

          <p className="text-text-muted text-[11px] leading-relaxed opacity-80">
            {t('sync.settings.footnote')}
          </p>
        </>
      )}
    </div>
  )
}

/** Farbpunkt zum Datei-Status (grün verbunden, gelb getrennt, rot Fehler). */
function StatusDot({ status }: { status: 'connected' | 'needs-reconnect' | 'error' }) {
  const color =
    status === 'connected'
      ? '#3fb950'
      : status === 'needs-reconnect'
        ? '#d29922'
        : '#f85149'
  return (
    <span
      aria-hidden="true"
      className="inline-block h-2 w-2 shrink-0 rounded-full"
      style={{ background: color }}
    />
  )
}

/**
 * Daten & Sicherung (Weg A): ZIP-Sicherung (paks.json + media/) speichern und
 * laden. Die Daten liegen sonst nur im
 * Browser-Speicher (IndexedDB) und sind durch „Browserdaten löschen" gefährdet
 * — der Export ist die vom Nutzer kontrollierte, sicherbare Datei. Import
 * ersetzt den aktuellen Stand (Restore-Semantik) nach Rückfrage.
 */
function DataBackupSettings({
  snapshot,
  applyMutation,
}: {
  snapshot: Snapshot
  applyMutation: Mutate
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const caseCount = snapshot.cases.length
  const t = useT()
  const [busy, setBusy] = useState(false)

  async function run(task: () => Promise<unknown>) {
    setBusy(true)
    try {
      await task()
    } finally {
      setBusy(false)
    }
  }

  function handleImportFile(file: File | undefined) {
    if (!file) return
    void run(() =>
      loadBackup(file, snapshot, (imported) =>
        applyMutation(() => imported, { replaceAll: true, fullUndo: true, label: t('backup.loaded') }),
      ),
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className={sectionHeadingClass}>{t('backup.title')}</h3>
      <p className="text-text-muted text-xs leading-relaxed">{t('backup.intro')}</p>

      <div className="flex flex-wrap gap-2">
        <ModalButton
          variant="primary"
          disabled={busy}
          onClick={() => void run(() => saveBackup(snapshot))}
        >
          <DownloadIcon size={14} />
          {busy
            ? t('backup.saving')
            : t(caseCount === 1 ? 'backup.saveCasesOne' : 'backup.saveCasesOther', {
                count: caseCount,
              })}
        </ModalButton>
        <ModalButton disabled={busy} onClick={() => fileRef.current?.click()}>
          <UploadIcon size={14} />
          {t('backup.load')}
        </ModalButton>
        <input
          ref={fileRef}
          type="file"
          accept="application/zip,.zip"
          className="hidden"
          onChange={(e) => {
            handleImportFile(e.target.files?.[0])
            // Zurücksetzen, damit dieselbe Datei erneut gewählt werden kann.
            e.target.value = ''
          }}
        />
      </div>
      <p className="text-text-muted text-[11px] leading-relaxed opacity-80">
        {t('backup.footnote')}
      </p>
    </div>
  )
}

/**
 * Darstellung: Farbschema (Hell/Dunkel). Derselbe Schalter wie der
 * Schnellumschalter unten in der Sidebar — beide schreiben theme via
 * updateSettings, hier nur als beschrifteter Zugang in den Einstellungen.
 */
function AppearanceSettings({
  settings,
  updateSettings,
}: {
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
}) {
  const t = useT()
  return (
    <div className="flex flex-col gap-3">
      <h3 className={sectionHeadingClass}>{t('settings.appearance.heading')}</h3>
      <div className="flex items-center gap-3">
        <span className="text-text text-[13px]">{t('settings.appearance.colorScheme')}</span>
        <div className="flex">
          <ThemeSegButton
            active={settings.theme === 'dark'}
            onClick={() => updateSettings({ theme: 'dark' })}
            rounded="left"
          >
            {t('settings.appearance.dark')}
          </ThemeSegButton>
          <ThemeSegButton
            active={settings.theme === 'light'}
            onClick={() => updateSettings({ theme: 'light' })}
            rounded="right"
          >
            {t('settings.appearance.light')}
          </ThemeSegButton>
        </div>
      </div>
    </div>
  )
}

function ThemeSegButton({
  active,
  onClick,
  rounded,
  children,
}: {
  active: boolean
  onClick: () => void
  rounded: 'left' | 'right'
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={[
        'border-border border px-3 py-1 text-[13px] transition-colors',
        rounded === 'left'
          ? 'rounded-l-[var(--radius-card)]'
          : 'rounded-r-[var(--radius-card)] border-l-0',
        active
          ? 'bg-accent border-accent text-white'
          : 'bg-surface-2 text-text-muted hover:text-text',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

/** Einstellungen zur Vollbild-Ansicht (Lightbox). */
function ViewerSettings({
  settings,
  updateSettings,
}: {
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
}) {
  const t = useT()
  return (
    <div className="flex flex-col gap-3">
      <h3 className={sectionHeadingClass}>{t('settings.viewer.heading')}</h3>
      <p className="text-text-muted text-xs leading-relaxed">{t('settings.viewer.intro')}</p>
      <label className="text-text flex cursor-pointer items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          checked={settings.notesExpandedByDefault}
          onChange={(e) => updateSettings({ notesExpandedByDefault: e.target.checked })}
        />
        {t('settings.viewer.fieldsExpanded')}
      </label>
    </div>
  )
}

/**
 * Einstellungen zum Aufteilen langer Dateinamen beim Import. Schalter +
 * frei wählbares Trennzeichen, plus Live-Vorschau, die sofort zeigt, wie ein
 * Beispiel-Dateiname mit den aktuellen Einstellungen in Titel + Notizen
 * zerlegt würde. Nutzt dieselbe splitFilename()-Funktion wie der Import.
 */
function FilenameImportSettings({
  settings,
  updateSettings,
}: {
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
}) {
  const t = useT()
  const [example, setExample] = useState(() => t('settings.filename.example'))

  const enabled = settings.filenameSplitEnabled
  const separator = settings.filenameSeparator
  const preview = splitFilename(example, { enabled, separator })
  const noteLines = preview.notes ? preview.notes.split('\n') : []

  return (
    <div className="flex flex-col gap-3">
      <h3 className={sectionHeadingClass}>{t('settings.filename.heading')}</h3>
      <p className="text-text-muted text-xs leading-relaxed">{t('settings.filename.intro')}</p>

      <label className="text-text flex cursor-pointer items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => updateSettings({ filenameSplitEnabled: e.target.checked })}
        />
        {t('settings.filename.split')}
      </label>

      <div className="flex items-center gap-2">
        <label
          htmlFor="fn-sep"
          className={[
            'text-text-muted text-[13px] transition-opacity',
            enabled ? '' : 'opacity-40',
          ].join(' ')}
        >
          {t('settings.filename.separator')}
        </label>
        <input
          id="fn-sep"
          value={separator}
          disabled={!enabled}
          onChange={(e) => updateSettings({ filenameSeparator: e.target.value })}
          className="bg-bg border-border text-text focus:border-accent w-16 rounded-[var(--radius-card)] border px-2 py-1 text-center text-[13px] outline-none transition-colors disabled:opacity-40"
        />
      </div>

      <div className="border-border bg-surface-2 rounded-[var(--radius-card)] border p-3">
        <label
          htmlFor="fn-example"
          className="text-text-muted mb-1.5 block text-xs font-semibold uppercase tracking-[0.06em]"
        >
          {t('settings.filename.preview')}
        </label>
        <input
          id="fn-example"
          value={example}
          onChange={(e) => setExample(e.target.value)}
          placeholder={t('settings.filename.examplePlaceholder')}
          className="bg-bg border-border text-text focus:border-accent w-full rounded-[var(--radius-card)] border px-2.5 py-2 text-[13px] outline-none transition-colors"
        />

        <div className="mt-3 flex flex-col gap-2 text-[13px]">
          <div>
            <span className="text-text-muted text-xs uppercase tracking-[0.06em]">
              {t('settings.filename.title')}
            </span>
            <div className="text-text mt-0.5 break-words">
              {preview.title || (
                <span className="text-text-muted italic opacity-60">{t('settings.filename.empty')}</span>
              )}
            </div>
          </div>
          <div>
            <span className="text-xs uppercase tracking-[0.06em] text-[color:var(--color-note)]">
              {t('settings.filename.notes')}
            </span>
            {noteLines.length > 0 ? (
              <div className="text-note mt-0.5 flex flex-col gap-0.5">
                {noteLines.map((line, i) => (
                  <span key={i} className="break-words">
                    {line || ' '}
                  </span>
                ))}
              </div>
            ) : (
              <div className="text-text-muted mt-0.5 italic opacity-60">{t('settings.filename.empty')}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function GroupEditor({
  group,
  isFirst,
  isLast,
  mutate,
}: {
  group: TagGroup
  isFirst: boolean
  isLast: boolean
  mutate: Mutate
}) {
  const t = useT()
  const locale = useLocale()
  const [newValue, setNewValue] = useState('')

  function commitNewValue() {
    const v = newValue.trim()
    if (v) mutate((s) => addValue(s, group.id, v))
    setNewValue('')
  }

  return (
    <div className="border-border bg-surface-2 rounded-[var(--radius-card)] border p-3">
      <div className="flex items-center gap-2">
        <div className="flex flex-col">
          <ReorderButton
            label={t('settings.groups.moveUp')}
            disabled={isFirst}
            onClick={() => mutate((s) => moveGroup(s, group.id, -1))}
          >
            ▲
          </ReorderButton>
          <ReorderButton
            label={t('settings.groups.moveDown')}
            disabled={isLast}
            onClick={() => mutate((s) => moveGroup(s, group.id, 1))}
          >
            ▼
          </ReorderButton>
        </div>

        <input
          type="color"
          value={group.colorHex}
          onChange={(e) => mutate((s) => setGroupColor(s, group.id, e.target.value))}
          aria-label={t('settings.groups.color')}
          className="h-7 w-7 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
        />

        <EditableText
          value={group.name}
          onCommit={(v) => mutate((s) => renameGroup(s, group.id, v))}
          className="bg-bg border-border text-text focus:border-accent flex-1 rounded-[var(--radius-card)] border px-2 py-1.5 text-[13px] font-semibold outline-none"
          placeholder={t('sidebar.groupNamePlaceholder')}
        />

        <label className="text-text-muted flex shrink-0 items-center gap-1.5 text-xs">
          <input
            type="checkbox"
            checked={group.required}
            onChange={(e) => mutate((s) => setGroupRequired(s, group.id, e.target.checked))}
          />
          {t('settings.groups.required')}
        </label>

        <button
          type="button"
          onClick={() => confirmDeleteGroup(mutate, group.id, group.name, locale)}
          aria-label={t('sidebar.deleteGroup')}
          className="text-text-muted hover:text-danger shrink-0 px-1.5 text-lg leading-none"
        >
          🗑
        </button>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-9">
        {group.values.length === 0 && (
          <span className="text-text-muted text-xs italic opacity-60">
            {t('settings.groups.noValues')}
          </span>
        )}
        {group.values.map((value) => (
          <span
            key={value}
            className="bg-bg flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5"
            style={{ borderColor: `${group.colorHex}66` }}
          >
            <EditableText
              value={value}
              onCommit={(v) => mutate((s) => renameValue(s, group.id, value, v))}
              autoSize
              className="bg-transparent text-[11px] outline-none"
              style={{ color: group.colorHex }}
            />
            <button
              type="button"
              onClick={() => confirmDeleteValue(mutate, group.id, value, locale)}
              aria-label={t('sidebar.deleteValue', { name: value })}
              className="text-text-muted hover:text-danger text-[11px] leading-none"
            >
              ×
            </button>
          </span>
        ))}

        <input
          value={newValue}
          onChange={(e) => setNewValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commitNewValue()
            }
          }}
          onBlur={commitNewValue}
          placeholder={t('settings.groups.addValue')}
          className="bg-bg border-border text-text focus:border-accent w-[80px] rounded-[3px] border px-1.5 py-0.5 text-[11px] outline-none"
        />
      </div>
    </div>
  )
}

/**
 * Feldverwaltung: strukturierte Textfelder pro Fall. Name, Reihenfolge, ein-
 * oder mehrzeilig, Höhe, ausgeblendet, privat. Kein Löschen — ausblenden
 * erhält die Inhalte. Alles über reine Snapshot-Transforms (fieldOps) →
 * undo-fähig und automatisch gespeichert.
 */
function FieldSettings({ fieldDefs, mutate }: { fieldDefs: FieldDef[]; mutate: Mutate }) {
  const t = useT()
  const ordered = orderedFields(fieldDefs)
  return (
    <div className="flex flex-col gap-3">
      <h3 className={sectionHeadingClass}>{t('settings.fields.heading')}</h3>
      <p className="text-text-muted text-xs leading-relaxed">{t('settings.fields.intro')}</p>

      {ordered.map((def, i) => (
        <FieldEditor
          key={def.id}
          def={def}
          isFirst={i === 0}
          isLast={i === ordered.length - 1}
          mutate={mutate}
        />
      ))}

      <button
        type="button"
        onClick={() => mutate((s) => addField(s, t('settings.fields.newName')))}
        className="border-border text-text-muted hover:border-accent hover:text-text rounded-[var(--radius-card)] border border-dashed px-3 py-2 text-[13px] transition-colors"
      >
        {t('settings.fields.add')}
      </button>
      <p className="text-text-muted text-[11px] leading-relaxed opacity-80">
        🔒 {t('settings.fields.privateHint')}
      </p>
    </div>
  )
}

function FieldEditor({
  def,
  isFirst,
  isLast,
  mutate,
}: {
  def: FieldDef
  isFirst: boolean
  isLast: boolean
  mutate: Mutate
}) {
  const t = useT()
  const isNotes = def.id === NOTES_FIELD_ID
  return (
    <div
      className={[
        'border-border bg-surface-2 rounded-[var(--radius-card)] border p-3',
        def.hidden ? 'opacity-60' : '',
      ].join(' ')}
    >
      <div className="flex items-center gap-2">
        <div className="flex flex-col">
          <ReorderButton
            label={t('settings.fields.moveUp')}
            disabled={isFirst}
            onClick={() => mutate((s) => moveField(s, def.id, -1))}
          >
            ▲
          </ReorderButton>
          <ReorderButton
            label={t('settings.fields.moveDown')}
            disabled={isLast}
            onClick={() => mutate((s) => moveField(s, def.id, 1))}
          >
            ▼
          </ReorderButton>
        </div>
        {isNotes && <span aria-hidden>📝</span>}
        <EditableText
          value={def.name}
          onCommit={(v) => mutate((s) => renameField(s, def.id, v))}
          className={[
            'bg-bg border-border focus:border-accent flex-1 rounded-[var(--radius-card)] border px-2 py-1.5 text-[13px] font-semibold outline-none',
            isNotes ? 'text-note' : 'text-text',
          ].join(' ')}
          placeholder={t('settings.fields.namePlaceholder')}
        />
      </div>

      <div className="text-text-muted mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 pl-9 text-xs">
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            checked={def.multiline}
            onChange={(e) => mutate((s) => setFieldMultiline(s, def.id, e.target.checked))}
          />
          {t('settings.fields.multiline')}
        </label>
        {def.multiline && (
          <label className="flex items-center gap-1.5">
            {t('settings.fields.rows')}
            {/* Übernahme erst beim Verlassen bzw. Enter → ein Rückgängig-Schritt. */}
            <EditableText
              value={String(def.rows ?? FIELD_ROWS_DEFAULT)}
              inputMode="numeric"
              accept={(v) => /^\d+$/.test(v) && +v >= FIELD_ROWS_MIN && +v <= FIELD_ROWS_MAX}
              onCommit={(v) => mutate((s) => setFieldRows(s, def.id, Number(v)))}
              className="bg-bg border-border text-text focus:border-accent w-12 rounded-[3px] border px-1.5 py-0.5 text-xs outline-none"
            />
            <span className="opacity-60">
              ({FIELD_ROWS_MIN}–{FIELD_ROWS_MAX})
            </span>
          </label>
        )}
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            checked={def.hidden}
            onChange={(e) => mutate((s) => setFieldHidden(s, def.id, e.target.checked))}
          />
          {t('settings.fields.hidden')}
        </label>
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            checked={def.private}
            onChange={(e) => mutate((s) => setFieldPrivate(s, def.id, e.target.checked))}
          />
          🔒 {t('settings.fields.private')}
        </label>
        <label className="flex items-center gap-1.5" title={t('settings.fields.practiceRoleHint')}>
          {t('settings.fields.practiceRole')}
          <PracticeRoleSelect
            value={practiceRoleOf(def)}
            onChange={(role) => mutate((s) => setFieldPracticeRole(s, def.id, role))}
          />
        </label>
      </div>

      <label className="text-text-muted mt-2 flex items-center gap-2 pl-9 text-xs">
        <span className="shrink-0">{t('settings.fields.placeholder')}</span>
        <EditableText
          value={effectivePlaceholder(def, t)}
          allowEmpty
          onCommit={(v) => mutate((s) => setFieldPlaceholder(s, def.id, v))}
          placeholder={t('settings.fields.placeholderHint')}
          className="bg-bg border-border text-text focus:border-accent min-w-0 flex-1 rounded-[3px] border px-1.5 py-0.5 text-xs outline-none"
        />
      </label>
    </div>
  )
}

const PRACTICE_ROLES: readonly PracticeRole[] = ['question', 'answer', 'none']

/** Auswahl Frage / Auflösung / Nicht zeigen (Felder und Titel). */
function PracticeRoleSelect({
  value,
  onChange,
}: {
  value: PracticeRole
  onChange: (role: PracticeRole) => void
}) {
  const t = useT()
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as PracticeRole)}
      className="bg-bg border-border text-text focus:border-accent rounded-[3px] border px-1.5 py-0.5 text-xs outline-none"
    >
      {PRACTICE_ROLES.map((r) => (
        <option key={r} value={r}>
          {t(`practice.role.${r}`)}
        </option>
      ))}
    </select>
  )
}

/** Einstellungen zum Übungsmodus (Karteikasten mit Selbstbewertung). */
function PracticeSettings({
  settings,
  updateSettings,
}: {
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
}) {
  const t = useT()
  const days = settings.practiceBoxDays
  const numberClass =
    'bg-bg border-border text-text focus:border-accent w-14 rounded-[3px] border px-1.5 py-0.5 text-[13px] outline-none'
  const selectClass =
    'bg-bg border-border text-text focus:border-accent rounded-[3px] border px-1.5 py-0.5 text-[13px] outline-none'
  const countOptions = Array.from({ length: MAX_BOXES - MIN_BOXES + 1 }, (_, i) => MIN_BOXES + i)
  return (
    <div className="flex flex-col gap-3">
      <h3 className={sectionHeadingClass}>{t('settings.practice.heading')}</h3>
      <p className="text-text-muted text-xs leading-relaxed">{t('settings.practice.intro')}</p>

      <h4 className="text-text mt-1 text-[13px] font-semibold">{t('settings.practice.boxHeading')}</h4>
      <p className="text-text-muted -mt-1.5 text-[11px] leading-relaxed opacity-80">
        {t('settings.practice.boxIntro')}
      </p>
      <label className="text-text flex items-center gap-2 text-[13px]">
        {t('settings.practice.boxCount')}
        <select
          value={days.length}
          onChange={(e) => updateSettings({ practiceBoxDays: resizeBoxDays(days, Number(e.target.value)) })}
          className={selectClass}
        >
          {countOptions.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <div className="text-text flex flex-col gap-1.5 text-[13px]">
        <span>{t('settings.practice.boxDays')}</span>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {days.map((d, i) => (
            <label key={i} className="flex items-center gap-1.5">
              <span className="text-text-muted text-xs">{t('practice.box', { n: i + 1 })}</span>
              {/* Übernahme beim Verlassen bzw. Enter; nur Werte zwischen den Nachbarfächern. */}
              <EditableText
                value={String(d)}
                inputMode="numeric"
                accept={(v) => /^\d+$/.test(v) && canSetBoxDays(days, i, Number(v))}
                onCommit={(v) =>
                  updateSettings({ practiceBoxDays: days.map((x, j) => (j === i ? Number(v) : x)) })
                }
                className={numberClass}
              />
            </label>
          ))}
        </div>
        <span className="text-text-muted text-[11px] leading-relaxed opacity-80">
          {t('settings.practice.boxDaysHint')}
        </span>
      </div>
      <fieldset className="text-text flex flex-col gap-1 text-[13px]">
        <legend className="mb-1">{t('settings.practice.onFail')}</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            checked={settings.practiceOnFail === 'first'}
            onChange={() => updateSettings({ practiceOnFail: 'first' })}
          />
          {t('settings.practice.onFailFirst')}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            checked={settings.practiceOnFail === 'back'}
            onChange={() => updateSettings({ practiceOnFail: 'back' })}
          />
          {t('settings.practice.onFailBack')}
        </label>
      </fieldset>

      <h4 className="text-text mt-1 text-[13px] font-semibold">{t('settings.practice.sessionHeading')}</h4>
      <label className="text-text flex items-center gap-2 text-[13px]">
        {t('settings.practice.order')}
        <select
          value={settings.practiceOrder}
          onChange={(e) => updateSettings({ practiceOrder: e.target.value as PracticeOrder })}
          className={selectClass}
        >
          <option value="mixed">{t('practice.order.mixed')}</option>
          <option value="sorted">{t('practice.order.sorted')}</option>
          <option value="box">{t('practice.order.box')}</option>
        </select>
      </label>
      <label className="text-text flex items-center gap-2 text-[13px]">
        {t('settings.practice.sessionSize')}
        <EditableText
          value={String(settings.practiceSessionSize)}
          inputMode="numeric"
          accept={(v) => /^\d+$/.test(v) && +v >= 1 && +v <= 999}
          onCommit={(v) => updateSettings({ practiceSessionSize: Number(v) })}
          className={numberClass}
        />
      </label>
      <label className="text-text flex items-center gap-2 text-[13px]">
        {t('settings.practice.newPerSession')}
        <EditableText
          value={String(settings.practiceNewPerSession)}
          inputMode="numeric"
          accept={(v) => /^\d+$/.test(v) && +v <= 999}
          onCommit={(v) => updateSettings({ practiceNewPerSession: Number(v) })}
          className={numberClass}
        />
      </label>
      <p className="text-text-muted -mt-1.5 text-[11px] leading-relaxed opacity-80">
        {t('settings.practice.newPerSessionHint')}
      </p>
      <label className="text-text flex flex-wrap items-center gap-2 text-[13px]">
        {t('practice.repeat.label')}
        <PracticeRepeatSelect
          mode={settings.practiceRepeat}
          times={settings.practiceRepeatTimes}
          onChange={(mode, times) => updateSettings({ practiceRepeat: mode, practiceRepeatTimes: times })}
          selectClass={selectClass}
        />
      </label>
      <p className="text-text-muted -mt-1.5 text-[11px] leading-relaxed opacity-80">
        {t('settings.practice.repeatHint')}
      </p>

      <h4 className="text-text mt-1 text-[13px] font-semibold">{t('settings.practice.rolesHeading')}</h4>
      <label className="text-text flex items-center gap-2 text-[13px]">
        {t('settings.practice.titleMedia')}
        <PracticeRoleSelect
          value={settings.practiceTitleRoleMedia}
          onChange={(r) => updateSettings({ practiceTitleRoleMedia: r })}
        />
      </label>
      <label className="text-text flex items-center gap-2 text-[13px]">
        {t('settings.practice.titleText')}
        <PracticeRoleSelect
          value={settings.practiceTitleRoleText}
          onChange={(r) => updateSettings({ practiceTitleRoleText: r })}
        />
      </label>
    </div>
  )
}

function ReorderButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      className="text-text-muted hover:text-text text-[9px] leading-tight disabled:cursor-default disabled:opacity-30"
    >
      {children}
    </button>
  )
}
