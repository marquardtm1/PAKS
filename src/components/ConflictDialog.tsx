import { useMemo, useState } from 'react'
import type { FileConflict } from '@/store/StoreProvider'
import { isEmptySideOnly, onlyOnSide, type SideOnly } from '@/lib/snapshotDiff'
import { Modal, ModalButton } from './Modal'
import { useLocale, useT } from '@/i18n/useT'
import { intlLocale } from '@/lib/dates'

type Side = 'file' | 'local'

/**
 * Konflikt-Dialog (Backlog #37): Ordner-Stand und Browser-Stand als zwei
 * anklickbare Karten. Keine ist vorausgewählt — die Wahl ersetzt den anderen
 * Stand, also bewusste Entscheidung statt Default. „Übernehmen" ist gesperrt,
 * bis eine Karte gewählt ist.
 *
 * Je Karte steht, was NUR auf dieser Seite liegt (eigene Fälle, Pakete mit
 * Fallzahl, Übungsergebnisse) und wann zuletzt geändert wurde. Ist eine Karte
 * gewählt, steht bei der anderen rot, was dabei verloren geht.
 *
 * Anlässe: beim Verbinden (`reason: 'connect'`, mit Abbrechen) und wenn
 * paks.json von außen geändert wurde (`'external'`, ohne Abbrechen — bis zur
 * Wahl schreibt PAKS nicht in den Ordner).
 */
