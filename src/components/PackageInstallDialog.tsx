import { useMemo, useRef, useState } from 'react'
import type { Snapshot } from '@/lib/persistence/format'
import type { MutationOptions } from '@/store/StoreProvider'
import { useT } from '@/i18n/useT'
import { readPackage, type ReadPackage } from '@/lib/packages/packageFile'
import { applyInstall, planInstall, type InstallPlan } from '@/lib/packages/install'
import { mediaService } from '@/lib/persistence/mediaService'
import { packageErrorText } from '@/lib/packageActions'
import { formatDate } from '@/lib/dates'
import { Modal, ModalButton } from './Modal'

type Mutate = (fn: (s: Snapshot) => Snapshot, opts?: MutationOptions) => void

/** Wofür der Dialog geöffnet wurde. */
export interface PackageInstallIntent {
  /** Aktualisieren/Wiederherstellen eines bestimmten installierten Pakets. */
  expectPackageId?: string
  /** Vom Nutzer gelöschte Paket-Fälle zurückholen. */
  restoreExcluded?: boolean
}

/**
 * Paket installieren / aktualisieren: Datei wählen → Vorschau (planInstall) →
 * bestätigen. Erst die Bilder in den Bild-Speicher, dann der Stand als ganzer
 * Stand (replaceAll: umgeht den Schreibschutz). Strg+Z nimmt die Installation
 * zurück, lässt aber den inzwischen geübten Lernstand stehen (kein fullUndo).
 */
