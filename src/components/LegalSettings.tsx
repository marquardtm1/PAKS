import { useT } from '@/i18n/useT'
import type { MessageKey } from '@/i18n/de'
import { LEGAL_DOCUMENTS, contactUrl, feedbackUrl, legalUrl, type LegalDocument } from '@/lib/legal'

const sectionHeadingClass = 'text-text text-xs font-semibold uppercase tracking-[0.08em]'

const DOC_LABEL: Record<LegalDocument, MessageKey> = {
  impressum: 'legal.impressum',
  datenschutz: 'legal.datenschutz',
  agb: 'legal.agb',
  widerruf: 'legal.widerruf',
  rueckerstattung: 'legal.rueckerstattung',
  haftungsausschluss: 'legal.haftungsausschluss',
}

const linkClass = 'text-accent-text hover:underline'

/** Einstellungen → Rechtliches: Rechtstexte, Kontakt, Feedback, Datenschutz kurz. */
export function LegalSettings() {
  const t = useT()
  const feedback = feedbackUrl()
  return (
    <div className="flex flex-col gap-4 text-[13px]">
      <h3 className={sectionHeadingClass}>{t('legal.heading')}</h3>
      <ul className="flex flex-col gap-1.5">
        {LEGAL_DOCUMENTS.map((doc) => (
          <li key={doc}>
            <a href={legalUrl(doc)} target="_blank" rel="noopener noreferrer" className={linkClass}>
              {t(DOC_LABEL[doc])} ↗
            </a>
          </li>
        ))}
      </ul>

      <h3 className={sectionHeadingClass}>{t('legal.contactHeading')}</h3>
      <ul className="flex flex-col gap-1.5">
        <li>
          <a href={contactUrl()} target="_blank" rel="noopener noreferrer" className={linkClass}>
            {t('legal.contact')} ↗
          </a>
        </li>
        {feedback && (
          <li>
            <a href={feedback} target="_blank" rel="noopener noreferrer" className={linkClass}>
              {t('beta.feedback')} ↗
            </a>
          </li>
        )}
      </ul>

      <h3 className={sectionHeadingClass}>{t('legal.privacyHeading')}</h3>
      <p className="text-text-muted text-xs leading-relaxed">{t('legal.privacy')}</p>
      <p className="text-text-muted text-xs leading-relaxed">{t('legal.anonymous')}</p>
    </div>
  )
}
