import type { ReactNode } from 'react'
import { useLocale, useT } from '@/i18n/useT'
import { rich } from '@/i18n/rich'
import type { MessageKey } from '@/i18n/de'
import { formatDate, formatDateTime } from '@/lib/dates'
import { PLAN_TIERS, ownCaseLimit, type PlanTierKey } from '@/lib/plan/features'
import { useCaseLimit } from '@/hooks/useCaseLimit'
import { usePlan } from '@/store/planContext'
import { useSaveBeforeLeaving } from '@/hooks/useSaveBeforeLeaving'
import { ModalButton } from './Modal'

// =============================================================================
// Einstellungen → Konto: Anmeldestand, Tarif, Fall-Grenze, Prüfung
// =============================================================================
// Ohne Konto ist PAKS nur eine Ansicht; eigene Fälle ab Gratis (kostenloses
// Konto). Einmal angemeldet, bleibt Gratis auf diesem Gerät, auch wenn die
// Sitzung abläuft — zurück auf „ohne Konto“ nur über „Abmelden“ hier.
// Angezeigt wird nur, was die Tarif-Abfrage beim Hub liefert (lib/plan);
// Anmelden, Konto erstellen und Abmelden sind Seitenwechsel zum Hub mit
// Rücksprung hierher.

const sectionHeadingClass = 'text-text text-xs font-semibold uppercase tracking-[0.08em]'

const TIER_NAME: Record<PlanTierKey, MessageKey> = {
  guest: 'plan.tier.guest',
  free: 'plan.tier.free',
  plus: 'plan.tier.plus',
}

/** Höchster Tarif — für den Hinweis zur Fallzahl und „Tarife ansehen“. */
const TOP_TIER = PLAN_TIERS[PLAN_TIERS.length - 1]

function isTierKey(key: string | null): key is PlanTierKey {
  return PLAN_TIERS.some((t) => t.key === key)
}

export function AccountSettings() {
  const t = useT()
  const locale = useLocale()
  const {
    plan,
    hubConfigured,
    checking,
    lastCheckFailed,
    refresh,
    login,
    register,
    logout,
    purchase,
    accountUrl,
  } = usePlan()
  const { own, limit } = useCaseLimit()
  const leave = useSaveBeforeLeaving()

  const tierName = (key: string | null, fallback: string | null): string =>
    isTierKey(key) ? t(TIER_NAME[key]) : fallback || '?'
  const free = t(TIER_NAME.free)
  const current = tierName(plan.tierKey, plan.tierName)
  const freeLimit = ownCaseLimit(0)

  // Hinweis zum Tarif (höchstens einer).
  let tierNote: string | null = null
  if (plan.reason === 'expired') {
    const lapsed = tierName(plan.lapsedTierKey, plan.lapsedTierName)
    tierNote =
      plan.expiredBy === 'validUntil' && plan.validUntil !== null
        ? t('account.expiredValidUntil', {
            tier: lapsed,
            date: formatDate(plan.validUntil - 1, locale),
            free,
          })
        : t('account.expiredGrace', { tier: lapsed, free })
  } else if (plan.rank > 0 && plan.validUntil !== null) {
    // Ende = erster Augenblick danach → letzter Tag mit Zugang.
    tierNote = t('account.validUntil', { date: formatDate(plan.validUntil - 1, locale) })
  }

  return (
    <div className="flex flex-col gap-4">
      <h3 className={sectionHeadingClass}>{t('account.heading')}</h3>

      {!hubConfigured ? (
        <p className="text-text text-[13px] leading-relaxed">{t('account.noHub', { free })}</p>
      ) : (
        <p className="text-text text-[13px] leading-relaxed">
          {plan.loggedIn && plan.email
            ? rich(t('account.loggedInAs', { email: plan.email }))
            : plan.hasAccount
              ? t('account.sessionExpired', { free })
              : t('account.guest')}
        </p>
      )}

      <dl className="border-border grid grid-cols-[auto_1fr] gap-x-5 gap-y-2.5 rounded-[var(--radius-card)] border p-4 text-[13px]">
        <Row label={t('account.tier')}>
          <span className="font-semibold">{current}</span>
          {tierNote && <span className="text-text-muted block text-xs leading-relaxed">{tierNote}</span>}
        </Row>
        <Row label={t('account.ownCases')}>
          {limit === null
            ? t('account.ownCasesUnlimited', { own })
            : !plan.hasAccount
              ? t('account.ownCasesGuest', { own })
              : t('account.ownCasesLimited', { own, limit })}
          <span className="text-text-muted block text-xs leading-relaxed">{t('account.ownCasesHint')}</span>
        </Row>
        {hubConfigured && (
          <Row label={t('account.lastCheck')}>
            {checking
              ? t('account.checking')
              : plan.checkedAt !== null
                ? formatDateTime(plan.checkedAt, locale)
                : t('account.neverChecked')}
            {lastCheckFailed && !checking && (
              <span className="text-warning block text-xs leading-relaxed">{t('account.checkFailed')}</span>
            )}
          </Row>
        )}
      </dl>

      {hubConfigured && (
        <div className="flex flex-wrap gap-2">
          {!plan.loggedIn && (
            <ModalButton variant="primary" onClick={() => void leave(login)}>
              {t('account.login')}
            </ModalButton>
          )}
          {!plan.hasAccount && (
            <ModalButton onClick={() => void leave(register)}>{t('account.register')}</ModalButton>
          )}
          {plan.loggedIn && accountUrl && (
            <ModalButton onClick={() => window.open(accountUrl, '_blank', 'noopener,noreferrer')}>
              {t('account.manage')} ↗
            </ModalButton>
          )}
          {/* Auch bei abgelaufener Sitzung: der einzige Weg zurück auf „ohne Konto“. */}
          {plan.hasAccount && (
            <ModalButton onClick={() => void leave(logout)}>{t('account.logout')}</ModalButton>
          )}
          <ModalButton onClick={() => void refresh()} disabled={checking}>
            {t('account.recheck')}
          </ModalButton>
          {hubConfigured && plan.rank < TOP_TIER.rank && (
            <ModalButton onClick={() => void leave(purchase)}>
              {t('account.showPlans')}
            </ModalButton>
          )}
        </div>
      )}

      {plan.rank < TOP_TIER.rank && freeLimit !== null && (
        <p className="text-text-muted text-xs leading-relaxed">
          {t('account.plusFeatures', { tier: t(TIER_NAME[TOP_TIER.key]), free, limit: freeLimit })}
        </p>
      )}

      {hubConfigured && !plan.hasAccount && freeLimit !== null && (
        <p className="text-text-muted text-xs leading-relaxed">
          {t('account.intro', { free, limit: freeLimit })}
        </p>
      )}

      {hubConfigured && plan.hasAccount && (
        <p className="text-text-muted text-xs leading-relaxed">{t('account.logoutHint')}</p>
      )}

      <p className="text-text-muted text-xs leading-relaxed">{t('account.privacy')}</p>
      {hubConfigured && (
        <p className="text-text-muted text-xs leading-relaxed">{t('account.navigateHint')}</p>
      )}
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-text">{children}</dd>
    </>
  )
}
