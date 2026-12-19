import type { ReactNode } from 'react'

// =============================================================================
// Seitenpanel der Vollbild-Ansichten (Großansicht, Übung)
// =============================================================================
// Kategorien, Textfelder und Markierungen stehen RECHTS neben dem Bild statt
// darunter (#34). Grund: Unter dem Bild im Fluss änderte jede neue oder
// verschwundene Zeile (Markierung beschriftet, Form angeklickt, Notiz
// aufgeklappt, Lösung aufgedeckt) die Höhe der Bühne — das Bild wurde neu
// eingepasst und sprang. Das Panel hat eine feste Breite und scrollt intern;
// sein Inhalt ändert die Bildgröße nie. Ein- und Ausblenden ist eine bewusste
// Aktion (Knopf in der Kopfzeile).
//
// Schmale Fenster (< 900 px): Das Panel liegt als Einschub unten ÜBER dem Bild
// (höchstens 45 % der Höhe), statt Platz abzuziehen.

export function CaseSidePanel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <aside
      aria-label={label}
      data-scrollable
      className={[
        'flex w-[320px] shrink-0 flex-col gap-5 overflow-y-auto border-l border-white/10 bg-white/[0.03] px-4 py-4',
        'max-[900px]:absolute max-[900px]:inset-x-0 max-[900px]:bottom-0 max-[900px]:z-20 max-[900px]:max-h-[45%] max-[900px]:w-auto',
        'max-[900px]:border-t max-[900px]:border-l-0 max-[900px]:bg-black/90',
      ].join(' ')}
    >
      {children}
    </aside>
  )
}

export function PanelSection({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-text-muted mb-2 text-[11px] font-semibold tracking-[0.08em] uppercase">{heading}</h3>
      {children}
    </section>
  )
}

/** Symbol für den Knopf „Fall-Infos ein/aus“ (Fenster mit rechter Spalte). */
export function PanelIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M15 4v16" />
    </svg>
  )
}
