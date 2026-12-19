import { useT } from '@/i18n/useT'
import { Modal } from './Modal'

/** „Über PAKS" — Platzhalter-Inhalt; Texte werden später vom Urheber gefüllt. */
export function AboutDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  return (
    <Modal title={t('about.title')} onClose={onClose} maxWidth={480}>
      <div className="space-y-4 px-5 py-5 text-[13px] leading-relaxed">
        <div>
          <div className="text-text font-semibold">{t('about.name')}</div>
          <p className="text-text-muted mt-1">{t('about.description')}</p>
        </div>

        <div>
          <div className="text-text-muted text-[10px] font-semibold tracking-[0.1em] uppercase">
            {t('about.authorHeading')}
          </div>
          <p className="text-text mt-1">{t('about.copyright', { year: new Date().getFullYear() })}</p>
        </div>

        <div>
          <div className="text-text-muted text-[10px] font-semibold tracking-[0.1em] uppercase">
            {t('about.versionHeading')}
          </div>
          <p className="text-text-muted mt-1">—</p>
        </div>
      </div>
    </Modal>
  )
}
