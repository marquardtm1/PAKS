import { useMemo, useState } from 'react'
import type { AuthoredPackage, Case, PackageKind, PackageMeta } from '@/lib/types'
import type { Snapshot } from '@/lib/persistence/format'
import type { MutationOptions } from '@/store/StoreProvider'
import { useT } from '@/i18n/useT'
import { useRequiredCheck } from '@/hooks/useRequiredCheck'
import { RequiredCheckbox } from './RequiredCheckbox'
import { stripForSharing } from '@/lib/sharing'
import { PACKAGE_KINDS, createPackage, validateMeta } from '@/lib/packages/packageFile'
import { FIRST_VERSION, nextMinorVersion } from '@/lib/packages/version'
import { downloadPackage, newPackageId, packageErrorText } from '@/lib/packageActions'
import { Modal, ModalButton } from './Modal'
import { useDraftDirty } from '@/hooks/useDraftDirty'

type Mutate = (fn: (s: Snapshot) => Snapshot, opts?: MutationOptions) => void

/**
 * „Paket erstellen": aus Auswahl bzw. aktueller Ansicht ein Paket bauen.
 * Der Inhalt entsteht über stripForSharing; der Dialog zeigt vorab, was
 * mitgeht und was zurückbleibt, und verlangt die Anonymisierungs-Bestätigung.
 * Erstellte Pakete merkt sich PAKS (authoredPackages), damit eine neue Version
 * dieselbe Paket-ID trägt.
 */
