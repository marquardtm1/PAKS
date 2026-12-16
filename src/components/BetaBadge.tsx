import { useState } from 'react'
import { useT } from '@/i18n/useT'
import { feedbackUrl, openExternal } from '@/lib/legal'
import { Modal, ModalButton } from './Modal'

/** „Beta“-Abzeichen neben der Wortmarke; Klick öffnet einen kurzen Hinweis. */
export function BetaBadge() {
  const t = useT()
  const [open, setOpen] = useState(false)
  const feedback = feedbackUrl()
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={t('beta.badgeTitle')}
        className="border-accent/60 text-accent hover:bg-accent/10 self-center rounded-full border px-2 py-px text-[10px] font-semibold tracking-[0.08em] uppercase transition-colors"
      >
        {t('beta.badge')}
      </button>
      {open && (
        <Modal
          title={t('beta.title')}
          onClose={() => setOpen(false)}
          maxWidth={460}
          footer={
            <>
              <ModalButton onClick={() => setOpen(false)}>{t('common.close')}</ModalButton>
              {feedback && (
                <ModalButton variant="primary" onClick={() => openExternal(feedback)}>
                  {t('beta.feedback')} ↗
                </ModalButton>
              )}
            </>
          }
        >
          <div className="text-text flex flex-col gap-3 p-5 text-[13px] leading-relaxed">
            <p>{t('beta.text')}</p>
            <p>{t('beta.backup')}</p>
            {feedback && <p className="text-text-muted">{t('beta.feedbackText')}</p>}
          </div>
        </Modal>
      )}
    </>
  )
}

/** Knopf „Feedback“ in der Kopfzeile (nur mit VITE_FEEDBACK_URL). */
export function FeedbackButton() {
  const t = useT()
  const feedback = feedbackUrl()
  if (!feedback) return null
  return (
    <button
      type="button"
      onClick={() => openExternal(feedback)}
      title={t('beta.feedbackTitle')}
      className="text-text-muted hover:text-text hover:border-accent border-border bg-surface-2 hidden h-[30px] shrink-0 items-center rounded-full border px-3 text-[12px] transition-colors sm:inline-flex"
    >
      {t('beta.feedback')}
    </button>
  )
}
