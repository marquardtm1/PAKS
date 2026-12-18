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
  /**
   * Beispieltext im leeren Eingabefeld. Fehlt = Standard (bei den
   * Standardfeldern der Beispieltext aus der Sprachdatei); '' = keiner.
   */
  placeholder?: string
  /**
   * Rolle im Übungsmodus: Teil der Frage, Teil der Auflösung oder gar nicht
   * gezeigt. Unabhängig von `hidden` (das betrifft nur das Archiv). Fehlt =
   * Auflösung (siehe practiceRoleOf).
   */
  practiceRole?: PracticeRole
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
 *  - stack:     Stapel aus Schichten (`slices`), blätterbar wie am PACS (#41).
 */
export type MediaKind = 'image' | 'video' | 'video-ref' | 'stack'

/**
 * Eine Schicht eines Stapels: eigene Bilddatei im Bild-Speicher (SHA-256),
 * eigene Markierungen. Alle Schichten eines Stapels haben dieselbe Pixelgröße.
 */
export interface StackSlice {
  id: string
  media: string
  mime: string
  annotations?: Annotation[]
}

/**
 * Ein Element der geordneten Bildfolge eines Falls = eine Serie: Einzelbild,
 * Video, Pfad-Video oder Stapel, beliebig gemischt. Die Bytes liegen NICHT im
 * Fall, sondern inhaltsadressiert im Bild-Speicher: `media` ist der SHA-256 (Hex)
 * der Datei. Annotationen gehören zum einzelnen Bild (bei Stapeln zur Schicht).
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
  /** Serienname, z. B. „T2 ax“ (optional, alle Arten). */
  label?: string
  /** Schichten (nur stack, mindestens eine). */
  slices?: StackSlice[]
  /** Index der Vorschau-Schicht (nur stack); fehlt = mittlere Schicht. */
  cover?: number
  /**
   * Ein-/ausblendbare Markierungen über DIESEM Bild — Overlay-Vektordaten, nicht
   * eingebrannt. Koordinaten 0..1 relativ zum Bild. Fehlt = keine. Bei Stapeln
   * ungenutzt (Markierungen hängen an der Schicht).
   */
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

/**
 * Art eines Pakets — nur zur Anzeige, technisch ist das Format immer gleich.
 * 'template' = Vorlage ohne Fälle (nur Felder und Kategorien).
 */
export type PackageKind = 'cases' | 'classification' | 'department' | 'template'

/** Beschreibende Angaben eines Pakets (in der Paketdatei und im Stand). */
export interface PackageMeta {
  /** Stabil über alle Versionen eines Pakets (daran erkennt PAKS Updates). */
  id: string
  name: string
  kind: PackageKind
  /** Format „Haupt.Neben", z. B. „1.2" (siehe lib/packages/version.ts). */
  version: string
  author: string
  description: string
  license: string
  /** Epoch-ms, zu dem diese Version erstellt wurde. */
  createdAt: number
}

/** Ein installiertes Paket. */
export interface PackageInfo extends PackageMeta {
  /** Epoch-ms der ersten Installation. */
  installedAt: number
  /** Epoch-ms des letzten Updates (fehlt = nie aktualisiert). */
  updatedAt?: number
  /**
   * Quell-IDs von Paket-Fällen, die der Nutzer gelöscht hat — Updates holen sie
   * nicht zurück (wiederherstellbar im Paketverwalter).
   */
  excludedSourceIds: string[]
}

/**
 * Ein selbst erstelltes Paket: Metadaten der zuletzt erstellten Version, damit
 * eine neue Version dieselbe Paket-ID trägt.
 */
export type AuthoredPackage = PackageMeta

/** Eigene Notiz zu einem Paket-Fall (eigene Ebene neben dem Fall, #35). */
export interface PersonalNote {
  text: string
  /** Epoch-ms der letzten Änderung. */
  updated: number
}

// ── Lernstand (v2) ───────────────────────────────────────────────────────────

/** Rolle eines Inhalts im Übungsmodus. */
export type PracticeRole = 'question' | 'answer' | 'none'

/**
 * Aufgabentyp im Übungsmodus. Jetzt nur „selfRating" (Selbstbewertung); später
 * z. B. „detection" (Befund im Bild anklicken).
 */
export type TaskKind = 'selfRating' | 'detection'

/** Karteikasten: was bei „Nicht gewusst“ mit dem Fach geschieht. */
export type PracticeFailRule = 'first' | 'back'

/** Reihenfolge der Karten in einer Sitzung. */
export type PracticeOrder = 'mixed' | 'sorted' | 'box'

/**
 * Wiederholung nicht gewusster Karten in derselben Sitzung: gar nicht · einmal
 * · n-mal (`practiceRepeatTimes`) · bis gewusst. Das Fach bestimmt immer nur
 * der erste Versuch.
 */
export type PracticeRepeat = 'none' | 'once' | 'times' | 'until'

/**
 * Ergebnis einer Antwort im Verlauf. Seit dem Karteikasten (Leitner) nur noch
 * 1 = nicht gewusst und 3 = gewusst; 2 und 4 stammen aus der früheren
 * SM-2-Selbstbewertung (Wieder · Schwer · Gut · Leicht) und bleiben lesbar.
 */
export type ReviewResult = 1 | 2 | 3 | 4

/** Eine protokollierte Antwort im Übungsmodus. */
export interface ReviewEntry {
  /** Epoch-ms. */
  at: number
  /**
   * Bewertungsstufe. Aufgabentypen ohne Selbstbewertung bilden ihr Ergebnis
   * hierauf ab (z. B. Detektion: Treffer → Gut), damit der Verlauf einheitlich bleibt.
   */
  result: ReviewResult
  /** Aufgabentyp. Fehlt = Selbstbewertung. */
  task?: TaskKind
  /** Dauer von der Frage bis zur Antwort in ms. */
  durationMs?: number
  /** Aufgabenspezifische Antwortdaten (z. B. Klickpositionen 0..1 pro Bild). */
  answer?: unknown
  /**
   * false = freies Üben bzw. Aufgabentyp ohne Planung: nur protokolliert, der
   * Wiederholungsplan blieb unverändert. Fehlt = hat den Plan bestimmt.
   */
  scheduled?: boolean
  /** Fach nach dieser Antwort (Karteikasten). Fehlt bei freiem Üben und altem Verlauf. */
  box?: number
}

/**
 * Lernstand eines Falls. Liegt bewusst NICHT im Fall, sondern in
 * Snapshot.learning (caseId → LearningState): Paket-Fälle sind schreibgeschützt,
 * der Lernfortschritt aber gehört dem Nutzer.
 */
export interface LearningState {
  /** Alle Antworten, chronologisch. */
  reviews: ReviewEntry[]
  /**
   * Fach im Karteikasten (1 … Anzahl Fächer). Fehlt = neue Karte (noch nie
   * geplant geübt). Liegt die Zahl über der eingestellten Fächerzahl, zählt
   * die Karte als im letzten Fach (die Zahl bleibt gespeichert).
   */
  box?: number
  /**
   * Zeitpunkt der letzten geplanten Wiederholung (Epoch-ms). Fällig ist die
   * Karte ab Tagesbeginn(lastAt) + Abstand ihres Fachs — berechnet, nicht
   * gespeichert, damit geänderte Abstände sofort wirken.
   */
  lastAt?: number
  // ── Frühere SM-2-Planung: nur noch gelesen (Übertragung in Fächer beim Laden,
  // leitner.ts), nie mehr geschrieben. ──────────────────────────────────────
  /** @deprecated SM-2: nächster Termin (Epoch-ms). */
  due?: number
  /** @deprecated SM-2: Abstand in Tagen. */
  intervalDays?: number
  /** @deprecated SM-2: Leichtigkeitsfaktor. */
  ease?: number
  /** @deprecated SM-2: Anzahl geplanter Antworten. */
  reps?: number
  /** @deprecated SM-2: Anzahl vergessener Wiederholungen. */
  lapses?: number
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
}

/** Feste Annotations-Farben (für unterschiedliche Bildkontraste). 'white' als
 *  Kontrastfarbe auf dunklen Bildbereichen, 'blue' als kräftige Kontrastfarbe auf
 *  hellen/grauen Flächen. Additiv — bestehende Annotationen bleiben gültig. */
export type AnnotationColor = 'red' | 'yellow' | 'green' | 'white' | 'blue'

interface AnnotationBase {
  id: string
  color: AnnotationColor
  /**
   * Als „Lösung" gekennzeichnet (z. B. der Befund, den ein Detektions-Training
   * finden lassen soll). Fehlt = gewöhnliche Markierung.
   */
  solution?: boolean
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
  /**
   * Text im Bild: linke obere Ecke an `x,y`; der Text selbst ist `label`,
   * `size` die Schrifthöhe als Anteil der langen Bildkante (wächst beim Zoomen
   * mit, fehlt = mittel). Additiv — ältere Stände bleiben gültig.
   */
  | (AnnotationBase & {
      type: 'text'
      x: number
      y: number
      size?: number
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

  // ── Übungsmodus (Karteikasten) ─────────────────────────────────────────────
  /**
   * Abstand je Fach in Tagen (3–10 Fächer, streng aufsteigend); die Länge ist
   * die Zahl der Fächer. Vorgabe 1, 2, 4, 8, 16.
   */
  practiceBoxDays: number[]
  /** „Nicht gewusst“: zurück in Fach 1 ('first', klassisch) oder ein Fach zurück ('back'). */
  practiceOnFail: PracticeFailRule
  /** Reihenfolge in der Sitzung: gemischt · wie die Sammlung sortiert ist · nach Fach. */
  practiceOrder: PracticeOrder
  /** Karten pro Sitzung (Vorgabe im Start-Dialog). */
  practiceSessionSize: number
  /** Höchstens so viele neue Karten pro Sitzung (nur auf freie Plätze). */
  practiceNewPerSession: number
  /** Nicht gewusste Karten in der Sitzung wiederholen (Vorgabe: einmal). */
  practiceRepeat: PracticeRepeat
  /** Wie oft bei `practiceRepeat: 'times'` (2–9). */
  practiceRepeatTimes: number
  // ── Stapel (#41) ────────────────────────────────────────────────────────────
  /**
   * „Stapel durchblättern“ in Großansicht und Diashow: an = das Mausrad blättert
   * bei Stapeln die Schichten (statt den Fall zu wechseln). Vorgabe an (man
   * geht intuitiv in die Großansicht und scrollt); Taste S schaltet aus. Bleibt
   * über Fälle und Sitzungen hinweg. Früher hieß der Schalter `stackWheel`
   * (Vorgabe aus); der alte Wert wird bewusst nicht übernommen, damit er
   * auch für bestehende Einstellungen an ist.
   */
  stackScroll: boolean
  /** Rolle des Titels bei Bild-/Videofällen (meist die Diagnose → Auflösung). */
  practiceTitleRoleMedia: PracticeRole
  /** Rolle des Titels bei Textfällen (z. B. „Fazekas-Klassifikation" → Frage). */
  practiceTitleRoleText: PracticeRole

  // ── Sync-Ordner ────────────────────────────────────────────────────────────
  /**
   * Unterordner „Eingang" im Sync-Ordner auf neue Bild-/Videodateien prüfen
   * (beim Start, Verbinden und Zurückkehren ins Fenster). Standard an.
   */
  inboxEnabled: boolean
}
