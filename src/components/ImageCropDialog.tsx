import { useEffect, useState } from 'react'
import { FULL_RECT, PROPOSED_CROP, isFullRect, type CropRect } from '@/lib/stack/crop'
import { cropAndEncode, decodeImage } from '@/lib/stack/encode'
import { mediaService } from '@/lib/persistence/mediaService'
import { useT } from '@/i18n/useT'
import { rich } from '@/i18n/rich'
import { Modal, ModalButton } from './Modal'
import { CropEditor } from './CropEditor'
import { useDraftDirty } from '@/hooks/useDraftDirty'

/**
 * Einzelbild zuschneiden (#41, gleicher Editor wie beim Stapel): legt den
 * Ausschnitt verlustfrei (PNG) im Bild-Speicher ab und gibt seinen Verweis
 * zurück. Das Original löscht das Formular beim Schließen endgültig
 * (`purgeMedia`: Browser + Sync-Ordner, Rückgängig-Verlauf gekappt), sofern
 * kein anderer Fall es verwendet.
 */
export function ImageCropDialog({
  hash,
  onDone,
  onClose,
}: {
  hash: string
  onDone: (stored: { hash: string; mime: string; size: number }) => void
  onClose: () => void
}) {
  const t = useT()
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const [rect, setRect] = useState<CropRect>(PROPOSED_CROP)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    let made: string | null = null
    void (async () => {
      const data = await mediaService.get(hash)
      if (!alive || !data) return
      const bmp = await decodeImage(data)
      if (!alive) return bmp.close()
      setSize({ w: bmp.width, h: bmp.height })
      bmp.close()
      made = URL.createObjectURL(data)
      setBlob(data)
      setUrl(made)
    })().catch(() => alive && setFailed(true))
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [hash])

  async function apply() {
    if (!blob || busy || isFullRect(rect)) return
    setBusy(true)
    try {
      const bmp = await decodeImage(blob)
      const enc = await cropAndEncode(bmp, bmp.width, bmp.height, rect, 'png')
      bmp.close()
      onDone(await mediaService.put(enc.blob))
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  // Zuschnitt verändert: dann fragt Schließen erst nach.
  const dirty = useDraftDirty(rect)

  return (
    <Modal
      dirty={dirty}
      title={t('crop.dialogTitle')}
      onClose={onClose}
      maxWidth={760}
      footer={
        <>
          <ModalButton onClick={onClose}>{t('common.cancel')}</ModalButton>
          <ModalButton
            variant="primary"
            onClick={() => void apply()}
            disabled={!blob || busy || isFullRect(rect)}
          >
            {t('crop.apply')}
          </ModalButton>
        </>
      }
    >
      <div className="flex flex-col gap-3 p-5">
        <p className="text-text text-[13px] leading-relaxed">
          {rich(t('crop.singleHint'), (s) => <b>{s}</b>)}
        </p>
        {failed && <p className="text-danger text-[13px]">{t('crop.failed')}</p>}
        {size && (
          <CropEditor url={url} width={size.w} height={size.h} rect={rect} onChange={setRect} />
        )}
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setRect(PROPOSED_CROP)}
            title={t('stackImport.marginCropTitle')}
            className="bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px]"
          >
            {t('stackImport.marginCrop')}
          </button>
          <button
            type="button"
            onClick={() => setRect(FULL_RECT)}
            className="bg-surface-2 border-border text-text hover:border-accent rounded-[var(--radius-card)] border px-2.5 py-1 text-[12px]"
          >
            {t('stackImport.fullImage')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
