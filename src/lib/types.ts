/**
 * Domänen-Datenmodell von PAKS.
 *
 * Bewusste Entscheidungen:
 * - Tag-Gruppen sind von Anfang an konfigurierbar (Feature-Priorität 1).
 *   „Modalität" und „Region" sind nur Default-Gruppen, nicht hartkodiert.
 * - v2: Bilder liegen NICHT mehr im Fall, sondern inhaltsadressiert (SHA-256)
 *   im Bild-Speicher (IndexedDB `media`, später Ordner `media/`). Der Snapshot
 *   enthält nur Verweise und bleibt dadurch klein.
 * - v2: Texte in frei konfigurierbaren Feldern (FieldDef), Lernstand getrennt
 *   vom Fall (Snapshot.learning), Herkunft pro Fall (eigen / Paket).
 * - Künftige Erweiterungen nur noch additiv (optionale Felder) — kein weiterer
 *   Formatbruch nötig.
 */
import type { Locale } from '@/i18n/translate'

/** Eine nutzerdefinierte Tag-Gruppe, z. B. „Modalität" (blau) mit Werten CT, MRT … */
export interface TagGroup {
  id: string
  name: string
  /** Hex-Farbe, z. B. "#2a7db8" — färbt Sidebar-Abschnitt und Tag-Chips. */
  colorHex: string
  /** Wenn true, sollte beim Anlegen eines Falls mindestens ein Wert gesetzt sein. */
  required: boolean
  /** Vordefinierte Werte zur Auswahl. Freitext-Werte bleiben zusätzlich möglich. */
  values: string[]
  /** Anzeige-/Priorisierungsreihenfolge in der Sidebar (kleiner = weiter oben). */
  order: number
}

// ── Strukturierte Felder (v2) ────────────────────────────────────────────────

/**
 * Ein frei konfigurierbares Textfeld pro Fall, z. B. „Beschreibung", „Notizen".
 * Felder werden nie gelöscht, nur ausgeblendet — so gehen Inhalte nicht verloren.
 */
export interface FieldDef {
  id: string
  /** Anzeigename. Nutzerdaten — wird nach dem Anlegen nicht mehr übersetzt. */
  name: string
  /** Reihenfolge in Formular/Ansicht (kleiner = weiter oben). */
  order: number
  /** Mehrzeiliges Textfeld statt einzeiliger Eingabe. */
  multiline: boolean
  /** Sichtbare Höhe in Zeilen (nur mehrzeilig). Fehlt = Standardhöhe. */
  rows?: number
  /** Ausgeblendet: Werte bleiben erhalten, erscheinen aber nicht in Formular/Ansicht/Suche. */
  hidden: boolean
  /**
   * Privat: bleibt in den eigenen Daten (Browser, Sync-Ordner, Sicherung), wird
   * aber auf JEDEM Weg an andere entfernt (stripForSharing: Pakete, Bild-Export …).
   * Hinweis: privat heißt NICHT verschlüsselt.
   */
  private: boolean
}

// ── Bildfolge (v2) ───────────────────────────────────────────────────────────

/**
 * Art eines Folgen-Elements:
 *  - image:     Bild, Bytes im Bild-Speicher (`media`).
 *  - video:     eingebettetes Video, Bytes im Bild-Speicher (`media`).
 *  - video-ref: nur Verweis auf eine externe Videodatei (`path`), Bytes NICHT in PAKS.
 */
export type MediaKind = 'image' | 'video' | 'video-ref'

/**
 * Ein Element der geordneten Bildfolge eines Falls. Die Bytes liegen NICHT im
 * Fall, sondern inhaltsadressiert im Bild-Speicher: `media` ist der SHA-256 (Hex)
 * der Datei. Annotationen gehören zum einzelnen Bild, nicht zum Fall.
 */
