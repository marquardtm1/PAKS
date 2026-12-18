import { useMemo, useState, type ReactNode } from 'react'
import type { FileConflict } from '@/store/StoreProvider'
import type { Snapshot } from '@/lib/persistence/format'
import { isEmptySideOnly, onlyOnSide, type SideOnly } from '@/lib/snapshotDiff'
import { Modal, ModalButton } from './Modal'
import { useLocale, useT } from '@/i18n/useT'
import { intlLocale } from '@/lib/dates'

/** Eine Seite im Auswahl-Dialog: ein ganzer Stand mit Zeitpunkt. */
export interface StateSide<K extends string> {
  key: K
  label: string
  snapshot: Snapshot
  /** Zuletzt geändert (ISO); null = unbekannt. */
  savedAt: string | null
  /** Überschrift „was verloren geht“, falls die andere Seite gewählt ist. */
  lostLabel?: string
}

/**
 * Auswahl zwischen zwei ganzen Ständen (Backlog #37, wiederverwendet beim
 * Laden einer Sicherung): zwei anklickbare Karten, keine vorausgewählt — die
 * Wahl ersetzt den anderen Stand, also bewusste Entscheidung statt Default.
 * „Übernehmen“ ist gesperrt, bis eine Karte gewählt ist.
 *
 * Je Karte steht, was NUR auf dieser Seite liegt (eigene Fälle, Pakete mit
 * Fallzahl, Übungsergebnisse), wie viele Fälle es sind und wann zuletzt
 * geändert wurde. Ist eine Karte gewählt, steht bei der anderen rot, was dabei
 * verloren geht.
 */
export function StateChoiceDialog<K extends string>({
  title,
  body,
  sides,
  notice,
  explainChosen,
  onApply,
  onCancel,
}: {
  title: string
  body: ReactNode
  sides: [StateSide<K>, StateSide<K>]
  /** Zusätzlicher Hinweis unter den Karten (z. B. fehlende Bilder). */
  notice?: ReactNode
  /** Erklärung unter den Karten, sobald eine Seite gewählt ist. */
  explainChosen: (key: K) => string
  onApply: (key: K) => void
  /** Fehlt: kein Abbrechen, Esc/Hintergrund schließen nicht. */
  onCancel?: () => void
}) {
  const t = useT()
  const [chosen, setChosen] = useState<K | null>(null)
  const [a, b] = sides
  const onlyA = useMemo(() => onlyOnSide(a.snapshot, b.snapshot), [a.snapshot, b.snapshot])
  const onlyB = useMemo(() => onlyOnSide(b.snapshot, a.snapshot), [a.snapshot, b.snapshot])

  const card = (side: StateSide<K>, other: StateSide<K>, only: SideOnly) => (
    <SideCard
      key={side.key}
      label={side.label}
      caseCount={side.snapshot.cases.length}
      savedAt={side.savedAt}
      newer={isNewer(side.savedAt, other.savedAt)}
      only={only}
      lostLabel={side.lostLabel}
      state={chosen === null ? 'open' : chosen === side.key ? 'chosen' : 'lost'}
      onChoose={() => setChosen(side.key)}
    />
  )

  return (
    <Modal
      title={title}
      onClose={() => onCancel?.()}
      dismissable={!!onCancel}
      maxWidth={620}
      footer={
        <>
          {onCancel && <ModalButton onClick={onCancel}>{t('common.cancel')}</ModalButton>}
          <ModalButton variant="primary" disabled={chosen === null} onClick={() => chosen && onApply(chosen)}>
            {t('sync.conflict.apply')}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-4 p-5">
        <p className="text-text-muted text-[13px] leading-relaxed">{body}</p>

        <div className="grid grid-cols-2 gap-3" role="radiogroup">
          {card(a, b, onlyA)}
          {card(b, a, onlyB)}
        </div>

        {notice}

        <p className="text-text-muted text-[12px] leading-relaxed opacity-80">
          {chosen === null ? t('sync.conflict.pick') : explainChosen(chosen)}
        </p>
      </div>
    </Modal>
  )
}

/**
 * Konflikt-Dialog (Backlog #37): Ordner-Stand gegen Browser-Stand.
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
  const external = conflict.reason === 'external'
  return (
    <StateChoiceDialog<'file' | 'local'>
      title={t(external ? 'sync.external.title' : 'sync.conflict.title')}
      body={t(external ? 'sync.external.body' : 'sync.conflict.body', { name: conflict.fileName })}
      sides={[
        { key: 'file', label: t('sync.conflict.sideFolder'), snapshot: conflict.folder, savedAt: conflict.fileSavedAt },
        { key: 'local', label: t('sync.conflict.sideBrowser'), snapshot: conflict.browser, savedAt: conflict.localSavedAt },
      ]}
      explainChosen={() => t('sync.conflict.explain')}
      onApply={onResolve}
      onCancel={external ? undefined : () => onResolve('cancel')}
    />
  )
}

function SideCard({
  label,
  caseCount,
  savedAt,
  newer,
  only,
  lostLabel,
  state,
  onChoose,
}: {
  label: string
  caseCount: number
  savedAt: string | null
  newer: boolean
  only: SideOnly
  lostLabel?: string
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
              {lost ? (lostLabel ?? t('sync.conflict.lost')) : t('sync.conflict.onlyHere')}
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