export function PackageInstallDialog({
  snapshot,
  intent = {},
  applyMutation,
  onDone,
  onClose,
}: {
  snapshot: Snapshot
  intent?: PackageInstallIntent
  applyMutation: Mutate
  onDone: (message: string) => void
  onClose: () => void
}) {
  const t = useT()
  const locale = snapshot.settings.locale
  const inputRef = useRef<HTMLInputElement>(null)
  const [read, setRead] = useState<ReadPackage | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const plan: InstallPlan | null = useMemo(
    () => (read ? planInstall(snapshot, read.file, { restoreExcluded: intent.restoreExcluded }) : null),
    [read, snapshot, intent.restoreExcluded],
  )
  const expected = intent.expectPackageId
    ? snapshot.packages.find((p) => p.id === intent.expectPackageId)
    : undefined

  async function choose(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError(null)
    setRead(null)
    try {
      setRead(await readPackage(new Uint8Array(await file.arrayBuffer())))
    } catch (e) {
      setError(t('package.install.failed', { error: packageErrorText(locale, e) }))
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function install() {
    if (!read || !plan) return
    setBusy(true)
    try {
      for (const blob of read.media.values()) await mediaService.put(blob)
      applyMutation((s) => applyInstall(s, read.file, Date.now(), { restoreExcluded: intent.restoreExcluded }), {
        replaceAll: true,
        label: t('package.manager.undoInstall'),
      })
      const { name, version } = read.file.meta
      onDone(
        t(plan.mode === 'install' ? 'package.install.done' : 'package.install.doneUpdate', { name, version }),
      )
    } catch (e) {
      setError(t('package.install.failed', { error: packageErrorText(locale, e) }))
      setBusy(false)
    }
  }

  const title = intent.restoreExcluded
    ? t('package.install.titleRestore')
    : intent.expectPackageId
      ? t('package.install.titleUpdate')
      : t('package.install.title')
  const actionLabel = !plan
    ? t('package.install.doInstall')
    : {
        install: t('package.install.doInstall'),
        update: t('package.install.doUpdate'),
        same: t('package.install.doReinstall'),
        downgrade: t('package.install.doDowngrade'),
      }[plan.mode]

  return (
    <Modal
      title={title}
      onClose={onClose}
      maxWidth={600}
      footer={
        <>
          <ModalButton onClick={onClose}>{t('common.cancel')}</ModalButton>
          <ModalButton variant="primary" disabled={!plan || busy} onClick={() => void install()}>
            {actionLabel}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-4 p-5 text-[13px]">
        <div className="flex flex-col gap-2">
          <p className="text-text-muted text-xs leading-relaxed">{t('package.install.chooseHint')}</p>
          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={(e) => void choose(e.target.files?.[0])}
          />
          <div>
            <ModalButton onClick={() => inputRef.current?.click()} disabled={busy}>
              {busy && !read ? t('package.install.reading') : t('package.install.choose')}
            </ModalButton>
          </div>
        </div>

        {error && <p className="text-danger text-xs leading-relaxed">{error}</p>}

        {read && plan && (
          <>
            <div className="border-border bg-surface-2 flex flex-col gap-1 rounded-[var(--radius-card)] border p-3">
              <div className="text-text text-[15px] font-semibold">
                {read.file.meta.name} <span className="text-text-muted font-normal">{read.file.meta.version}</span>
              </div>
              <div className="text-text-muted text-xs">
                {t(`package.kind.${read.file.meta.kind}`)}
                {read.file.meta.author && <> · {t('package.install.by', { author: read.file.meta.author })}</>}
                {read.file.meta.createdAt > 0 && (
                  <> · {t('package.install.created', { date: formatDate(read.file.meta.createdAt, locale) })}</>
                )}
              </div>
              <div className="text-text-muted text-xs">
                {t('package.install.license', { license: read.file.meta.license })} ·{' '}
                {t(read.file.meta.presentationUse ? 'package.presentationUse.yes' : 'package.presentationUse.no')}
              </div>
              {read.file.meta.description && (
                <p className="text-text mt-1 text-xs leading-relaxed whitespace-pre-wrap">{read.file.meta.description}</p>
              )}
            </div>

            <div className="flex flex-col gap-1.5 text-xs leading-relaxed">
              <ModeLine plan={plan} version={read.file.meta.version} />
              {expected && expected.id !== read.file.meta.id && (
                <Warn>{t('package.install.wrongPackage', { name: read.file.meta.name, expected: expected.name })}</Warn>
              )}
              {plan.ownPackage && <Warn>{t('package.install.ownPackage')}</Warn>}
              {intent.restoreExcluded && <p className="text-text">{t('package.install.restoring')}</p>}
            </div>

            <ul className="text-text-muted flex list-disc flex-col gap-1 pl-5 text-xs leading-relaxed">
              {read.file.meta.kind === 'template' && read.file.cases.length === 0 ? (
                <li>{t('package.install.template')}</li>
              ) : (
                <>
                  <li className="text-text">{t('package.install.added', { n: plan.added.length })}</li>
                  {plan.mode !== 'install' && (
                    <>
                      <li>{t('package.install.changed', { n: plan.changed.length })}</li>
                      <li>{t('package.install.unchanged', { n: plan.unchanged.length })}</li>
                    </>
                  )}
                  {plan.removed.length > 0 && (
                    <li className="text-text">
                      {t('package.install.removed', { n: plan.removed.length })}
                      <ul className="mt-0.5 list-[circle] pl-5">
                        {plan.removed.map((r) => (
                          <li key={r.id}>
                            {r.title || '—'}
                            {(r.hasLearning || r.hasNote) && (
                              <span className="text-danger">
                                {' '}
                                ({[
                                  r.hasLearning ? t('package.install.removedLearning') : null,
                                  r.hasNote ? t('package.install.removedNote') : null,
                                ]
                                  .filter(Boolean)
                                  .join(', ')}
                                )
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </li>
                  )}
                  {plan.skipped.length > 0 && <li>{t('package.install.skipped', { n: plan.skipped.length })}</li>}
                </>
              )}
              {plan.newFields.length > 0 && <li>{t('package.install.newFields', { names: plan.newFields.join(', ') })}</li>}
              {plan.newGroups.length > 0 && <li>{t('package.install.newGroups', { names: plan.newGroups.join(', ') })}</li>}
              {plan.extendedGroups.map((g) => (
                <li key={g.name}>{t('package.install.extendedGroup', { name: g.name, values: g.values.join(', ') })}</li>
              ))}
            </ul>

            {read.missing.length > 0 && <Warn>{t('package.install.missing', { count: read.missing.length })}</Warn>}
            <p className="text-text-muted text-[11px] leading-relaxed">{t('package.install.protectedHint')}</p>
          </>
        )}
      </div>
    </Modal>
  )
}

function ModeLine({ plan, version }: { plan: InstallPlan; version: string }) {
  const t = useT()
  const from = plan.installed?.version ?? ''
  switch (plan.mode) {
    case 'install':
      return <p className="text-text">{t('package.install.modeInstall', { version })}</p>
    case 'update':
      return <p className="text-text">{t('package.install.modeUpdate', { from, to: version })}</p>
    case 'same':
      return <p className="text-text">{t('package.install.modeSame', { version })}</p>
    case 'downgrade':
      return <Warn>{t('package.install.modeDowngrade', { from, to: version })}</Warn>
  }
}

function Warn({ children }: { children: React.ReactNode }) {
  return <p className="text-danger text-xs leading-relaxed">⚠️ {children}</p>
}

