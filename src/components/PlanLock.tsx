import { useT } from '@/i18n/useT'
import type { MessageKey } from '@/i18n/de'
import { tierFor, type Feature, type PlanTierKey } from '@/lib/plan/features'
import { useCaseLimit } from '@/hooks/useCaseLimit'
import { usePlan } from '@/store/planContext'
import { useSaveBeforeLeaving } from '@/hooks/useSaveBeforeLeaving'
import { Modal, ModalButton } from './Modal'

// =============================================================================
// Sperr-Hinweise des Tarifs: Dialog „Verfügbar mit …“ und Band „Nur lesen“
// =============================================================================
// Ein Hinweis nur auf Klick (wie in STRUKTUR): keine dauerhaften Sperrschilder
// an jedem Knopf. Ausgelöst über usePlan().requestLock — von Knöpfen der
// Oberfläche und vom Store, wenn die Fall-Grenze eine Änderung verwirft.

const FEATURE_NAME: Record<Feature, MessageKey> = {
  inbox: 'plan.feature.inbox',
  scheduledPractice: 'plan.feature.scheduledPractice',
  packageCreate: 'plan.feature.packageCreate',
  packageInstall: 'plan.feature.packageInstall',
}

const TIER_NAME: Record<PlanTierKey, MessageKey> = {
  guest: 'plan.tier.guest',
  free: 'plan.tier.free',
  plus: 'plan.tier.plus',
}

/** Höchster bekannter Tarif ohne Fall-Grenze — für „Mit … unbegrenzt“. */
const UNLIMITED_TIER: PlanTierKey = 'plus'

function useTierName(): (key: PlanTierKey) => string {
  const t = useT()
  return (key) => t(TIER_NAME[key])
}

export function PlanLockDialog() {
  const t = useT()
  const tierName = useTierName()
  const { lock, closeLock, plan, hubConfigured, login, register, purchaseUrl } = usePlan()
  const { own, limit } = useCaseLimit()
  const leave = useSaveBeforeLeaving()
  if (!lock) return null

  // Ohne Konto und mit einem Konto (Gratis) schon lösbar: Anmelden bzw.
  // kostenloses Konto statt Tarife.
  const needsAccount =
    hubConfigured &&
    !plan.hasAccount &&
    (lock.kind !== 'feature' || tierFor(lock.feature) === 'free')
  if (needsAccount) {
    const add = lock.kind === 'limitAdd'
    const edit = lock.kind === 'limitEdit'
    const title = add
      ? t('plan.lock.accountAddTitle')
      : edit
        ? t('plan.lock.accountEditTitle')
        : t('plan.lock.featureTitle', { tier: tierName('free') })
    const text = add
      ? t('plan.lock.accountAddText')
      : edit
        ? t('plan.lock.accountEditText', { own })
        : t('plan.lock.accountFeatureText', {
            feature: lock.kind === 'feature' ? t(FEATURE_NAME[lock.feature]) : '',
          })
    return (
      <Modal
        title={title}
        onClose={closeLock}
        maxWidth={460}
        footer={
          <>
            <ModalButton onClick={closeLock}>{t('common.close')}</ModalButton>
            <ModalButton onClick={() => void leave(login)}>{t('plan.lock.login')}</ModalButton>
            <ModalButton variant="primary" onClick={() => void leave(register)}>
              {t('plan.lock.register')}
            </ModalButton>
          </>
        }
      >
        <div className="text-text flex flex-col gap-3 p-5 text-[13px] leading-relaxed">
          <p>{text}</p>
          <p className="text-text-muted text-[12px]">{t('plan.lock.accountLocal')}</p>
        </div>
      </Modal>
    )
  }

  const free = tierName('free')
  let title: string
  let text: string
  let tier: string
  if (lock.kind === 'feature') {
    tier = tierName(tierFor(lock.feature))
    title = t('plan.lock.featureTitle', { tier })
    text = t('plan.lock.featureText', { feature: t(FEATURE_NAME[lock.feature]), tier })
  } else {
    tier = tierName(UNLIMITED_TIER)
    const params = { own, limit: limit ?? 0, tier, free }
    title =
      lock.kind === 'limitAdd'
        ? t('plan.lock.limitAddTitle', params)
        : t('plan.lock.limitEditTitle')
    text =
      lock.kind === 'limitAdd'
        ? t('plan.lock.limitAddText', params)
        : t('plan.lock.limitEditText', params)
  }

  const account = !hubConfigured
    ? t('plan.lock.noHub')
    : plan.loggedIn && plan.email
      ? t('plan.lock.loggedInAs', { email: plan.email })
      : t('plan.lock.notLoggedIn', { tier })

  return (
    <Modal
      title={title}
      onClose={closeLock}
      maxWidth={460}
      footer={
        <>
          <ModalButton onClick={closeLock}>{t('common.close')}</ModalButton>
          {hubConfigured && !plan.loggedIn && (
            <ModalButton onClick={() => void leave(login)}>{t('plan.lock.login')}</ModalButton>
          )}
          {purchaseUrl && (
            <ModalButton
              variant="primary"
              onClick={() => {
                window.open(purchaseUrl, '_blank', 'noopener,noreferrer')
                closeLock()
              }}
            >
              {t('plan.lock.showPlans')}
            </ModalButton>
          )}
        </>
      }
    >
      <div className="text-text flex flex-col gap-3 p-5 text-[13px] leading-relaxed">
        <p>{text}</p>
        <p className="text-text-muted text-[12px]">{account}</p>
      </div>
    </Modal>
  )
}

/** Band unter der Kopfzeile, solange über der Fall-Grenze nur gelesen werden kann. */
export function PlanLimitBanner() {
  const t = useT()
  const tierName = useTierName()
  const { requestLock, plan, hubConfigured } = usePlan()
  const { own, limit, state } = useCaseLimit()
  if (state !== 'over' || limit === null) return null
  const guest = hubConfigured && !plan.hasAccount
  return (
    <div className="border-warning/40 bg-warning/10 flex items-center gap-3 border-b px-5 py-2.5 text-[13px]">
      <span className="shrink-0 text-base" aria-hidden="true">
        🔒
      </span>
      <div className="text-text flex-1 leading-relaxed">
        {guest
          ? t('plan.banner.readOnlyGuest', { own })
          : t('plan.banner.readOnly', { own, limit, free: tierName('free') })}
      </div>
      <button
        type="button"
        onClick={() => requestLock({ kind: 'limitEdit' })}
        className="bg-surface-2 border-border text-text hover:border-accent shrink-0 rounded-[var(--radius-card)] border px-3 py-1 text-[12px] transition-colors"
      >
        {t('plan.banner.more')}
      </button>
    </div>
  )
}

/** Kleines Schloss neben gesperrten Einträgen (nur Hinweis, Klick löst die Aktion aus). */
export function LockBadge({ feature }: { feature: Feature }) {
  const t = useT()
  const tierName = useTierName()
  const label = t('plan.lock.icon', { tier: tierName(tierFor(feature)) })
  return (
    <span className="ml-1 text-[11px] opacity-70" title={label} aria-label={label}>
      🔒
    </span>
  )
}