export interface MediaItem {
  /** Stabile ID innerhalb des Falls (für Reihenfolge/Auswahl). */
  id: string
  kind: MediaKind
  /** SHA-256 der Datei (image/video). */
  media?: string
  /** MIME-Typ der Datei, z. B. image/png. */
  mime?: string
  /** SHA-256 des Vorschaubilds (Videos). */
  poster?: string
  /** Externer Dateipfad (nur video-ref). */
  path?: string
  /** Overlay-Markierungen auf DIESEM Bild (Koordinaten 0..1). */
  annotations?: Annotation[]
}

// ── Herkunft (v2) ────────────────────────────────────────────────────────────

/**
 * Woher ein Fall stammt. Paket-Fälle sind schreibgeschützt; ihr Lernstand liegt
 * trotzdem beim Nutzer (Snapshot.learning), damit Paket-Updates ihn nicht berühren.
 */
export type CaseOrigin =
  | { kind: 'own' }
  | {
      kind: 'package'
      packageId: string
      packageVersion: string
      /** ID des Falls im Paket — für Updates (Abgleich alter ↔ neuer Paketstand). */
      sourceId: string
    }

/** Ein installiertes Fallpaket (Metadaten). */
export interface PackageInfo {
  id: string
  name: string
  version: string
  /** Epoch-ms der Installation. */
  installedAt: number
}

// ── Lernstand (v2) ───────────────────────────────────────────────────────────

/** Selbstbewertung einer Antwort: 1 Wieder · 2 Schwer · 3 Gut · 4 Leicht. */
export type ReviewResult = 1 | 2 | 3 | 4

/** Eine protokollierte Antwort im Übungsmodus. */
export interface ReviewEntry {
  /** Epoch-ms. */
  at: number
  result: ReviewResult
}

/**
 * Lernstand eines Falls. Liegt bewusst NICHT im Fall, sondern in
 * Snapshot.learning (caseId → LearningState): Paket-Fälle sind schreibgeschützt,
 * der Lernfortschritt aber gehört dem Nutzer.
 */
export interface LearningState {
  /** Alle Antworten, chronologisch. */
  reviews: ReviewEntry[]
  /** Nächster Wiederholungstermin (Epoch-ms). Fehlt = noch nie geübt. */
  due?: number
  /** Aktueller Abstand in Tagen. */
  intervalDays?: number
  /** Leichtigkeitsfaktor (SM-2). */
  ease?: number
}

/**
 * Ein Fall: Bildfolge + Metadaten. Ohne Bilder (`items: []`) ist er ein Textfall
 * (z. B. eine Klassifikation).
 */
