import { useStore } from '@/store/StoreProvider'
import { useT } from '@/i18n/useT'

/**
 * Kompakter Datei-Status in der Kopfzeile (Punkt + Kurztext). Zeigt nur etwas an,
 * wenn überhaupt eine Datei im Spiel ist (connected/needs-reconnect/error) — wer
 * Weg B nicht nutzt, sieht hier nichts (kein UI-Rauschen).
 *
 * Hauptzweck: erkennbar machen, wann ein Schreibvorgang läuft bzw. abgeschlossen
 * ist — damit man weiß, wann man den USB-Stick gefahrlos abziehen kann.
 */
export function FileSaveIndicator() {
  const { fileStatus, fileSaveState, fileName } = useStore()
  const t = useT()

  if (
    fileStatus !== 'connected' &&
    fileStatus !== 'needs-reconnect' &&
    fileStatus !== 'error'
  ) {
    return null
  }

  let color: string
  let label: string
  let pulse = false

  if (fileStatus === 'needs-reconnect') {
    color = '#d29922'
    label = t('sync.state.needsReconnect')
  } else if (fileStatus === 'error') {
    color = '#f85149'
    label = t('sync.state.error')
  } else if (fileSaveState === 'saving') {
    color = '#d29922'
    label = t('sync.state.saving')
    pulse = true
  } else {
    color = '#3fb950'
    label = t('sync.state.connected')
  }

  // Tooltip: konkreten Ordner nennen. Browser geben aus Sicherheitsgründen nur den
  // Namen preis, nicht den vollständigen Pfad (File System Access API) —
  // das wird im Tooltip kurz erwähnt, damit der Name nicht als „falsch"
  // missverstanden wird.
  const title = fileName
    ? t('sync.indicatorTitle', { name: fileName })
    : t('sync.indicatorTitleNone')

  return (
    <div
      className="text-text-muted hidden items-center gap-1.5 text-[11px] sm:flex"
      title={title}
    >
      <span
        aria-hidden="true"
        className={['inline-block h-2 w-2 rounded-full', pulse ? 'animate-pulse' : ''].join(' ')}
        style={{ background: color }}
      />
      <span className="whitespace-nowrap">{label}</span>
    </div>
  )
}
