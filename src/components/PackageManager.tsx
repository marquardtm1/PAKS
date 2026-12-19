import type { Snapshot } from '@/lib/persistence/format'
import type { MutationOptions } from '@/store/StoreProvider'
import { useT } from '@/i18n/useT'
import { applyUninstall, planUninstall } from '@/lib/packages/install'
import { isFromPackage } from '@/lib/packages/ids'
import { formatDate } from '@/lib/dates'
import { ModalButton } from './Modal'
import type { PackageInstallIntent } from './PackageInstallDialog'

type Mutate = (fn: (s: Snapshot) => Snapshot, opts?: MutationOptions) => void

/**
 * Paketverwalter (Einstellungen → Pakete): installierte Pakete mit Angaben,
 * Aktualisieren, gelöschte Fälle wiederherstellen (fragt nach der Paketdatei,
 * der Inhalt liegt nur dort) und Deinstallieren.
 */
export function PackageManager({
  snapshot,
  applyMutation,
  onInstall,
  onNotify,
}: {
  snapshot: Snapshot
  applyMutation: Mutate
  onInstall: (intent: PackageInstallIntent) => void
  onNotify: (message: string) => void
}) {
  const t = useT()
  const locale = snapshot.settings.locale
  const packages = [...snapshot.packages].sort((a, b) => a.name.localeCompare(b.name, locale))

  function uninstall(id: string, name: string) {
    const n = planUninstall(snapshot, id)
    const ok = window.confirm(
      t('package.manager.uninstallConfirm', {
        name,
        cases: n.cases,
        learning: n.withLearning,
        notes: n.withNotes,
      }),
    )
    if (!ok) return
    applyMutation((s) => applyUninstall(s, id), { replaceAll: true, label: t('package.manager.undoUninstall') })
    onNotify(t('package.manager.uninstalled', { name }))
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-text text-xs font-semibold tracking-[0.08em] uppercase">{t('package.manager.heading')}</h3>
      <p className="text-text-muted text-xs leading-relaxed">{t('package.manager.intro')}</p>

      {packages.length === 0 && <p className="text-text-muted text-xs italic">{t('package.manager.empty')}</p>}

      {packages.map((p) => {
        const count = snapshot.cases.filter((c) => isFromPackage(c, p.id)).length
        return (
          <div key={p.id} className="border-border bg-surface-2 flex flex-col gap-1.5 rounded-[var(--radius-card)] border p-3">
            <div className="flex items-baseline gap-2">
              <span className="text-text text-[13px] font-semibold">{p.name}</span>
              <span className="text-text-muted text-xs">{p.version}</span>
              <span className="text-text-muted ml-auto text-xs">{t(`package.kind.${p.kind}`)}</span>
            </div>
            <div className="text-text-muted text-xs leading-relaxed">
              {[
                p.author && t('package.install.by', { author: p.author }),
                t('package.manager.cases', { n: count }),
                t('package.manager.installedAt', { date: formatDate(p.installedAt, locale) }),
                p.updatedAt && t('package.manager.updatedAt', { date: formatDate(p.updatedAt, locale) }),
                p.excludedSourceIds.length > 0 && t('package.manager.excluded', { n: p.excludedSourceIds.length }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
            <div className="text-text-muted text-[11px]">
              {t('package.install.license', { license: p.license })} ·{' '}
              {t(p.presentationUse ? 'package.presentationUse.yes' : 'package.presentationUse.no')}
            </div>
            {p.description && (
              <p className="text-text text-xs leading-relaxed whitespace-pre-wrap">{p.description}</p>
            )}
            <div className="mt-1 flex flex-wrap gap-2">
              <ModalButton onClick={() => onInstall({ expectPackageId: p.id })}>{t('package.manager.update')}</ModalButton>
              {p.excludedSourceIds.length > 0 && (
                <ModalButton onClick={() => onInstall({ expectPackageId: p.id, restoreExcluded: true })}>
                  {t('package.manager.restore')}
                </ModalButton>
              )}
              <ModalButton onClick={() => uninstall(p.id, p.name)}>{t('package.manager.uninstall')}</ModalButton>
            </div>
          </div>
        )
      })}

      <button
        type="button"
        onClick={() => onInstall({})}
        className="border-border text-text-muted hover:border-accent hover:text-text rounded-[var(--radius-card)] border border-dashed px-3 py-2 text-[13px] transition-colors"
      >
        {t('package.manager.install')}
      </button>
    </div>
  )
}