export interface Case {
  id: string
  title: string
  /** Inhalte der strukturierten Felder: FieldDef.id → Text. */
  fields: Record<string, string>
  /** Geordnete Bildfolge; [] = Textfall. Das erste Element ist das Titelbild. */
  items: MediaItem[]
  /** Eigener Fall oder aus einem Paket (dann schreibgeschützt). */
  origin: CaseOrigin
  /** @deprecated v1-Übergang — wird in Schritt 4 durch `fields` ersetzt. */
  description: string
  /** @deprecated v1-Übergang — wird in Schritt 4 durch `fields` ersetzt. */
  notes: string
  /** @deprecated v1-Übergang — wird in Schritt 3 durch `items` ersetzt. */
  image: string | null
  /**
   * Zugewiesene Tag-Gruppen-Werte: groupId → gewählte Werte.
   * Mehrwertig, damit ein Fall z. B. mehrere Regionen tragen kann.
   */
  groupValues: Record<string, string[]>
  /** Freie Tags ohne Gruppenzugehörigkeit. */
  freeTags: string[]
  /** Epoch-ms. */
  created: number
  updated: number
  /**
   * Echtes Datei-Datum (file.lastModified, epoch-ms) beim Import — erlaubt das
   * Sortieren nach dem tatsächlichen Dateidatum statt nur nach Import-Zeitpunkt.
   * Optional: reine Notizen und Altbestand ohne Datei haben keins (Fallback: created).
   */
  fileModified?: number
  /**
   * Video-Fall, REFERENZIERT: absoluter Pfad zur externen Videodatei. Das Video
   * selbst liegt NICHT in PAKS — nur dieser Verweis plus ein Thumbnail (im
   * `image`-Feld). Alternative zum Einbetten für große Dateien. Browser-bedingt
   * manuell eingegeben; der Pfad bricht, wenn die Datei verschoben/umbenannt
   * wird oder auf einem anderen Rechner liegt. Schließt sich mit `videoData`
   * aus: ein Video-Fall ist entweder referenziert ODER eingebettet, nie beides.
   * @deprecated v1-Übergang — wird in Schritt 3 durch `items` (video-ref) ersetzt.
   */
  videoPath?: string
  /**
   * Video-Fall, EINGEBETTET: Data-URL (base64) der Videodatei, in PAKS
   * gespeichert (genau wie `image`) und im integrierten Player direkt abspielbar.
   * Vergrößert Datendatei/Export deutlich (Größenwarnung beim Anlegen). Gesetzt
   * ⇒ eingebetteter Video-Fall; schließt sich mit `videoPath` aus.
   * @deprecated v1-Übergang — wird in Schritt 3 durch `items` (video) ersetzt.
   */
  videoData?: string
  /**
   * Ein-/ausblendbare Markierungen ÜBER dem Bild (Backlog #17) — Overlay-Vektor-
   * daten, NICHT ins Bild eingebrannt: jederzeit zeig-/verbergbar und editierbar,
   * Originalbild bleibt unberührt. Koordinaten 0..1 relativ zum Bild, damit sie
   * bei Zoom/Skalierung am Befund sitzen. Additiv & optional (fehlt = keine).
   * @deprecated v1-Übergang — wandert in Schritt 3 an MediaItem.annotations.
   */
  annotations?: Annotation[]
}

/** Feste Annotations-Farben (für unterschiedliche Bildkontraste). 'white' als
 *  Kontrastfarbe auf dunklen Bildbereichen, 'blue' als kräftige Kontrastfarbe auf
 *  hellen/grauen Flächen. Additiv — bestehende Annotationen bleiben gültig. */
export type AnnotationColor = 'red' | 'yellow' | 'green' | 'white' | 'blue'

interface AnnotationBase {
  id: string
  color: AnnotationColor
  /**
   * Ziel-Strichstärke in CSS-Pixeln (Bildschirmstärke). Das Rendern legt den
   * Strich an die DARGESTELLTE Bildgröße an (nicht an die native Auflösung) und
   * rechnet die Zoomstufe heraus → optisch konstant über Bilder UND Zoomstufen.
   * Pro Annotation gespeichert, damit eine spätere Default-Änderung bestehende
   * NICHT springen lässt. Additiv & optional; aufgelöst über resolveStrokePx()
   * (in annotations.ts), das auch ältere Bruchteil-Werte und Altbestand (fehlend)
   * verträglich auf px abbildet.
   */
  strokeWidth?: number
  /**
   * Optionaler Beschriftungstext. Erscheint geordnet im „Markierungen"-Bereich
   * unter den Notizen; im Bild bekommt eine beschriftete Annotation eine kleine
   * Nummer NUR, wenn sie indiziert ist (≥ 2 gleiche Form+Farbe — siehe
   * computeAnnotationIndices). Leer/undefined = unbeschriftet. Additiv & optional.
   */
  label?: string
}

/**
 * Eine Bild-Markierung. Alle Koordinaten sind **0..1, relativ zum Bild** (0,0 =
 * linke obere Ecke, 1,1 = rechte untere). `arrow` als Start→End-Punkt (für den
 * Pfeilkopf), `circle`/`rect` als Bounding-Box (Kreis wird als Ellipse in die
 * Box gezeichnet). Box stets normalisiert (w,h ≥ 0).
 */