export function ConflictDialog({
  conflict,
  onResolve,
}: {
  conflict: FileConflict
  onResolve: (choice: 'file' | 'local' | 'cancel') => void
}) {
  const t = useT()
  const [chosen, setChosen] = useState<Side | null>(null)
  const external = conflict.reason === 'external'
  const fileNewer = isNewer(conflict.fileSavedAt, conflict.localSavedAt)
  const localNewer = isNewer(conflict.localSavedAt, conflict.fileSavedAt)
  const onlyFolder = useMemo(
    () => onlyOnSide(conflict.folder, conflict.browser),
    [conflict.folder, conflict.browser],
  )
  const onlyBrowser = useMemo(
    () => onlyOnSide(conflict.browser, conflict.folder),
    [conflict.folder, conflict.browser],
  )

  return (
    <Modal
      title={t(external ? 'sync.external.title' : 'sync.conflict.title')}
      onClose={() => onResolve('cancel')}
      dismissable={!external}
      maxWidth={620}
      footer={
        <>
          {!external && (
            <ModalButton onClick={() => onResolve('cancel')}>{t('common.cancel')}</ModalButton>
          )}
          <ModalButton
            variant="primary"
            disabled={chosen === null}
            onClick={() => chosen && onResolve(chosen)}
          >
            {t('sync.conflict.apply')}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-4 p-5">
        <p className="text-text-muted text-[13px] leading-relaxed">
          {t(external ? 'sync.external.body' : 'sync.conflict.body', { name: conflict.fileName })}
        </p>

        <div className="grid grid-cols-2 gap-3" role="radiogroup">
          <SideCard
            label={t('sync.conflict.sideFolder')}
            caseCount={conflict.folder.cases.length}
            savedAt={conflict.fileSavedAt}
            newer={fileNewer}
            only={onlyFolder}
            state={chosen === null ? 'open' : chosen === 'file' ? 'chosen' : 'lost'}
            onChoose={() => setChosen('file')}
          />
          <SideCard
            label={t('sync.conflict.sideBrowser')}
            caseCount={conflict.browser.cases.length}
            savedAt={conflict.localSavedAt}
            newer={localNewer}
            only={onlyBrowser}
            state={chosen === null ? 'open' : chosen === 'local' ? 'chosen' : 'lost'}
            onChoose={() => setChosen('local')}
          />
        </div>

        <p className="text-text-muted text-[12px] leading-relaxed opacity-80">
          {chosen === null ? t('sync.conflict.pick') : t('sync.conflict.explain')}
        </p>
      </div>
    </Modal>
  )
}

function SideCard({
  label,
  caseCount,
  savedAt,
  newer,
  only,
  state,
  onChoose,
}: {
  label: string
  caseCount: number
  savedAt: string | null
  newer: boolean
  only: SideOnly
  /** open: noch nichts gewählt · chosen: dieser Stand gilt · lost: der andere gilt. */
  state: 'open' | 'chosen' | 'lost'
  onChoose: () => void
}) {
  const t = useT()
  const locale = useLocale()
  const lines = onlyLines(only, t)
  const lost = state === 'lost'

  return (
    <button
      type="button"
      role="radio"
      aria-checked={state === 'chosen'}
      onClick={onChoose}
      className={[
        'flex flex-col rounded-[var(--radius-card)] border-2 p-3 text-left transition-colors',
        state === 'chosen'
          ? 'border-accent bg-accent/10'
          : lost
            ? 'border-border bg-surface-2 opacity-80 hover:opacity-100'
            : 'border-border bg-surface-2 hover:border-accent',
      ].join(' ')}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-text text-[13px] font-semibold">{label}</span>
        <span className="flex gap-1.5">
          {newer && (
            <span className="text-text-muted text-[10px] font-semibold tracking-[0.08em] uppercase">
              {t('sync.conflict.newer')}
            </span>
          )}
          {state === 'chosen' && (
            <span className="text-accent text-[10px] font-semibold tracking-[0.08em] uppercase">
              ✓ {t('sync.conflict.chosen')}
            </span>
          )}
        </span>
      </div>
      <div className="text-text-muted mt-1 text-[12px]">
        {savedAt
          ? t('sync.conflict.savedAt', {
              when: formatWhen(savedAt, t('conflict.unknownDate'), locale),
            })
          : t('sync.conflict.savedUnknown')}
      </div>
      <div className="text-text-muted text-[12px]">
        {t(caseCount === 1 ? 'sync.conflict.caseOne' : 'sync.conflict.caseOther', {
          count: caseCount,
        })}
      </div>

      <div
        className={[
          'mt-2.5 border-t pt-2 text-[12px]',
          lost && lines.length > 0 ? 'border-danger text-danger' : 'border-border text-text',
        ].join(' ')}
      >
        {lines.length === 0 ? (
          <span className="text-text-muted">{t('sync.conflict.nothingOnly')}</span>
        ) : (
          <>
            <div className="mb-1 font-semibold">
              {t(lost ? 'sync.conflict.lost' : 'sync.conflict.onlyHere')}
            </div>
            <ul className="flex flex-col gap-0.5">
              {lines.map((line) => (
                <li key={line}>· {line}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </button>
  )
}

/** Zeilen „nur hier vorhanden" in fester Reihenfolge. */
function onlyLines(only: SideOnly, t: ReturnType<typeof useT>): string[] {
  if (isEmptySideOnly(only)) return []
  const lines: string[] = []
  if (only.ownCases > 0) {
    lines.push(
      t(only.ownCases === 1 ? 'sync.conflict.ownCasesOne' : 'sync.conflict.ownCasesOther', {
        count: only.ownCases,
      }),
    )
  }
  if (only.ownCasesNewer > 0) {
    lines.push(
      t(only.ownCasesNewer === 1 ? 'sync.conflict.ownNewerOne' : 'sync.conflict.ownNewerOther', {
        count: only.ownCasesNewer,
      }),
    )
  }
  for (const p of only.packages) {
    lines.push(
      t(p.caseCount === 1 ? 'sync.conflict.packageOne' : 'sync.conflict.packageOther', {
        name: p.name,
        version: p.version,
        count: p.caseCount,
      }) +
        (p.otherVersion
          ? t('sync.conflict.packageOtherVersion', { version: p.otherVersion })
          : ''),
    )
  }
  if (only.reviews > 0) {
    lines.push(
      t(only.reviews === 1 ? 'sync.conflict.reviewsOne' : 'sync.conflict.reviewsOther', {
        count: only.reviews,
      }),
    )
  }
  return lines
}

/** ISO-Zeitstempel als Datum + Uhrzeit in der Sprache der Oberfläche (`unknown` bei ungültigem Wert). */
function formatWhen(iso: string, unknown: string, locale: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return unknown
  return date.toLocaleString(intlLocale(locale), { dateStyle: 'medium', timeStyle: 'short' })
}

/** true, wenn `a` zeitlich nach `b` liegt (ISO-Strings sortieren lexikografisch). */
function isNewer(a: string | null, b: string | null): boolean {
  if (!a) return false
  if (!b) return true
  return a > b
}