export function PackageCreateDialog({
  snapshot,
  viewCases,
  selectionCases,
  applyMutation,
  onDone,
  onClose,
}: {
  snapshot: Snapshot
  viewCases: Case[]
  selectionCases: Case[]
  applyMutation: Mutate
  /** Nach erfolgreichem Speichern (Rückmeldung als Toast). */
  onDone: (message: string) => void
  onClose: () => void
}) {
  const t = useT()
  const locale = snapshot.settings.locale
  const authored = useMemo(
    () => [...snapshot.authoredPackages].sort((a, b) => b.createdAt - a.createdAt),
    [snapshot.authoredPackages],
  )
  // Wählbar ab einem markierten Fall, vorbelegt erst ab zwei: ein einzelner
  // markierter Fall ist meist nur der gerade angeklickte.
  const hasSelection = selectionCases.length > 0
  const preferSelection = selectionCases.length > 1

  const [target, setTarget] = useState<string>('') // '' = neues Paket, sonst Paket-ID
  const [source, setSource] = useState<'selection' | 'view'>(preferSelection ? 'selection' : 'view')
  const [name, setName] = useState('')
  const [kind, setKind] = useState<PackageKind>('cases')
  const [version, setVersion] = useState(FIRST_VERSION)
  const [author, setAuthor] = useState(authored[0]?.author ?? '')
  const [description, setDescription] = useState('')
  const [license, setLicense] = useState(t('package.licenseOwn'))
  const [presentationUse, setPresentationUse] = useState(false)
  const [freeTags, setFreeTags] = useState(true)
  const [excludedGroups, setExcludedGroups] = useState<Set<string>>(() => new Set())
  const check = useRequiredCheck()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const chooseTarget = (id: string) => {
    setTarget(id)
    const prev = authored.find((a) => a.id === id)
    if (prev) {
      setName(prev.name)
      setKind(prev.kind)
      setVersion(nextMinorVersion(prev.version))
      setAuthor(prev.author)
      setDescription(prev.description)
      setLicense(prev.license)
      setPresentationUse(prev.presentationUse === true)
    } else {
      setVersion(FIRST_VERSION)
    }
  }

  const isTemplate = kind === 'template'
  const sourceCases = useMemo(
    () => (isTemplate ? NO_CASES : source === 'selection' ? selectionCases : viewCases),
    [isTemplate, source, selectionCases, viewCases],
  )
  // Kategorien zur Wahl: bei Fällen die verwendeten, bei Vorlagen alle.
  const groups = useMemo(() => {
    const ordered = [...snapshot.tagGroups].sort((a, b) => a.order - b.order)
    if (isTemplate) return ordered
    const used = new Set(sourceCases.flatMap((c) => Object.keys(c.groupValues).filter((g) => c.groupValues[g].length)))
    return ordered.filter((g) => used.has(g.id))
  }, [snapshot.tagGroups, sourceCases, isTemplate])
  const tagGroupIds = groups.filter((g) => !excludedGroups.has(g.id)).map((g) => g.id)

  // Vorschau über dieselbe Funktion, die auch das Paket baut.
  const preview = useMemo(
    () =>
      stripForSharing(
        { cases: sourceCases, fieldDefs: snapshot.fieldDefs, tagGroups: snapshot.tagGroups },
        { tagGroupIds, freeTags },
      ),
    // tagGroupIds ist abgeleitet; Schlüssel als String für stabile Abhängigkeit
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sourceCases, snapshot.fieldDefs, snapshot.tagGroups, tagGroupIds.join('|'), freeTags],
  )
  const excludedPackage = preview.excluded.filter((e) => e.reason === 'package').length
  const excludedVideoRef = preview.excluded.filter((e) => e.reason === 'video-ref').length

  const meta: PackageMeta = {
    id: target || '',
    name,
    kind,
    version,
    author,
    description,
    license,
    createdAt: 0,
    ...(presentationUse ? { presentationUse: true } : {}),
  }
  const problems = validateMeta(meta)
  const nothing = !isTemplate && preview.cases.length === 0
  // Ohne Pflicht-Häkchen bleibt der Knopf anklickbar (grau) und zeigt den Hinweis.
  const canSave = problems.length === 0 && !nothing && !busy

  async function save() {
    setBusy(true)
    setError(null)
    try {
      const finalMeta: PackageMeta = { ...meta, id: target || newPackageId(), createdAt: Date.now() }
      const { file } = createPackage(
        finalMeta,
        { cases: sourceCases, fieldDefs: snapshot.fieldDefs, tagGroups: snapshot.tagGroups },
        { tagGroupIds, freeTags },
      )
      const saved = await downloadPackage(file, locale)
      if (!saved) return
      const record: AuthoredPackage = file.meta
      applyMutation(
        (s) => ({
          ...s,
          authoredPackages: [...s.authoredPackages.filter((a) => a.id !== record.id), record],
        }),
        { recordUndo: false },
      )
      onDone(t('package.create.saved', { name: record.name, version: record.version }))
    } catch (e) {
      setError(t('package.create.failed', { error: packageErrorText(locale, e) }))
    } finally {
      setBusy(false)
    }
  }

  // Ungespeicherte Angaben seit dem Öffnen: dann fragt Schließen erst nach.
  const dirty = useDraftDirty({
    target,
    source,
    name,
    kind,
    version,
    author,
    description,
    license,
    presentationUse,
    freeTags,
    excludedGroups,
  })

  return (
    <Modal
      dirty={dirty}
      title={t('package.create.title')}
      onClose={onClose}
      maxWidth={620}
      footer={
        <>
          <ModalButton onClick={onClose}>{t('common.cancel')}</ModalButton>
          <ModalButton variant="primary" disabled={!canSave} muted={!check.checked} onClick={check.guard(() => void save())}>
            {busy ? t('package.create.saving') : t('package.create.save')}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-5 p-5 text-[13px]">
        <p className="text-text-muted text-xs leading-relaxed">{t('package.create.intro')}</p>

        {authored.length > 0 && (
          <Section label={t('package.create.target')}>
            <select
              value={target}
              onChange={(e) => chooseTarget(e.target.value)}
              className={inputClass}
            >
              <option value="">{t('package.create.targetNew')}</option>
              {authored.map((a) => (
                <option key={a.id} value={a.id}>
                  {t('package.create.targetVersion', { name: a.name, version: a.version })}
                </option>
              ))}
            </select>
          </Section>
        )}

        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2.5">
          <Label required>{t('package.create.name')}</Label>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          <Label>{t('package.create.kind')}</Label>
          <select value={kind} onChange={(e) => setKind(e.target.value as PackageKind)} className={inputClass}>
            {PACKAGE_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`package.kind.${k}`)}
              </option>
            ))}
          </select>
          <Label required>{t('package.create.version')}</Label>
          <div className="flex items-center gap-2">
            <input
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              className={`${inputClass} w-24 ${problems.includes('version') ? 'border-danger' : ''}`}
            />
            <span className="text-text-muted text-xs">{t('package.create.versionHint')}</span>
          </div>
          <Label>{t('package.create.author')}</Label>
          <input value={author} onChange={(e) => setAuthor(e.target.value)} className={inputClass} />
          <Label>{t('package.create.description')}</Label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            className={`${inputClass} resize-y`}
          />
          <Label required>{t('package.create.license')}</Label>
          <div className="flex flex-col gap-1">
            <input
              value={license}
              onChange={(e) => setLicense(e.target.value)}
              list="paks-license-suggestions"
              className={inputClass}
            />
            <datalist id="paks-license-suggestions">
              <option value={t('package.licenseOwn')} />
            </datalist>
            <span className="text-text-muted text-[11px] leading-relaxed">{t('package.create.licenseHint')}</span>
            {!isTemplate && (
              <label className="text-text mt-1 flex items-start gap-2 text-xs leading-relaxed">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={presentationUse}
                  onChange={(e) => setPresentationUse(e.target.checked)}
                />
                <span>
                  {t('package.create.presentationUse')}
                  <span className="text-text-muted block text-[11px]">{t('package.create.presentationUseHint')}</span>
                </span>
              </label>
            )}
          </div>
        </div>

        <Section label={t('package.create.source')}>
          {isTemplate ? (
            <p className="text-text-muted text-xs">{t('package.create.sourceTemplate')}</p>
          ) : (
            <>
              {hasSelection && (
                <Radio checked={source === 'selection'} onChange={() => setSource('selection')}>
                  {t('package.create.sourceSelection', { n: selectionCases.length })}
                </Radio>
              )}
              <Radio checked={source === 'view'} onChange={() => setSource('view')}>
                {t('package.create.sourceView', { n: viewCases.length })}
              </Radio>
            </>
          )}
        </Section>

        <Section label={t('package.create.groups')}>
          {groups.length === 0 ? (
            <p className="text-text-muted text-xs">{t('package.create.noGroups')}</p>
          ) : (
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {groups.map((g) => (
                <label key={g.id} className="text-text flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={!excludedGroups.has(g.id)}
                    onChange={(e) =>
                      setExcludedGroups((prev) => {
                        const next = new Set(prev)
                        if (e.target.checked) next.delete(g.id)
                        else next.add(g.id)
                        return next
                      })
                    }
                  />
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: g.colorHex }} />
                  {g.name}
                </label>
              ))}
            </div>
          )}
          {!isTemplate && (
            <label className="text-text mt-1 flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={freeTags} onChange={(e) => setFreeTags(e.target.checked)} />
              {t('package.create.freeTags')}
            </label>
          )}
        </Section>

        <Section label={t('package.create.contents')}>
          <ul className="text-text-muted flex list-disc flex-col gap-1 pl-5 text-xs leading-relaxed">
            {!isTemplate && <li className="text-text">{t('package.create.casesIncluded', { n: preview.cases.length })}</li>}
            {preview.fieldDefs.length > 0 && (
              <li>{t('package.create.fieldsIncluded', { names: preview.fieldDefs.map((d) => d.name).join(', ') })}</li>
            )}
            {excludedPackage > 0 && <li>{t('package.create.excludedPackage', { n: excludedPackage })}</li>}
            {excludedVideoRef > 0 && <li>{t('package.create.excludedVideoRef', { n: excludedVideoRef })}</li>}
            {preview.privateFieldNames.length > 0 && (
              <li>🔒 {t('package.create.privateFields', { names: preview.privateFieldNames.join(', ') })}</li>
            )}
            <li>{t('package.create.neverShared')}</li>
          </ul>
          {nothing && <p className="text-text text-xs">{t('package.create.nothing')}</p>}
        </Section>

        <div className="border-border bg-surface-2 rounded-[var(--radius-card)] border p-3">
          <RequiredCheckbox check={check} className="text-text text-xs leading-relaxed">
            ⚠️ {t('package.create.confirm')}
          </RequiredCheckbox>
        </div>

        {error && <p className="text-danger text-xs">{error}</p>}
      </div>
    </Modal>
  )
}

const NO_CASES: Case[] = []

const inputClass =
  'bg-bg border-border text-text focus:border-accent w-full rounded-[3px] border px-2 py-1 text-[13px] outline-none'

function Label({ children, required = false }: { children: React.ReactNode; required?: boolean }) {
  return (
    <span className="text-text-muted self-start pt-1 text-xs">
      {children}
      {required && <span className="text-danger"> *</span>}
    </span>
  )
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="text-text mb-1.5 text-xs font-semibold tracking-[0.08em] uppercase">{label}</legend>
      {children}
    </fieldset>
  )
}

function Radio({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: () => void
  children: React.ReactNode
}) {
  return (
    <label className="text-text flex cursor-pointer items-center gap-2">
      <input type="radio" checked={checked} onChange={onChange} />
      {children}
    </label>
  )
}
