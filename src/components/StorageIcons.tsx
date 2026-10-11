/**
 * Gemeinsame Icons der Speicher-Funktionen (Kopfzeile, Einstellungen,
 * Start-Dialog), damit dieselbe Funktion überall dasselbe Symbol trägt:
 *  - Sync / SyncOff: „Mit Datei synchronisieren" / „Synchronisierung beenden" (Weg B)
 *  - Download / Upload: „Sicherung speichern" / „Sicherung laden" (Weg A)
 */

function IconSvg({ size, children }: { size: number; children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {children}
    </svg>
  )
}

/** Zwei kreisende Pfeile. */
export function SyncIcon({ size = 16 }: { size?: number }) {
  return (
    <IconSvg size={size}>
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </IconSvg>
  )
}

/** Kreisende Pfeile, durchgestrichen. */
export function SyncOffIcon({ size = 16 }: { size?: number }) {
  return (
    <IconSvg size={size}>
      <path d="M21 8 18.74 5.74A9.75 9.75 0 0 0 12 3c-1 0-1.97.16-2.87.47" />
      <path d="M8 16H3v5" />
      <path d="M3 12c0-2.49 1-4.74 2.64-6.36" />
      <path d="m3 16 2.26 2.26A9.75 9.75 0 0 0 12 21c2.49 0 4.74-1 6.36-2.64" />
      <path d="M21 12c0 1-.16 1.97-.47 2.87" />
      <path d="M21 3v5h-5" />
      <path d="M22 22 2 2" />
    </IconSvg>
  )
}

/** Pfeil nach unten in eine Ablage. */
export function DownloadIcon({ size = 16 }: { size?: number }) {
  return (
    <IconSvg size={size}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </IconSvg>
  )
}

/** Pfeil nach oben aus einer Ablage. */
export function UploadIcon({ size = 16 }: { size?: number }) {
  return (
    <IconSvg size={size}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </IconSvg>
  )
}