export type Annotation =
  | (AnnotationBase & {
      type: 'arrow'
      x1: number
      y1: number
      x2: number
      y2: number
    })
  | (AnnotationBase & {
      type: 'circle' | 'rect'
      x: number
      y: number
      w: number
      h: number
    })

export type Theme = 'dark' | 'light'

/** Sortierschlüssel des Hauptgrids. */
export type SortKey = 'title' | 'date'
/** Sortierrichtung. */
export type SortDir = 'asc' | 'desc'

/** Reihenfolge der Diashow: wie im Grid (aktuelle Sortierung) oder zufällig. */
export type SlideshowOrder = 'grid' | 'shuffle'

/** App-Einstellungen (klein; landen mit im Snapshot). */
export interface Settings {
  /** Datenschutz-/USB-Warnhinweis vom Nutzer bestätigt. */
  disclaimerAccepted: boolean
  /**
   * Willkommens-/Onboarding-Dialog (Fall A, frischer Browser ohne lebende Datei)
   * dauerhaft ausgeblendet. Betrifft NUR den freundlichen Willkommens-Dialog —
   * die deutlichere Warnung bei echten Daten ohne Datei (Fall B) ist bewusst
   * NICHT dauerhaft abschaltbar, damit niemand sie versehentlich verliert.
   */
  startupNoticeDismissed: boolean
  /** Farbschema. Hell ist Default für neue Nutzer. */
  theme: Theme
  /** Sprache der Oberfläche (Texte aus src/i18n). Default 'de'. */
  locale: Locale
  /** Breite der Seitenleiste in px (per Drag verstellbar). */
  sidebarWidth: number
  /**
   * Höhe der festen unteren Befehlszone (Hinzufügen + Werkzeuge) in px, per
   * Drag-Trennlinie zwischen Kategorien und Befehlszone verstellbar. Die
   * Einstellungs-Mini-Leiste (Zahnrad + Theme) liegt darunter und ist davon
   * unberührt.
   */
  sidebarBottomHeight: number
  /**
   * Beim Import lange Dateinamen in Titel + Notizen aufteilen (statt ganzer
   * Name → Titel). Greift einheitlich für Batch-Import und Einzel-Upload/Paste.
   */
  filenameSplitEnabled: boolean
  /** Trennzeichen für die Aufteilung des Dateinamens (Default „-"). */
  filenameSeparator: string
  /** Default-Klappstatus des Notizfelds in der Vollbild-Ansicht (auf-/zugeklappt). */
  notesExpandedByDefault: boolean
  /** Sortierschlüssel des Hauptgrids (Titel oder Datum). */
  sortKey: SortKey
  /** Sortierrichtung des Hauptgrids. */
  sortDir: SortDir
  /**
   * Wenn true, unterscheidet die Suche zusätzlich Groß-/Kleinschreibung
   * (Teilwortsuche bleibt). Default false = Schreibung egal (bisheriges Verhalten).
   */
  searchCaseSensitive: boolean

  // ── Diashow (gemerkte Modus-Wahl + Timer) ──────────────────────────────────
  /** Auto-Intervall in Sekunden (Bereich 2–30). */
  slideshowIntervalSec: number
  /** Reihenfolge: wie im Grid oder zufällig (Shuffle). */
  slideshowOrder: SlideshowOrder
  /** Metadaten beim Start verborgen (aktiver Abruf) statt sichtbar. */
  slideshowMetaHidden: boolean
  /** Zuletzt gewählter Auto-Modus (true = Auto-Weiterschalten, false = manuell). */
  slideshowAuto: boolean
  /**
   * Verhalten im Auto-Modus bei verborgenen Metadaten:
   *  - true (Aufdeck-Drill): Timer deckt erst auf, schaltet dann weiter
   *    (Bild → Intervall → Auflösung → Intervall → nächstes).
   *  - false (Durchblättern): Timer schaltet nur Bilder weiter, Aufdecken manuell.
   */
  slideshowAutoDrill: boolean
}
