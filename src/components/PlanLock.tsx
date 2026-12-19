import { useT } from '@/i18n/useT'
import type { MessageKey } from '@/i18n/de'
import type { PlanTierKey } from '@/lib/plan/features'
import { useCaseLimit } from '@/hooks/useCaseLimit'
import { usePlan } from '@/store/planContext'
import { useSaveBeforeLeaving } from '@/hooks/useSaveBeforeLeaving'
import { Modal, ModalButton } from './Modal'

// =============================================================================
// Sperr-Hinweise: Fall-Grenze des Tarifs („Grenze erreicht“, Band „Nur lesen“).
// Funktionen sind ab Gratis alle frei (lib/plan/features.ts); ohne Anmeldung
// zeigt PAKS nur den Anmeldebildschirm (lib/plan/gate.ts).
// =============================================================================
// Ein Hinweis nur auf Klick (wie in STRUKTUR): keine dauerhaften Sperrschilder
// an jedem Knopf. Ausgelöst über usePlan().requestLock — von Knöpfen der
// Oberfläche und vom Store, wenn die Fall-Grenze eine Änderung verwirft.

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
  const { lock, closeLock, plan, hubConfigured, login, purchase } = usePlan()
  const { own, limit } = useCaseLimit()
  const leave = useSaveBeforeLeaving()
  if (!lock) return null

  // Funktionen sind ab Gratis alle frei, und ohne Anmeldung gibt es die App
  // nicht (Anmeldebildschirm): bei einer Funktion gibt es nichts zu zeigen.
  if (lock.kind === 'feature') return null

  const free = tierName('free')
  const tier = tierName(UNLIMITED_TIER)
  const params = { own, limit: limit ?? 0, tier, free }
  const title =
    lock.kind === 'limitAdd' ? t('plan.lock.limitAddTitle', params) : t('plan.lock.limitEditTitle')
  const text =
    lock.kind === 'limitAdd'
      ? t('plan.lock.limitAddText', params)
      : t('plan.lock.limitEditText', params)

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
          {hubConfigured && (
            <ModalButton variant="primary" onClick={() => void leave(purchase)}>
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
  const { requestLock } = usePlan()
  const { own, limit, state } = useCaseLimit()
  if (state !== 'over' || limit === null) return null
  return (
    <div className="border-warning/40 bg-warning/10 flex items-center gap-3 border-b px-5 py-2.5 text-[13px]">
      <span className="shrink-0 text-base" aria-hidden="true">
        🔒
      </span>
      <div className="text-text flex-1 leading-relaxed">
        {t('plan.banner.readOnly', { own, limit, free: tierName('free') })}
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
