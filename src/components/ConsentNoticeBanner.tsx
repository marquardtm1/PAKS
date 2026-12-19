import { useState } from 'react'
import { useT } from '@/i18n/useT'
import { useSaveBeforeLeaving } from '@/hooks/useSaveBeforeLeaving'
import { usePlan } from '@/store/planContext'

// Für diese Sitzung weggeklickt (übersteht ein Neuladen, nicht das Schliessen
// des Browsers). Nach der Zustimmung meldet der Hub 'aktuell', dann ist das
// Band ohnehin weg.
const LATER_KEY = 'paks.consentNoticeLater.v1'

function readLater(): boolean {
  try {
    return sessionStorage.getItem(LATER_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Band unter der Kopfzeile: das Konto hat der für PAKS geltenden AGB-Fassung
 * noch nicht zugestimmt (Tarifabfrage, Feld agb). Nur Hinweis, gesperrt wird
 * nichts. Der Knopf führt zur Seite /zustimmung im Hub, mit Rücksprung.
 */
export function ConsentNoticeBanner() {
  const t = useT()
  const { consentNotice, reviewConsent } = usePlan()
  const leave = useSaveBeforeLeaving()
  const [later, setLater] = useState(readLater)
  if (!consentNotice || later) return null

  return (
    <div className="border-accent/40 bg-accent/10 flex items-center gap-3 border-b px-5 py-2.5 text-[13px]">
      <span className="shrink-0 text-base" aria-hidden="true">
        📄
      </span>
      <div className="text-text flex-1 leading-relaxed">
        {t(consentNotice === 'fehlt' ? 'consentNotice.missing' : 'consentNotice.outdated')}
      </div>
      <button
        type="button"
        onClick={() => void leave(reviewConsent)}
        className="bg-surface-2 border-border text-text hover:border-accent inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-card)] border px-3 py-1 text-[12px] transition-colors"
      >
        {t('consentNotice.review')}
      </button>
      <button
        type="button"
        onClick={() => {
          try {
            sessionStorage.setItem(LATER_KEY, '1')
          } catch {
            // Privater Modus o. Ä.: gilt dann nur bis zum Neuladen.
          }
          setLater(true)
        }}
        className="text-text-muted hover:text-text shrink-0 px-2 py-1 text-[12px]"
      >
        {t('consentNotice.later')}
      </button>
    </div>
  )
}
