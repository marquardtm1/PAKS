import { useT } from '@/i18n/useT'
import type { MessageKey } from '@/i18n/de'
import { PLAN_TIERS, type PlanTierKey } from '@/lib/plan/features'
import { usePlan } from '@/store/planContext'
import { useSaveBeforeLeaving } from '@/hooks/useSaveBeforeLeaving'
import { MenuButton, SplitButton, type MenuEntry } from './Menu'
import { ExternalIcon, UserIcon } from './icons'

// =============================================================================
// Symbolleiste → Konto
// =============================================================================
// Ohne Konto ist „Anmelden“ immer sichtbar (hervorgehoben, eigene Fälle
// setzen ein Konto voraus); das Menü bietet zusätzlich „Kostenloses Konto
// erstellen“. Mit Konto zeigt der Knopf den Tarif. Dieselben Regeln wie im
// Tab Konto (AccountSettings); jeder Seitenwechsel speichert vorher sofort.
// Ohne Hub (VITE_HUB_URL) gibt es kein Konto und keinen Knopf.

const TIER_NAME: Record<PlanTierKey, MessageKey> = {
  guest: 'plan.tier.guest',
  free: 'plan.tier.free',
  plus: 'plan.tier.plus',
}
const TOP_TIER = PLAN_TIERS[PLAN_TIERS.length - 1]

function isTierKey(key: string): key is PlanTierKey {
  return PLAN_TIERS.some((t) => t.key === key)
}

export function AccountMenu({ onOpenAccount }: { onOpenAccount: () => void }) {
  const t = useT()
  const { plan, hubConfigured, login, register, logout, purchase, accountUrl } = usePlan()
  const leave = useSaveBeforeLeaving()
  if (!hubConfigured) return null

  if (!plan.hasAccount) {
    const items: MenuEntry[] = [
      { kind: 'item', id: 'login', label: t('account.login'), onSelect: () => void leave(login) },
      { kind: 'item', id: 'register', label: t('account.register'), onSelect: () => void leave(register) },
      { kind: 'separator', id: 'sep' },
      { kind: 'item', id: 'account', label: t('toolbar.accountTab'), onSelect: onOpenAccount },
    ]
    return (
      <SplitButton
        icon={<UserIcon size={15} />}
        label={t('account.login')}
        title={t('toolbar.loginTitle')}
        onClick={() => void leave(login)}
        menuLabel={t('toolbar.accountMenu')}
        items={items}
        align="right"
        variant="accent"
      />
    )
  }

  const tierName = isTierKey(plan.tierKey) ? t(TIER_NAME[plan.tierKey]) : plan.tierName || '?'
  const items: MenuEntry[] = [{ kind: 'item', id: 'account', label: t('toolbar.accountTab'), onSelect: onOpenAccount }]
  if (!plan.loggedIn) {
    items.push({ kind: 'item', id: 'login', label: t('account.login'), onSelect: () => void leave(login) })
  }
  if (plan.loggedIn && accountUrl) {
    items.push({
      kind: 'item',
      id: 'manage',
      label: t('account.manage'),
      icon: <ExternalIcon size={13} />,
      onSelect: () => window.open(accountUrl, '_blank', 'noopener,noreferrer'),
    })
  }
  if (plan.rank < TOP_TIER.rank) {
    items.push({ kind: 'item', id: 'plans', label: t('account.showPlans'), onSelect: () => void leave(purchase) })
  }
  items.push(
    { kind: 'separator', id: 'sep' },
    { kind: 'item', id: 'logout', label: t('account.logout'), onSelect: () => void leave(logout) },
  )

  return (
    <MenuButton
      icon={<UserIcon size={15} />}
      label={tierName}
      title={plan.email ? t('toolbar.accountTitle', { email: plan.email, tier: tierName }) : tierName}
      items={items}
      align="right"
    />
  )
}
