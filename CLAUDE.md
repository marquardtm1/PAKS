# CLAUDE.md – PAKS

> **Dieses Projekt ist unabhängig von der Strukturen-App.**
> Kein gemeinsamer Code, kein gemeinsames Supabase, kein gemeinsames Deployment.
> Bei Unklarheiten: PAKS ist ein separates Produkt.
> Einzige Verbindung: das **Konto** im Hub (Monorepo `neurorad-strukturen-app`, `apps/hub`) — PAKS fragt dort nur den Tarif ab (siehe „Konto & Tarif“).

---

## Was ist PAKS?

**PAKS** = **P**ersonal **A**rchive & **K**nowledge **S**ystem. Der Name ist eine bewusste augenzwinkernde Verballhornung von **PACS** (Picture Archiving and Communication System, das klinische Bildsystem der Radiologie): klingt fast identisch, ist durch das K aber als eigenständiges, privates Gegenstück erkennbar. Botschaft: nicht das schwere Klinik-System für Patientendaten, sondern das eigene, leichte, lokale Bild- und Wissensarchiv. Das Wortspiel zündet im radiologischen Kontext sofort. UI-Wortmarke immer mit Auflösung führen („PAKS – Personal Archive & Knowledge System"), um Abgrenzung von der gleichnamigen Motorola-System-App und Gastro-App zu wahren.

Eine **lokal-first Web-App** für Radiologen zum Anlegen, Taggen und Wiederholen eigener Fallbilder (Screenshots). Kein eigenes Backend, kein Cloud-Sync. Alle Daten bleiben im Browser (IndexedDB) bzw. im vom Nutzer gewählten Sync-Ordner. **PAKS liegt komplett hinter der Anmeldung** (auch Gratis; Entscheidung 2026-12-19, vorher ab 2026-12-16 „ohne Konto nur Ansicht“): ohne Anmeldung nur der Anmeldebildschirm. Mit Konto fragt PAKS beim Hub nur den Tarif ab — Fälle und Bilder gehen nie ans Konto.

Drei Use Cases:
1. **Spaced Repetition** – eigene Fälle aktiv wiederholen
2. **Persönliches Bildarchiv** – schneller Zugriff auf eigene Referenzbilder statt PACS-Suche
3. **Kuratierte Basisbibliothek** – vorkuratierte Normalbefunde aus eigenem Material als Seed

---

## Tech Stack

- **Build-Tool:** Vite
- **Framework:** React (gewählt wegen Nähe zum Strukturen-App-Layout, das ebenfalls React ist, und wegen wachsender Interaktivität: Filter, Vergrößerung, Tag-Verwaltung, später Spaced Repetition)
- **Styling:** CSS custom properties / Tailwind (analog Strukturen-App, falls dort verwendet) — kein schweres UI-Framework
- **Storage (v2):** Primär ein **Sync-Ordner** über die File System Access API (Weg B, `showDirectoryPicker`): `paks.json` (Stand) + `media/<sha256>.<endung>` (Bilder/Videos, inhaltsadressiert). Jede Änderung landet sofort im Ordner; der Ordner kann auf einem USB-Stick liegen und ist kopierbar (Stick → PC, PC → PC). Nur Chromium (Chrome, Edge), nicht Firefox/Safari. Details: Abschnitt „Datenmodell & Speicherung (v2)".
  - **Fallback / universelles Fundament:** **ZIP-Sicherung** (Weg A, fflate) mit derselben Struktur (`paks.json` + `media/`) — für Firefox/Safari, Backups und Gerätewechsel. Entpackt ist eine Sicherung zugleich ein gültiger Sync-Ordner.
  - **IndexedDB** (`paks-v2`) ist der immer vorhandene Spiegel im Browser (Stand + Bild-Dateien); bei verbundenem Ordner wird doppelt geschrieben.
- **Tests:** Vitest (Node-Umgebung, `fake-indexeddb`), Schwerpunkt Speicherschicht, ZIP-Round-trip, Schreibschutz, `stripForSharing`. Lint + Typprüfung + Tests laufen im Pre-Commit-Hook und im Build.
- **Deployment:** statische SPA, gehostet; **master geht sofort live**. Der Sync-Ordner kann auf einem USB-Stick liegen.
- **Kein eigenes Backend, keine Server-Datenbank.** Nach außen gehen nur: Tarifabfrage beim Hub (`VITE_HUB_URL`), Anmelden/Abmelden als Seitenwechsel zum Hub, Links auf Rechtstexte (`VITE_LEGAL_BASE_URL`) und Feedbackformular (`VITE_FEEDBACK_URL`). Fälle, Bilder, Notizen und Lernstand nie.

> **Kein Cloud-Sync.** Bewusst ausgeschlossen wegen Datenschutz (Gesundheitsdaten). Geräte-Übertragung läuft ausschließlich über den kopierbaren Sync-Ordner (Weg B) bzw. die ZIP-Sicherung (Weg A) — beides ohne Server, volle Kontrolle beim Nutzer.

> **USB-Stick-Warnhinweis (in der App anzeigen):** Ein verlorener Stick mit Fallbildern ist ein reales Risiko. Nutzer ist verantwortlich, nur anonymisierte Screenshots (kein Patientenbezug) abzulegen.

> Hinweis: Der Prototyp (`paks_prototype.html`) ist bewusst Vanilla JS / Single-File — er dient nur als funktionale und visuelle Referenz. Die echte App wird in Vite + React neu aufgebaut, nicht aus dem Prototyp portiert.

---

## Datenmodell & Speicherung (v2)

Seit dem v2-Umbau (Branch `v2-datenmodell`, Dezember 2026). **Keine Migration von v1:** v2 startet leer; v1-Daten im Browser (Datenbanken `paks`, `paks-filehandle`) werden beim ersten Start still verworfen (`discardLegacyStorage`), alte JSON-Sicherungen lassen sich nicht laden.

- **Fall (`Case`):** `items: MediaItem[]` (Bildfolge; leer = **Textfall**), `fields: Record<feldId, string>`, `groupValues`, `freeTags`, `origin` (`own` | `package` mit `packageId/packageVersion/sourceId`). Markierungen hängen **pro Bild** am `MediaItem` (`annotations`).
- **Bilder:** inhaltsadressiert über SHA-256 (`MediaItem.media`, `poster`); die Bytes liegen NICHT im Stand, sondern im Bild-Speicher (`mediaService`: IndexedDB + optional Ordner-Spiegel). Dieselbe Datei wird nur einmal abgelegt.
- **Felder (`FieldDef`):** frei definierbare Textfelder (Name, Reihenfolge, ein-/mehrzeilig, Höhe, Platzhalter, ausgeblendet, privat). Standardfelder „Beschreibung" (`field-description`) und „Notizen" (`field-notes`, goldgelb, Filter „Mit Notizen") sind normale, umbenenn-/ausblendbare Felder. Platzhalter fehlt = Beispieltext aus der Sprachdatei; `''` = keiner.
- **Lernstand:** `Snapshot.learning` (caseId → `LearningState`: Fach `box` + letzte geplante Wiederholung `lastAt` (Karteikasten, #6; alte SM-2-Felder nur gelesen) + Verlauf `reviews` mit Ergebnis, Fach, Übungsart, Dauer, optionalen Antwortdaten, `scheduled`), bewusst **neben** dem Fall, damit Paket-Fälle schreibgeschützt bleiben können. Lernstände (und eigene Notizen) gelöschter Fälle entfernt `pruneOrphans`. **Globales Rückgängig/Wiederherstellen dreht den Lernstand nicht zurück** (`restoreForUndo`; nur die Rücknahme eines ganzen Stands, z. B. Sicherung laden, stellt ihn exakt wieder her) — die Übungssitzung hat ihren eigenen Rückgängig-Verlauf.
- **Übungs-Rollen:** `FieldDef.practiceRole` (`question` | `answer` | `none`, fehlt = Auflösung; unabhängig von „ausgeblendet"); Titel-Rolle je Falltyp in `settings.practiceTitleRoleMedia`/`practiceTitleRoleText`; `Annotation.solution` kennzeichnet Lösungs-Markierungen (für die spätere Übungsart „Befund finden").
- **Zentrale Schutzregeln** (`integrity.ts`, in `applyMutation` für JEDEN Änderungsweg): Paket-Fälle sind **inhaltlich schreibgeschützt** (Titel, Felder, Bilder samt Markierungen, Herkunft) — **Tags bleiben änderbar** (Kategorie-Operationen wirken auf alle Fälle), Löschen erlaubt. Ganze Stände (`MutationOptions.replaceAll`: Sicherung laden, Ordner-Stand übernehmen, Paket installieren/aktualisieren/deinstallieren) umgehen den Schutz. Ebenfalls in `applyMutation`: `trackDeletedPackageCases` merkt gelöschte Paket-Fälle im Paket (`excludedSourceIds`), `pruneOrphans` entfernt Lernstand und eigene Notizen ohne Fall.
- **Weitergabe:** `stripForSharing()` (`sharing.ts`) ist der EINZIGE Weg nach außen (Pakete, Bild-Export): entfernt private Felder samt Werten und verwaiste Feldwerte, lässt Paket-Fälle anderer Autoren und Video-Pfadverweise zurück, neutralisiert die Herkunft, entfernt `fileModified`, gibt nur die gewählten Kategorien (und optional freie Stichwörter) mit. Lernstand und eigene Notizen sind nie Teil der Weitergabe. Markierungen gehen vollständig mit (inkl. `solution`). **Ausgeblendet ≠ privat.** Sicherung und Sync-Ordner enthalten dagegen bewusst alles (eigene Daten).
- **Sync-Ordner (Weg B, `persistence/folder.ts`):** ein Knopf „Ordner wählen …". `inspectFolder` prüft vor dem ersten Schreiben: ein entpacktes Paket (`paket.json`) wird abgelehnt (Hinweis auf „Paket installieren"), in einen belegten Ordner ohne `paks.json` wird nur nach Rückfrage geschrieben (Systemdateien wie `Thumbs.db` zählen nicht). Leerer Ordner → Stand + Bilder werden hineingeschrieben; Ordner mit `paks.json` → Abgleich, bei Abweichung Konflikt-Dialog (Ordner- oder Browser-Stand). Schreibreihenfolge: **erst Bilder, dann `paks.json`** (Stand verweist nie auf fehlende Datei). Bilder nur im Ordner werden im Hintergrund in den Browser geholt. Schreibfehler (Stick weg) → Status „Schreibfehler", Daten bleiben im Browser, fehlende Bilder werden beim nächsten erfolgreichen Schreiben nachkopiert. Nach Neustart muss das Schreibrecht per Klick neu erteilt werden (Reconnect-Band).
- **Eingang (`Eingang/`) und Änderungen von außen:** siehe #40 und #39.
- **Aufräumen nicht verwendeter Bilder** (Browser + Ordner) nur **ohne Rückgängig-Verlauf** — praktisch beim Start bzw. beim Verbinden direkt danach; in der laufenden Sitzung abgelegte Dateien bleiben immer stehen (Formular-Entwürfe).
- **ZIP-Sicherung (Weg A, `persistence/backup.ts`):** `paks-sicherung-<Datum>.zip` = `paks.json` + `media/`; Bilder ungepackt (level 0). Beim Laden wird jede Datei gegen ihren SHA-256 geprüft; fehlende/beschädigte Bilder werden gemeldet. Laden zeigt zuerst einen **Auswahl-Dialog** wie der Konflikt-Dialog (#37, gemeinsame Komponente `StateChoiceDialog`): Karten **Sicherung** / **Aktueller Browser-Stand** mit Fallzahl, Datum und „nur hier vorhanden“, keine Vorauswahl, „Übernehmen“ erst nach der Wahl, fehlende Bilder als Warnung (`lib/backupChoice.ts` + `BackupChoiceHost` in AppShell). Bei „Sicherung“ erst die Bilder, dann der Stand (`replaceAll`, rückgängig machbar).
- **Undo:** `UNDO_LIMIT = 50` (Fälle tragen keine Bild-Bytes mehr, daher günstig).

## Pakete

Branch `pakete` (Dezember 2026). Ein Paket bündelt eigene Fälle (oder nur Felder + Kategorien) zur Weitergabe; Empfänger installieren es als **schreibgeschützte Paket-Fälle**. Code: `src/lib/packages/` (rein, getestet), `packageActions.ts`, `PackageCreateDialog` / `PackageInstallDialog` / `PackageManager`.

- **Paketdatei (`packageFile.ts`):** `paket-<name>-<version>.zip` = `paket.json` (Marke `paks.package`, `formatVersion` 1, `meta`, `fieldDefs`, `tagGroups`, `cases`) + `media/<sha256>.<ext>` (gleiche ZIP-Bausteine wie die Sicherung, `zipMedia.ts`; beim Lesen per SHA-256 geprüft). Neuere Formatversion → abgewiesen; künftige Erweiterungen additiv. Verwechslungsschutz in beide Richtungen (Sicherung als Paket / Paket als Sicherung).
- **Metadaten (`PackageMeta`):** `id` (stabil über alle Versionen, `randomUUID`), Name, Art (`cases` Fallpaket · `classification` Klassifikation · `department` Abteilungsbestand · `template` Vorlage ohne Fälle; nur Anzeige), Version **„Haupt.Neben"** (`version.ts`), Autor, Beschreibung, Lizenz (Pflicht), `createdAt`.
- **Erstellen (Symbolleiste → Pakete → „Paket erstellen …"):** Inhalt entsteht AUSSCHLIESSLICH über `stripForSharing` (`createPackage`). Quelle = Auswahl bzw. aktuelle Ansicht; Kategorien abwählbar, freie Stichwörter optional. Vorschau nennt zurückbleibende Paket-/Pfad-Fälle und private Felder. Pflicht-Häkchen Anonymisierung + Weitergaberecht. Lizenz-Vorschlag nur „Eigenes Material, alle Rechte vorbehalten" + freie Eingabe (**keine nicht-kommerziellen Inhalte**, siehe #7/#38). Selbst erstellte Pakete merkt `Snapshot.authoredPackages` → „Neue Version von …" übernimmt Paket-ID und Angaben und schlägt die nächste Nebenversion vor; globales Rückgängig dreht diese Liste nicht zurück.
- **Installieren / Aktualisieren (Symbolleiste → Pakete → „Paket installieren …", `install.ts`):** erst Vorschau (`planInstall`: neu / Aktualisieren / gleiche Version / Rückstufung mit Warnung; neue, geänderte, unveränderte, entfallende Fälle; neue Felder/Kategorien; fehlende Bilder; Warnung beim eigenen Paket), dann erst Bilder ablegen, dann `applyInstall` als ganzer Stand (`replaceAll`). Strg+Z nimmt Installieren/Aktualisieren/Deinstallieren zurück, **dreht aber den Lernstand und die selbst erstellten Pakete nicht zurück** — exakte Rücknahme (`MutationOptions.fullUndo`) gibt es nur beim Laden einer Sicherung.
  - **Feste Fall-ID `pkg:<paketId>:<quellId>`** (`ids.ts`) → Lernstand und eigene Notiz überstehen jedes Update.
  - **Felder** über die ID abgeglichen (fehlende angelegt inkl. Übungs-Rolle, vorhandene bleiben wie eingestellt); **Kategorien** über den Namen (ohne Groß-/Kleinschreibung; Werte ergänzt, unbekannte Gruppen angelegt, ID-Kollisionen aufgelöst) — danach gehören sie dem Nutzer.
  - **Update:** Inhalt aus der neuen Version, **Tags des Nutzers bleiben unverändert**, neue Fälle bekommen die Paket-Tags, **entfallene Fälle werden entfernt** (auch mit Lernstand/eigener Notiz — die Vorschau nennt sie rot), vom Nutzer gelöschte (`excludedSourceIds`) bleiben weg.
- **Paketverwalter (Einstellungen → Pakete):** Liste mit Version, Art, Autor, Fallzahl, Datum, Lizenz; „Aktualisieren …", „Gelöschte wiederherstellen …" (fragt nach der Paketdatei, `restoreExcluded`), „Deinstallieren" (Rückfrage mit Fallzahl; Fälle samt Lernstand/Notiz weg, Felder und Kategorien bleiben; rückgängig machbar).
- **Paket-Fälle in der Oberfläche:** Paket-Abzeichen auf der Kachel (Tooltip Paketname); Formular gesperrt (Titel/Felder nur lesbar, keine Bilder), änderbar nur Kategorien, freie Stichwörter und die **eigene Notiz** (#35) — eine Mutation. Lightbox: kein Zeichnen, Beschriftungen/„Lösung" nur Anzeige, Schloss mit Paketname. Seitenleiste „Herkunft" (nur mit installierten Paketen): Eigene Fälle / je Paket.
- **Eigene Notizen (#35):** `Snapshot.personalNotes` (caseId → `{ text, updated }`), neben dem Fall wie der Lernstand; zählt für Suche, Filter „Mit Notizen" und die Auflösung beim Üben. Globales Rückgängig nimmt Notizänderungen zurück (anders als den Lernstand). In Sicherung/Sync-Ordner enthalten, nie in Paketen.
- **Offen:** Bindung verkaufter Pakete an das Konto (#38); Basisbibliothek als Paket (#7).

---

## Konto & Tarif (Beta, Branch `beta`)

Seit dem Beta-Start (Dezember 2026) hat PAKS ein Konto über den Hub (Monorepo `neurorad-strukturen-app`, `apps/hub`, my.…). **PAKS liegt komplett hinter der Anmeldung, auch im Gratis-Tarif** (Entscheidung 2026-12-19; vom 16. bis 19.12. war PAKS ohne Konto eine Ansicht mit Willkommensfällen). Fälle, Bilder und Lernstand verlassen den Browser weiterhin nie; nach außen geht nur die Tarifabfrage.

- **Hub-Abfrage (`lib/plan/hubClient.ts`):** `GET <VITE_HUB_URL>/api/paks/berechtigung` mit `credentials: 'include'` (gemeinsames Session-Cookie der Domain). Nur eine gültige 200-Antwort zählt; 503, kein Netz, CORS-Sperre → „unbekannt“, nie „abgemeldet“. Anmelden = Seitenwechsel zu `/login?redirect=…`, Konto erstellen = `/registrierung?redirect=…` (Rücksprung auch über den Bestätigungslink der E-Mail), Abmelden = POST-Formular an `/abmelden`. „Tarife ansehen“ = Seitenwechsel im selben Tab zu `/kaufen/paks?redirect=…` (vorher sofort speichern); nach dem Kauf führt die Danke-Seite mit „Zu PAKS“ zurück, PAKS lädt neu und fragt den Tarif dabei ab. Ohne `VITE_HUB_URL` kein Konto (dann Gratis). Im Hub muss `NEXT_PUBLIC_PRODUCT_URLS` `paks=<PAKS-Adresse>` enthalten (CORS).
- **Stand und Karenz (`lib/plan/entitlement.ts`, rein, getestet):** letzte erfolgreiche Antwort in `localStorage` (`paks.entitlement.v1`), **nicht** im Snapshot (geht nicht mit Sicherung/Sync-Ordner mit). Geltender Rang:
  - **Nicht angemeldet (Rang −1):** noch nie in diesem Browser angemeldet (oder in PAKS abgemeldet), auch solange der Hub nie geantwortet hat → Anmeldebildschirm.
  - **Einmal angemeldet (`hasAccount`):** dauerhaft mindestens Gratis — auch offline und auch, wenn der Hub später „nicht angemeldet“ meldet (abgelaufene Sitzung, Abmelden in einer anderen App). Zurück zum Anmeldebildschirm **nur durch Abmelden in PAKS** (löscht den gespeicherten Tarif-Stand).
  - **Bezahlter Tarif:** bis **14 Tage** nach der letzten Prüfung, höchstens bis `gueltigBis` (Beta-Freischaltung); danach Gratis, nie „nicht angemeldet“. Gelöscht wird nie etwas.
- **Sperr-Matrix (`lib/plan/features.ts`):** einzige Stelle für Tarif-Regeln. `PLAN_TIERS` (nicht angemeldet −1, Kostenlos 0, Plus 2; Rang 1 frei), `FEATURE_MIN_RANK` (`inbox`, `scheduledPractice`, `packageCreate`, `packageInstall`, `pptxExport` → alle Gratis; Entscheidung 2026-12-19: **Gratis und Plus unterscheiden sich nur in der Fallzahl**), `CASE_LIMITS` (nicht angemeldet 0 als Sicherung, Gratis 50 eigene Fälle, ab Rang 1 unbegrenzt; Paket-Fälle und Willkommens-Fall zählen nicht). Weitere Tarife = Konfiguration (einen Funktions-Hinweis „Verfügbar mit …“ für Konten gibt es seitdem nicht mehr; bei einer künftigen Funktionssperre wieder einbauen). Nie gesperrt: freies Üben, Sicherung speichern/laden, Sync-Ordner, Löschen, Rückgängig.
- **Oberfläche:** `PlanProvider` (außen um `StoreProvider`), `usePlan()` / `useCan(feature)` aus `store/planContext.ts`. Abfrage beim Start und bei Rückkehr ins Fenster (höchstens alle 15 Min.). Einstellungen → **Konto** (`AccountSettings`): Anmeldestand, Tarif mit Hinweis zu Ablauf/Frist, eigene Fälle von Grenze, zuletzt geprüft, Erneut prüfen, Anmelden (vorher sofort speichern, `useSaveBeforeLeaving`), Abmelden über die Rückfrage `LogoutDialog`. Einstellungen → **Rechtliches** (`LegalSettings`). Beta-Abzeichen, „Feedback geben“ und Konto-Knopf in der Symbolleiste (#42; Tarifname), Sicherungs-Erinnerung als Band.
- **Fall-Grenze (`lib/plan/caseLimit.ts`, in `applyMutation` für JEDEN Änderungsweg):** eine Mutation, die die Zahl eigener Fälle über die Grenze hebt, wird ganz verworfen (kein halber Import). Über der Grenze nur lesen: eine Mutation, die Inhalt eigener Fälle ändert, wird ganz verworfen (sonst ginge beim Zusammenführen von Duplikaten Übernommenes verloren); erlaubt bleiben Löschen, Tags, eigene Notiz, Lernstand, Einstellungen, Kategorien, Felder, Sicherung, Sync-Ordner. Ganze Stände (`replaceAll`) und Rückgängig/Wiederherstellen sind nicht begrenzt. Nicht angemeldet ist die Grenze 0 (nur Sicherung; die App ist dann gar nicht zu sehen). Verwirft der Store etwas, öffnet er den Sperr-Hinweis.
- **Sperren in der Oberfläche:** Hinweise nur auf Klick (`PlanLockDialog`, `usePlan().requestLock`, `useFeatureGate()`), **keine Schlösser** an Einträgen (seit 2026-12-19). Funktionen sind mit Anmeldung alle frei (`useFeatureGate` bleibt für künftige Sperren). Fall-Grenze: `useCaseLimit()`; „Fall hinzufügen“, „Importieren“ und Ablegen im Fenster laufen über `withAddCase` (AppShell) und zeigen an der Grenze den Hinweis; der Import-Dialog nennt die freien Plätze und sperrt bei zu großer Auswahl; über der Grenze Band „Nur lesen“ (`PlanLimitBanner`), Formular und Großansicht eigener Fälle gesperrt wie bei Paket-Fällen.
- **Anmeldebildschirm (`SignInScreen`, Entscheidung 2026-12-19):** `AccessGate` in `App.tsx` entscheidet über `accessState` (`lib/plan/gate.ts`, rein, getestet): angemeldet (`hasAccount`) oder kein Hub → App; nie angemeldet und erste Abfrage läuft → „Anmeldung wird geprüft …“; sonst Anmeldebildschirm mit Wortmarke, „Anmelden“, „Kostenloses Konto erstellen“, bei nicht erreichbarem Hub Hinweis und „Erneut versuchen“, Links zu AGB/Datenschutz/Impressum. Liegen Fälle auf dem Gerät (ohne Willkommens-Notiz, `storedCaseCount`), zusätzlich **„Sicherung speichern“** und **„Daten löschen …“**, sonst nichts. Der Stand wird geladen, der Sync-Ordner aber erst nach der Anmeldung verbunden (danach wieder wie gewohnt), kein Aufräumen, keine Dialoge.
- **Willkommens-Notiz erst nach der ersten Anmeldung:** ein neuer Browser startet mit `createStartSnapshot` (Felder und Kategorien, keine Fälle). Nach der Anmeldung und sobald feststeht, welcher Stand gilt (gemerkter Ordner verbunden), legt der Store die Notiz an, wenn der Stand keine Fälle hat (`welcomeStep`, `withWelcomeNote`, kein Rückgängig-Schritt); gemerkt in `settings.welcomeAdded` (geht mit Sicherung/Ordner mit, kommt also nicht wieder). `AnonymizationDialog` fragt wie bisher einmal vor dem ersten eigenen Fall.
- **Abmelden (`LogoutDialog`, `usePlan().requestLogout`):** Rückfrage „Daten auf diesem Gerät behalten“ (sofort speichern, abmelden; nach der nächsten Anmeldung ist alles wieder da, auch der Sync-Ordner) oder „Daten von diesem Gerät löschen“ (gemeinsam genutzte Rechner) → `WipeDataDialog`: nennt die Fallzahl, bietet „Sicherung speichern“ an, dann „Löschen und abmelden“. Gelöscht werden (`StoreProvider.wipeDevice` → `lib/persistence/wipe.ts`) Stand und Bilder (`paks-v2`), der gemerkte Ordner (`paks-v2-handles`; der Ordner selbst bleibt) und alle `paks…`-Schlüssel in local/sessionStorage außer `paks-theme`; vorher hört der Store auf zu schreiben. Derselbe Dialog hinter „Daten löschen …“ auf dem Anmeldebildschirm (danach Neuladen).
- **Konto-Tab:** abgelaufene Sitzung → Hinweis „weiterhin Gratis“; „Abmelden“ auch dann (einziger Weg zum Anmeldebildschirm).
- **AGB-Zustimmung (2026-12-17):** Die Tarifabfrage liefert zusätzlich `agb` (`aktuell` | `veraltet` | `fehlt`, null = nicht angemeldet/unbekannt), gemessen an der Fassung, die PAKS verlangt (Hub: `@nrr/auth/agb`, `AGB_ZUSTIMMUNG_AB.paks` = 2026-12-19, Fassung mit C9.1 Paket-Fälle in Vorträgen; vorher 2026-12-16, Teil C). Bei `veraltet`/`fehlt` zeigt `ConsentNoticeBanner` ein Band mit „AGB ansehen und zustimmen“ (Seitenwechsel zu `<Hub>/zustimmung?redirect=…`, vorher sofort speichern) und „Später“ (für die Sitzung, `sessionStorage`). **Gesperrt wird nichts.** Der Stand liegt nur im Speicher (`PlanProvider`, `usePlan().consentNotice`), nicht in localStorage; ältere Hubs ohne das Feld → kein Band. Ein STRUKTUR-Kunde mit Zustimmung vom 03.10.2026 sieht das Band und stimmt in PAKS der aktuellen Fassung zu.
- **Vor dem Merge nach master:** Der Hub mit `/api/paks/berechtigung` und der Registrierung samt AGB-Häkchen muss live sein und `VITE_HUB_URL` in der Hosting-Umgebung gesetzt; Rechtstexte, Kaufseite und Paddle müssen stehen (Entscheidung 2026-12-16). Bestandsnutzer ohne Konto sehen danach nur den Anmeldebildschirm (mit „Sicherung speichern“/„Daten löschen“), bis sie sich anmelden (kein Übergang nötig: live nutzt PAKS nur der Entwickler, mit Konto).
- **Nach dem Deploy (Merge `beta` → master) prüfen:** Der pdf.js-Worker (`assets/pdf.worker.min-*.mjs`) wird mit Content-Type JavaScript ausgeliefert (`text/javascript` bzw. `application/javascript`; Netzwerk-Tab oder `curl -I`), und der PowerPoint-Import mit „Übernehmen als: Ganze Folie“ funktioniert auf der Live-Seite (Präsentation + PDF wählen, Vorschau der Folienbilder erscheint, Import legt die Folienbilder an; #44).

## Aktueller Stand

Ein funktionierender Prototyp existiert als einzelne HTML-Datei (`radlearn_prototype.html`). Dieser enthält:

- Fall anlegen mit Bild-Upload (drag & drop), Titel, Modalität, Region, Beschreibung, persönliche Notizen, freie Tags
- Dateiname kann automatisch als Titel übernommen werden
- Diashow-Modus mit 5 Beschriftungs-Modi: Verborgen / Aufdecken / Einblenden / Darunter / Immer (in der App seit #36 anders gelöst)
- Stichwort-Galerie: alle Bilder zum selben Tag nebeneinander
- Volltextsuche (Titel, Beschreibung, Notizen, Tags)
- Sidebar-Filter nach Modalität / Region / „Mit Notizen"
- Kachel- und Listenansicht
- Tastaturnavigation in der Diashow (←→, Space, Esc)
- Clipboard-Paste (Strg+V): Screenshot mit OS-Tool machen, direkt ins Upload-Feld einfügen
- Reine Notizen (ohne Bild): eigener „Notiz"-Button, Text-Kachel-Layout, Filter „Reine Notizen". Erscheinen NICHT in der Diashow (nur Bild-Fälle). Beide Textfelder (Beschreibung + Notizen) sind durchsuchbar.
- Demo-Daten beim ersten Start

---

## Nächste Feature-Prioritäten

> **Status-Legende:** ✅ erledigt · 🟡 teilweise · ❌ offen. Stand: 2026-12-18 (v2-Umbau, Übungsmodus, Pakete, Symbolleiste, Stapel, Nutzertest-Ergebnisse).
> Der Status spiegelt den tatsächlichen Code-Stand; die Priorisierung der noch
> offenen Punkte bleibt wie nummeriert.

### 1. Konfigurierbares Tag-System (höchste Priorität) — ✅ ERLEDIGT
Nutzer definiert selbst Tag-Gruppen:
- Gruppe hat: Name, Farbe (Hex), optional Pflichtfeld ja/nein
- Innerhalb einer Gruppe: beliebige Werte (Freitext oder vordefinierte Liste)
- Standard-Gruppen beim ersten Start: „Modalität" (blau) und „Region" (grün) – entsprechen den bisherigen hardcodierten Feldern
- Freie Tags (ohne Gruppe) bleiben weiterhin möglich
- UI: Einstellungs-Modal „Tag-Gruppen verwalten"
- Sidebar und Karten passen sich dynamisch an die definierten Gruppen an

### 2. Import des eigenen Bestands (hohe Priorität — erster echter Nutzen) — ✅ WEITGEHEND ERLEDIGT
Ordner mit bereits benannten, getaggten Screenshots auf einmal einlesen. Dateiname → Titel. Das aktiviert brachliegende Sammlungen (der akute Schmerzpunkt) und liefert sofort Wert beim ersten Start.

> **Stand:** Mehrfach-Upload / Drag&Drop erledigt; **Dateien aus dem Explorer direkt ins Fenster ziehen** (`WindowFileDrop` + `lib/fileDrop.ts`): Fläche „Dateien hier ablegen", eine Bild-/Videodatei → Fall-Formular (Video: Register Video, einbetten), mehrere Bilder → Import-Dialog (Videos daneben bleiben liegen, mehrere Videos allein → Hinweis „einzeln ablegen"), andere Dateitypen → Hinweis; interne Drags (eigene MIME-Typen) unberührt; bei offenem Dialog/Großansicht/Diashow/Übung greift nur dessen Ablagefläche, sonst wird das Ablegen gesperrt (Browser öffnet die Datei nie anstelle der App); Dateiname→Titel inkl. konfigurierbarem Aufteilen (Titel + Notizen, Trennzeichen wählbar, Settings). Datei-Datum (`fileModified`) wird beim Import mitgespeichert. **Offen:** echtes *Ordner*-Einlesen (Verzeichnis-Picker) — aktuell nur Mehrfach-Dateiauswahl.

### 3. Datendatei & Geräte-Übertragung (Weg B + Fallback) — ✅ ERLEDIGT (v2: Ordner statt Datei)

> **Stand (v2):** Weg B = **Sync-Ordner** (`paks.json` + `media/`), Weg A = **ZIP-Sicherung** mit derselben Struktur — siehe „Datenmodell & Speicherung (v2)". Laden einer Sicherung *ersetzt* den Stand (kein Merge). **Offen (bewusst):** Zusammenführen zweier Stände (Merge via ID) statt Entweder-oder im Konflikt-Dialog. Die Punkte unten sind die ursprüngliche Planung (Einzeldatei/JSON) und historisch.

- **Weg B (primär):** File System Access API — App wählt beim Start eine Datendatei (auf USB-Stick oder Festplatte), liest/schreibt fortlaufend hinein. Stick-Betrieb ohne Export-Schritt. Datei kopierbar = Backup/Transfer.
- **Weg A (Fallback):** Export/Import als JSON für Firefox/Safari, Backups, Geräte ohne FS Access API. Duplikaterkennung via ID.
- Datenschutzhinweis beim Export/bei Stick-Nutzung: keine Patientendaten / nur anonymisierte Screenshots.
- Export: alle Fälle inkl. Bilddaten als JSON-Datei
- Import: JSON einlesen, Duplikate erkennen (via ID)
- Zweck: Gerätewechsel ohne Cloud; kein Sync-Server nötig
- Datenschutzhinweis beim Export: „Stelle sicher, dass keine Patientendaten enthalten sind"

### 4. Batch-Import: PDF & PPTX (mehrere Folien auf einmal) — 🟡 PPTX ERLEDIGT (#44), PDF offen
> **Stand:** Der PPTX-Weg ist durch den PowerPoint-Import #44 ersetzt (ganze Folien mit Text, Notizen, Zuschnitten und Videos statt Rohbildern). Offen: PDF-Import (Weg A) für ein PDF allein; pdf.js steckt seit „Folie als Ganzes“ (#44) schon in PAKS, dort nur zusammen mit der .pptx.
Senkt die Migrations-Hürde für Radiologen, die ihre Fälle bereits in PowerPoint sammeln. Beide Wege laufen **vollständig client-side** (kein Backend, Lokal-only bleibt gewahrt).

**Weg A – PDF-Import (Primärweg, empfohlen):**
- Bibliothek: **pdf.js** (Mozilla), rendert jede Seite zu einem Canvas → PNG
- Nutzer exportiert in PowerPoint: Datei → Exportieren → PDF, lädt das PDF hoch
- Jede Seite = ein Fall, **inkl. Text/Pfeilen/Beschriftungen**, weil die Folie als Ganzes gerendert wird
- Das ist der einzige browserseitige Weg, eine Folie *als Ganzes* (nicht nur Rohbilder) zu bekommen

**Weg B – PPTX-Bildextraktion (Sekundärweg, mit Hinweis):**
- Bibliothek: **JSZip** (.pptx ist ein ZIP-Archiv)
- Zieht Rohbilder aus `ppt/media/`
- Schneller, aber **nur nackte Bilder ohne Folientext/Annotationen** – eine Folie mit Bild + Beschriftung + Pfeil wird zu separaten Dateien, Text geht verloren
- UI-Hinweis erforderlich: „Nur Bilder ohne Folientext. Für vollständige Folien bitte als PDF exportieren."

**Gemeinsamer Batch-Flow (beide Wege):**
- Nach Extraktion: Vorschau-Galerie aller Seiten/Bilder
- Nutzer kann einzelne ab-/auswählen
- Ausgewählte werden gesammelt als Fälle angelegt (Titel zunächst „Folie 1", „Folie 2" … oder Dateiname, danach einzeln editierbar)
- Tag-Gruppen können optional für den ganzen Batch vorbelegt werden

### 5. Shuffle-Modus in der Diashow — ✅ ERLEDIGT (Reihenfolge „Gemischt“ im Start-Dialog der Diashow, #36)

### 6. Spaced Repetition (Karteikasten / Leitner) — ✅ ERLEDIGT (Übungsmodus; Karteikasten seit 2026-12-17 auf `beta`)
Code in `src/lib/practice/` (rein, getestet) + `PracticeStartDialog` / `PracticeSession` / `PracticeSummary`. Bis 2026-12-17 SM-2 mit vier Stufen; ersetzt durch den Karteikasten (einfacher zu verstehen, zwei Antworten).
- **Fächer (`leitner.ts`):** Karte in Fach 1 … N (`LearningState.box`, fehlt = neu) mit letzter geplanter Wiederholung `lastAt`. **Fällig ab Tagesbeginn(lastAt) + Abstand des Fachs** — berechnet, nicht gespeichert (geänderte Abstände wirken sofort; weniger Fächer → höhere zählen als letztes). Gewusst → ein Fach höher (letztes bleibt), **neue Karte gewusst direkt in Fach 2**; nicht gewusst → Fach 1 (Vorgabe) oder ein Fach zurück. Verlauf: `ReviewEntry.result` 1 = nicht gewusst, 3 = gewusst (2/4 nur aus altem SM-2-Verlauf), `box` = Fach danach.
- **Übertragung des SM-2-Stands** beim Laden (`normalize` in `format.ts` → `migrateLearning`; Browser, Sync-Ordner, Sicherung): nie geplant → neu; Abstand 0/1 → Fach 1; sonst höchstes Fach mit Abstand ≤ bisherigem; `lastAt` so, dass der **bisherige Termin erhalten** bleibt. Alte Felder `due`/`intervalDays`/`ease`/`reps`/`lapses` werden gelesen, nie mehr geschrieben. **Achtung:** einen Stand nicht abwechselnd mit einer SM-2-Version (master vor dem Merge) und dem Karteikasten nutzen.
- **Einstellungen (Tab Üben, geprüft in `normalizeSettings`):** `practiceBoxDays` (3–10 Fächer, streng aufsteigend, Vorgabe 1, 2, 4, 8, 16; mehr Fächer = jeweils doppelter Abstand), `practiceOnFail` (`first` | `back`), `practiceOrder` (`mixed` | `sorted` | `box`), `practiceSessionSize` (20), `practiceNewPerSession` (10; übernimmt das frühere `practiceNewPerDay`), `practiceRepeat` (`none` | `once` | `times` | `until`, Vorgabe `once`) mit `practiceRepeatTimes` (2–9, Vorgabe 3) — im Start-Dialog für die Sitzung änderbar (`PracticeRepeatSelect`). **Keine Tagesgrenze** für neue Karten, nur pro Sitzung.
- **Sitzungsliste (`queue.ts`):** „Fällige Karten“ = fällige zuerst (niedriges Fach, dann am längsten überfällig), **neue nur auf freie Plätze** (höchstens neue pro Sitzung); „Alle fälligen“ = alle fälligen plus bis zur Grenze neue. Reihenfolge gemischt / wie die Sammlung sortiert / nach Fach (innerhalb gemischt). „Frei üben“ = alle Karten des Umfangs, **protokolliert nur** (`scheduled: false`), Fächer unverändert. `boxStats` = Verteilung auf die Fächer.
- **Ablauf (`session.ts`, Reducer):** aufgabenneutral; Frage → Leertaste → Auflösung → **1 Nicht gewusst / 2 Gewusst** (keine Pfeiltasten — reserviert für Stapel #41). **Nur der erste Versuch bestimmt das Fach**; „Nicht gewusst“ hängt die Karte ans Ende, so oft wie `SessionConfig.repeat` erlaubt (`repeatLimit`: nicht · einmal · n-mal · bis gewusst; fehlt = bis gewusst), Wiederholungen nur protokolliert. Eigener Rückgängig-Verlauf, Schritt für Schritt: erst die letzte Bewertung (stellt den vorherigen Lernstand exakt wieder her, auch aus der Übersicht), dann das Aufdecken (zurück in die Frage, Dauer läuft weiter), dann die Antwort davor (`canUndo`). Dauer je Antwort. Übersicht: erster Versuch je Kategorie, Fachwechsel (`moves`), nicht gewusste, übersprungene, Dauer.
- **Austauschbarer Aufgabentyp (`tasks.ts`):** `PracticeTask` legt Auflösung (sofort/am Ende), Wirkung aufs Fach, Ergebnis-Kategorien (nicht gewusst / erneut zeigen), Eignung und Bewertung (`Evaluation.passed` + Kategorie + Antwortdaten) fest. Jetzt nur „Selbstbewertung“ (nur „sofort“; Textfälle nur mit Frage-Inhalt). **Später „Befund finden“ (Detektion):** verborgener Lösungskreis (`Annotation.solution`), Kreuz setzen, „unauffällig“ für Normalfälle, Treffer/Übersehen/Fehlalarm, Auflösung sofort oder am Ende — dockt ohne Umbau an (im Test mit Probe-Typ abgedeckt).
- **Oberfläche:** Symbolleiste „Üben“ (Taste U, Menü Lernen) „fällig · neu“ für das aktive Set nur im Tooltip (neu = neue Karten der nächsten Sitzung), solange Karten fällig sind ein kleiner Punkt am Symbol. **Start-Dialog:** Umfang (Auswahl · aktuelle Ansicht · alle Fälle), Verteilung auf die Fächer (neu, je Fach, davon fällig; daneben Zahnrad „Einstellungen zum Üben“ → Einstellungen im Tab Üben über dem Dialog), Wiederholung nicht gewusster Karten, Fällige Karten/Frei üben, Anzahl oder „Alle fälligen“, neue Karten höchstens, Reihenfolge, Übungsart, Auflösung (Anzahl/Reihenfolge nur für diese Sitzung). Vollbild-Sitzung mit Seitenpanel (#34): Fach-Chip in der Kopfzeile, zwei Knöpfe, Zielfach und Termin („→ Fach 3 · in 4 Tagen“) nur im Tooltip; Strg+Z, Esc → Übersicht; Strg+Rad zoomt. **Übersicht:** **immer** die Verteilung der Karten der Sitzung auf die Fächer — im Karteikasten mit Veränderung, nach freiem Üben ohne (Hinweis „verändert die Fächer nicht“), Kacheln „Aufgestiegen“/„Zurückgefallen“ mit Abzeichen „2 → 3“, nicht gewusste (Klick → Lightbox), „Nicht gewusste erneut üben“ (frei).
- **Prüfschalter (nur Entwicklung):** `?heute=JJJJ-MM-TT` verschiebt das Datum (`practiceNow`).
- **Tarif:** Üben mit Karteikasten („Fällige Karten“, „fällig · neu“ und Punkt am Knopf) ab Gratis (seit 2026-12-19, vorher Plus; siehe „Konto & Tarif“).
- **Offen:** Übungsart „Befund finden“; Statistik/Lernkurve über die Zeit.

### 7. Vorkuratierte Basisbibliothek — ❌ OFFEN (nur Demo-Seed vorhanden)
- Normalbefunde + typische Pathologien als mitgelieferter JSON-Seed
- Lizenz: **nur eigenes Material oder Inhalte mit ausdrücklicher Erlaubnis zur kommerziellen Nutzung.** Keine nicht-kommerziell lizenzierten Inhalte (z. B. CC BY-NC-SA), da PAKS und Pakete an zahlende Kunden gehen (siehe #38).
- Auslieferung später als Paket (Paket-Funktion), dann schreibgeschützt; eigene Tags, Lernstand und eigene Notizen bleiben über Updates erhalten.
- Nutzer kann Fälle der Basisbibliothek behalten oder löschen (als Paket-Fälle inhaltlich schreibgeschützt)

### 8. Kachelgröße: skalierbares justified Grid (UI-Komfort) — ❌ OFFEN
Ein **Regler über dem Kachel-Grid** (analog Windows Explorer „Symbol → große Kachel") steuert die **Zeilenhöhe** der Kacheln.
- **Layout-Prinzip:** einheitliche Höhe pro Zeile, **variable Breite je nach Seitenverhältnis** des Bildes (justified image grid, „Google-Fotos"-Stil). Querformat → breite Kachel, Hochformat → schmale; alle Kacheln einer Zeile gleich hoch und bündig abschließend, Zeile gefüllt und ausgerichtet.
- Bilder behalten ihr **Seitenverhältnis** (keine Verzerrung, kein Beschnitt).
- Der Regler skaliert die Zeilenhöhe von **klein** (viele kleine Kacheln pro Zeile) bis **groß** (wenige große).
- **Ausdrücklich NICHT Masonry** (variable Höhe / feste Spalten) – bewusst die andere Achse: Höhe fix pro Zeile, Breite variabel.
- Gewählte Stufe in den **Settings persistieren**.

### 9. Duplikat-Erkennung — ❌ OFFEN
Doppelt vorhandene Bilder im Bestand finden.
- **Stufe 1 (zuerst, einfach & zuverlässig):** exakte Duplikate über einen **Hash der Bilddaten** (z. B. SHA-256 der base64/Bytes). Deckt versehentliches Mehrfach-Hochladen *derselben* Datei ab. Eindeutig, keine Graubereiche.
- **Stufe 2 (später, optional):** ähnliche/fast gleiche Bilder über **perceptual hashing** (erkennt andere Auflösung/Ausschnitt/Kompression). Aufwändiger, mit Graubereichen (Schwellwert nötig, mögliche Fehltreffer).
- **Offene Entscheidung:** Prüfung **beim Import** (Warnung vor dem Hinzufügen) und/oder **nachträglich** als „Duplikate finden"-Funktion über den ganzen Bestand. Beides denkbar — beim Import verhindert Dubletten früh, die Bestands-Funktion räumt Altbestand auf.

### 10. Filter „ohne Tags" — ✅ ERLEDIGT
Sonderfilter in der Sidebar (analog zu „Reine Notizen" / „Mit Notizen"), der nur Fälle zeigt, die **keinerlei Tag-Zuordnung** haben: keine Werte in irgendeiner Gruppe **und** keine freien Tags.
- **Zweck:** nach einem Massen-Import die noch **ungetaggten** Fälle als Arbeitsliste finden und nachträglich taggen.
- **Umsetzung:** `ActiveFilter`-Typ `untagged` + `isUntagged()`-Helper in `filter.ts`, Zähler `untagged` in `viewCounts`, „Ohne Tags"-Eintrag mit Trefferzähler in der Sidebar unter „Ansicht". Taggt man einen Fall der Liste, fällt er aus dem gefilterten Set (Arbeitsliste schrumpft beim Durchtaggen).

### 11. Zuordnungs-Quiz (Lern-Modus) — ❌ OFFEN
Aktiver-Abruf-Spiel als zweite Lern-Variante neben Diashow/Karteikasten: **N Bilder + N zugehörige Begriffe** werden gezeigt, der Nutzer **ordnet jedem Bild den passenden Begriff zu**, die Auswertung zeigt die Treffer.
- **Begriff = je ein sinntragendes Schlüsselwort pro Bild**, abgeleitet aus den Metadaten (Titel/Notizen).
- **Offene Kernfrage — wie wird das Schlüsselwort pro Bild bestimmt?**
  - **Option A (automatisch):** erstes Nicht-Stoppwort bzw. erstes Titelwort. Schnell, ohne Pflegeaufwand, aber teils **mehrdeutig oder schlecht** gewählt.
  - **Option B (nutzergesteuert):** pro Fall ein **markiertes Quiz-Schlüsselwort** oder eine feste Konvention (z. B. „erstes Titelwort"). Mehr Pflege, dafür **eindeutiger/kontrollierter**.
    - **Idee zur Umsetzung (niedrigschwellige Markierung):** Schlüsselwörter direkt vom Nutzer markieren – per **einfacher Geste** (z. B. **Strg+Klick auf ein Wort** in Titel/Notiz), das Wort wird damit als Quiz-Schlüsselwort des Falls gespeichert. **Niedrigschwellige Kuratierung statt automatischer Wortwahl**; löst die Mehrdeutigkeits-/Qualitätsfrage, weil der Nutzer das **eindeutige, sinntragende Wort selbst bestimmt**. Passt zum Prinzip **„Atlas durch gepflegte Metadaten"** – kleine, beiläufige Pflegeschritte erhöhen den Lernwert.
- **Mehrdeutigkeit vermeiden:** im selben Quiz **kein zwischen zwei Bildern geteiltes Schlüsselwort** (sonst ist die Zuordnung nicht eindeutig lösbar) — beim Zusammenstellen des Sets prüfen/ausschließen.
- **Feature-Familie:** gehört mit **Diashow (#5)** und **Spaced Repetition (#6)** zusammen — geteilte Logik: **gefiltertes Set** als Quell-Pool, **Metadaten als Frage/Antwort**. Bewusst **gemeinsam konzipieren** (eine Abruf-/Lern-Engine), nicht als isoliertes Einzelfeature bauen.

> **Hinweis zu Option B (Strg+Klick-Markierung):** Die niedrigschwellige Markierung von Quiz-Schlüsselwörtern per **Strg+Klick auf ein Wort** in Titel/Notiz ist oben unter Option B bereits beschrieben — **niedrigschwellige Kuratierung statt automatischer Wortwahl**.

### 12. Video-Fälle: Einbetten (Standard) + Pfad-Referenz (für große Dateien) — ✅ ERLEDIGT
> **v2:** Videos sind `MediaItem`s (`kind: 'video'` mit Hash + `poster`, bzw. `kind: 'video-ref'` mit `path`); Helfer in `src/lib/caseMedia.ts`. Eingebettete Videos liegen als Datei im Bild-Speicher/`media/`, nicht mehr als base64. Die Beschreibung unten ist der v1-Stand.
Use Case: **eigene Lehr-/Fallvideos über Metadaten auffinden und lernen**. Zwei sich ausschließende Wege, im Video-Register umschaltbar; das Datenmodell unterscheidet sie sauber (`isVideoCase` / `isEmbeddedVideo` / `isReferencedVideo` in `src/lib/video.ts`):
- **Einbetten (Standard, `videoData`):** Videodatei wird wie Bilder **in PAKS gespeichert** (base64-Data-URL in der Datendatei/IndexedDB) und im Detail/in der Lightbox über einen **integrierten HTML5-`<video>`-Player** (native Controls) **direkt abgespielt**. Der Player bekommt bewusst **keine** Bild-Zoom/Pan-Handler — die Pointer-/Wheel-Gesten gehören den Controls.
- **Per Pfad referenzieren (`videoPath`, für große Videos):** nur **Verweis + Thumbnail** in PAKS, **kein GB-Video** in Datei/Export; Abspielen **extern**. Best-Effort `window.open(file://…)` (Chromium blockt meist); **„Kopieren"** (Pfad → Explorer/Finder) ist der verlässliche Weg. **Einschränkung:** Referenz **bricht** bei Verschieben/Umbenennen oder anderem Rechner.
- **Eindeutiger Zustand:** ein Video-Fall ist **entweder** eingebettet **oder** referenziert, nie beides — beim Speichern wird nur das Feld des aktiven Modus gesetzt, das andere auf `undefined`.
- **Größenwarnung:** vor dem Einbetten einer Datei **> 50 MB** deutlicher Hinweis (vergrößert Datendatei, verlangsamt Laden/Export; base64 ~+33 %), Empfehlung Pfad-Weg — **Fortfahren möglich**.
- **Thumbnail:** automatisch via verstecktem `<video>` + Canvas (`extractVideoThumbnail`, Helligkeits-Check, Best-Effort); Fallback **manuell wählen** (Upload/Drag/Strg+V), jederzeit überschreibbar. Dient als Kachelvorschau + Player-Poster.
- **Pfad:** browser-bedingt **manuell eingegeben** (Dateiauswahl gibt keinen OS-Pfad preis).
- **UI:** Play-Badge auf der Kachel, „Video"-Knopf in der Sidebar; eingebettet → Player in der Lightbox, referenziert → Pfad-Zugang (Abspielen/Kopieren).
- **Bestandskompatibilität:** additive optionale Felder, keine Schema-Migration; bestehende Pfad-Video-Fälle laufen unverändert.

### 13. Sicherungs-Sichtbarkeit (Speicher-Status + Schnellzugang) — ✅ WEITGEHEND ERLEDIGT
Damit Nutzer ihre Daten nicht unwissentlich nur im flüchtigen IndexedDB halten und bei „Browserdaten löschen" verlieren. Seit der Symbolleiste (#42) abgedeckt durch das Menü **Sicherung** (`toolbar/StorageMenu.tsx`), das die früheren drei Kopfzeilen-Knöpfe (`FileSaveIndicator`, `FileConnectButton`, `QuickBackupButton`, entfernt) ersetzt:
- **Knopf** zeigt den Speicherstand: Punkt + „Synchronisiert“ / „Speichert …“ / „Nicht synchronisiert“ / „Schreibfehler“ / **„Nur im Browser“** (grau); Tooltip nennt den Sync-Ordner.
- **Menü:** oben (nur mit Sync-Ordner) nicht wählbare Zeile „Synchronisiert mit Ordner **name**“ bzw. „Sync-Ordner **name** (gerade nicht synchronisiert)“ (`MenuEntry` Art `note`) · Sicherung speichern (Strg+S, auch bei verbundenem Ordner) · Sicherung laden … · Mit Ordner synchronisieren … bzw. Synchronisierung beenden (Rückfrage) bzw. Erneut synchronisieren · Einstellungen „Daten & Sicherung“ ….
- **Optionaler Rest:** ein *aktiver* Warnhinweis im unverbundenen Zustand (über die Tooltips/den ausgegrauten Save-Indikator hinaus). Bewusst zurückgestellt — der Schnellzugang macht Verbinden/Exportieren ohnehin sichtbar; nur nachrüsten, falls gewünscht.

### 14. Kategorien/Werte per Drag & Drop umsortieren (nur Reihenfolge, kein Umhängen) — ❌ OFFEN
Tag-Gruppen **untereinander** und Werte **innerhalb ihrer Gruppe** per Drag umsortieren — **nur Reihenfolge**, kein Umhängen zwischen Gruppen.
- **Persistenz:** neue Reihenfolge nach Reload erhalten, über **Dual-Write** auch in der Datei; als **`applyMutation`/undo-fähig**.
- **KRITISCH — Kollision mit bestehendem Tagging-Drag vermeiden:** das bestehende Tagging-Drag (Kachel aus dem Grid auf einen Wert) und das Sidebar-interne Umsortieren müssen **sicher unterschieden** werden — eigene **Drag-Quelle / MIME-Typ** fürs Umsortieren, getrennt von der Tag-Aktion.
- **Visuelles Drop-Feedback:** klare **Einfügemarke**.
- **Vor dem Bauen klären:** (1) Unterscheidung der zwei Drag-Arten, (2) **Touch-Tauglichkeit**.

### 15. Direkt-Bearbeiten-Button in der Kachel — ✅ ERLEDIGT
Kleiner **Stift-Button** in der oberen linken Ecke der Kachel (`EditButton` in `CaseCard.tsx`), öffnet das **vorbefüllte Bearbeiten-Formular direkt** — ohne Umweg über die Lightbox.
- **Einblendung:** per **Hover** dezent (`group-hover`); auf Touch/ohne Maus (`@media (hover:none)`) dauerhaft leicht sichtbar, sonst per Finger nicht erreichbar.
- **Kollisionsfrei:** liegt als `role=button`-Span IM Kachel-Button (kein verschachteltes `<button>`), kapselt aber Klick/Doppelklick/Pointer/Dragstart (`stopPropagation` + `draggable=false`) → löst **weder Auswahl noch Lightbox noch Drag** aus.
- Verdrahtet über `CaseGrid` (`onCardEdit`) → AppShell (`setEditCase`).

### 16. Kombiniertes Filter-System (mehrere Kriterien verknüpfen) — ❌ OFFEN
**Aktueller Stand:** Immer nur **ein** Filter aktiv. Die Sidebar trennt seit Kurzem sauber **Typ** (Alle/Bilder/Videos/Notizen) von **Eigenschaft** (Mit Notizen, Ohne Tags) und Tag-Werten — aber alle drei Familien schließen sich noch **gegenseitig aus** (ein `ActiveFilter` in `filter.ts`).

**Ziel:** mehrere Kriterien **gleichzeitig** verknüpfen. Das betrifft **drei zusammengehörige Dinge, die als EIN System** gelöst werden — bewusst **nicht einzeln**, sonst entstehen mehrere nebeneinanderstehende Kombinier-Logiken:
1. **Typ-Filter × Eigenschafts-Filter kombinieren** — z. B. „Videos" UND „Ohne Tags" als Arbeitsliste.
2. **Mehrere Tag-Werte mit UND/ODER-Schalter** — aktuell filtert die Auswahl nur **eines** Werts. UND: Fall erfüllt **alle**; ODER: **mindestens eines**.
3. **Facetten-Modell über Kategorien** — innerhalb einer Kategorie **ODER**, zwischen Kategorien **UND** (das übliche intuitive Verhalten, z. B. „**(CT oder MRT) UND Schädel**").

- **Vor dem Bauen:** ein **gemeinsames Konzept für die Kriterien-Verknüpfung** entwerfen (ein Filter-Zustand, der Typ + Eigenschaften + Tag-Facetten zusammen trägt), statt mehrere getrennte Kombinier-Logiken. Auch klären: **Darstellung** der aktiven Mehrfachfilter und **Zusammenspiel** mit den Sonderfiltern.

### 17. Bild-Annotationen (ein-/ausblendbar) — ✅ ERLEDIGT
Einfache, ein-/ausblendbare Markierungen **über dem Bild**: **Pfeile** und **Kreise/Rechtecke** in drei festen Farben (Rot/Gelb/Grün, je nach Bildkontrast).
- **Datenmodell (`Annotation` in `types.ts`):** Overlay-Vektordaten am `Case` (`annotations?`), **NICHT eingebrannt** — Originalbild unberührt, jederzeit zeig-/verbergbar und editierbar. Formen mit **Koordinaten 0..1 relativ zum Bild** (arrow = zwei Punkte, circle/rect = Bounding-Box) + Farbe. **Additiv & optional**, keine Schema-Migration; fließt automatisch durch **Dual-Write + Export** (Teil des Snapshots).
- **Editor in der Lightbox:** Zeichnen-Modus (Stift-Toggle) mit schwebender Werkzeugleiste (Werkzeug + Farbe), Form per Ziehen anlegen; bestehende Form anklicken = auswählen, dann **Löschen** (Entf/Papierkorb) oder **Umfärben**. Jede Aktion ist eine `updateCase`-Mutation → **undo-fähig**.
- **Anzeige-Schalter** (Auge-Toggle): globaler An/Aus pro Bild; Default **sichtbar**. Passt zum **aktiven-Abruf-Prinzip** (Bild nackt → überlegen → einblenden).
- **Zoom-Zusammenspiel:** Overlay (`AnnotationLayer.tsx`, SVG) liegt **im transformierten Stage-Wrapper** und ist mit dem Bild im selben Grid-Feld gestapelt → zoomt/pant **gemeinsam**, sitzt durch die relativen Koordinaten am Befund. **Zeichnen auf jeder Zoomstufe** (Pointer→normiert über das gemessene Rect); im Zeichen-Modus ist Pan/Navigation aus (Ziehen = Zeichnen, Esc verlässt erst den Modus).
- **Kachel-Indikator:** dezentes Stift-Badge (oben rechts) bei `annotations?.length` — **zeichnet die Annotationen nicht** aufs Thumbnail.
- **Text-Markierung (2026-12-18, Branch `beta`):** Werkzeug „Text“ in der Form-Auswahl. Klick ins Bild öffnet ein Eingabefeld am Ort (gleiche Größe und Farbe); Enter oder Klick daneben übernimmt als **ein** Rückgängig-Schritt, Esc oder leer legt nichts an (bestehender Text geleert = entfernt). Klick wählt aus, **Ziehen verschiebt** (ein Schritt beim Loslassen), **Doppelklick bearbeitet** am Ort, Entf löscht. Datenmodell: `type: 'text'` mit linker oberer Ecke `x, y` und `size` = Schrifthöhe als Anteil der langen Bildkante (`TEXT_SIZES` klein 0,022 · mittel 0,035 · groß 0,055; fehlt = mittel) — wächst beim Zoomen mit. Der Text steht in `label`, daher ohne Sonderweg: Liste im Seitenpanel (auch dort bearbeitbar), „Lösung“, je Schicht bei Stapeln, in der Übung erst nach dem Aufdecken, Sicherung, Sync-Ordner, Pakete. Keine Nummer im Bild (`computeAnnotationIndices` → null). Menü **Schriftgröße** statt Strichstärke, solange das Werkzeug Text aktiv oder ein Text ausgewählt ist. **Lesbarkeit:** dunkle Kontur um die Buchstaben (`paint-order: stroke`, `TEXT_BACKDROP = 'outline'`), 0,75 px je Seite und bildschirm-konstant wie bei den Formen (#46; früher mit der Schrift wachsend), im Browser gegen einen halbtransparenten Kasten verglichen: Kontur verdeckt weniger vom Befund und hat am Buchstabenrand den stärksten Kontrast (Blau auf Mittelgrau mit Kasten nur etwa 3,4:1).
- **Offen / später:** Verschieben/Resize der übrigen Formen per Anfasser (Text lässt sich schon ziehen). Markierungen in der Diashow erst nach dem Aufdecken (#36).

### 18. Schnell-Löschen-Button in der Kachel — ✅ ERLEDIGT
Analog zum **Direkt-Bearbeiten-Button** (#15, Hover-Stift) ein kleiner **Lösch-Button (Mülleimer-Icon)** (`DeleteButton` in `CaseCard.tsx`), direkt **darunter**, zum schnellen Löschen eines Falls **ohne Umweg über die Lightbox**.
- **Gleiche Kollisionsvermeidung wie der Bearbeiten-Button:** als `role=button`-Span IM Kachel-Button, Klick/Doppelklick/Pointer/Dragstart kapseln (`stopPropagation` + `draggable=false`) → **kein** Auswählen/Lightbox/Drag.
- **Einblendung:** dezent per Hover (Touch: dauerhaft leicht sichtbar), wie beim Stift.
- **Versehentliches Löschen vermeiden:** **Sicherheits-Rückfrage** (`window.confirm`) vor dem Löschen — zusammen mit Undo/Redo ist ein Papierkorb (#19) nicht zwingend nötig. Verdrahtet `CaseCard` → `CaseGrid` (`onCardDelete`) → AppShell (`deleteCase`, undo-/redo-fähig).

### 19. Papierkorb (Soft-Delete) — ❌ OFFEN
Fälle **nicht sofort endgültig** löschen, sondern erst in einen **Papierkorb** verschieben — **wiederherstellbar**, bis er geleert wird.
- **Idee:** technisch evtl. als **besonderer Zustand/Flag am Fall** (z. B. `deletedAt?`), **nicht** als sichtbarer Kategorienwert.
- **Sitzungsende-Verhalten:** entweder **automatisch leeren** oder **behalten** — **konfigurierbar**; plus **manuelles Leeren**.
- **OFFENE FRAGEN, vor dem Bauen zu klären:**
  1. **Aus der normalen Ansicht ausblenden** — Papierkorb-Fälle müssen aus **Grid, Suche, Diashow, Trefferzählern und Filtern** raus (sonst „löscht" der Papierkorb nicht, sondern versteckt nur halb). Zentral an der Filter-/Quelldaten-Schicht ansetzen, nicht pro UI-Stelle.
  2. **Eigene Papierkorb-Ansicht** zum **Wiederherstellen** / **endgültig Löschen**.
  3. **Verhältnis zum bestehenden Undo (Strg+Z):** Undo macht schon **einzelne** Löschungen rückgängig (Session-Ringpuffer); der Papierkorb wäre die **längerfristige** Variante. Abgrenzung/Zusammenspiel klären.
  4. **Export/Dual-Write:** gelöschte (Papierkorb-)Fälle **mitspeichern** oder **ausschließen**? Sitzt der Papierkorb als Flag am Fall, **wandert er sonst automatisch in die Datei** — bewusst entscheiden (z. B. beim Schreiben filtern vs. mitschreiben für geräteübergreifenden Papierkorb).

### 20. Weiß als Annotationsfarbe — ✅ ERLEDIGT
Die Farbauswahl der Bild-Annotationen (#17) um **Weiß** ergänzt — **Kontrastfarbe auf dunklen Bildbereichen**. `AnnotationColor` additiv um `'white'` erweitert (bestehende Annotationen unberührt), Weiß in `ANNOTATION_COLORS`; Werkzeugleiste, Umfärben und SVG-Pfeilkopf-Marker iterieren darüber. Aktiver Farb-Swatch als Akzent-Ring (auf jeder Füllfarbe inkl. Weiß sichtbar).

### 21. Schneller Backup-/Download-Button neben dem Speicherstatus — ✅ ERLEDIGT
Früher Download-Knopf in der Kopfzeile, **seit #42 Eintrag „Sicherung speichern“ im Menü Sicherung (Strg+S)**; löst die ZIP-Sicherung (Weg A, `saveBackup` in `backupActions.ts`) mit einem Klick aus — derselbe Ablauf wie in den Einstellungen.
- **Ausgegraut** bei verbundenem **Sync-Ordner** (Weg B, `fileStatus 'connected'` — dort wird laufend gesichert); in allen übrigen Zuständen aktiv.
- Teil des Speicher-Kontrollbereichs (#13).

### 22. Bilder als Dateien exportieren (Tag-gefiltert) — ❌ OFFEN
Bilder als **einzelne Dateien** (.jpg/.png) mit sprechenden Namen herausexportieren — **verlustfrei** (seit v2 liegen die Originaldateien ohnehin einzeln im Bild-Speicher / `media/`). **Muss über `stripForSharing()`** laufen, falls Metadaten mitgehen.
- **Umfang:** gesamter Bestand **oder** gefiltert nach **Tag/Kategorie**.
- **Format:** als **ZIP** mit sinnvollen Dateinamen (z. B. Falltitel).
- **Zweck:** macht PAKS zur durchsuchbaren Bildablage für kuratierte Sets (**Paket-/Atlas-Gedanke**).
- **Offen:** Annotationen optional **einbrennen** oder **nackte Bilder** exportieren; Metadaten (Tags/Notizen) als **Begleit-Textdatei**.

### 23. Blau als Annotationsfarbe — ✅ ERLEDIGT
Die Farbauswahl der Bild-Annotationen (#17) um **Blau** (`#3b82f6`) ergänzt — kräftige Kontrastfarbe auf hellen/grauen Flächen. `AnnotationColor` additiv um `'blue'` erweitert (bestehende Annotationen unberührt), Blau in `ANNOTATION_COLORS`; Werkzeugleiste, Umfärben und SVG-Pfeilkopf-Marker iterieren über die Liste → automatisch dabei. Analog zu #20 (Weiß).

### 24. Einstellbare, bildschirm-konstante Annotations-Strichstärke — ✅ ERLEDIGT
Strichstärke der Annotationen (#17) **pro Annotation** wählbar (Dünn/Mittel/Dick) über drei Knöpfe in der Zeichnen-Werkzeugleiste; die Wahl gilt für neu Gezeichnetes und ändert — wie die Farbe — die aktuell ausgewählte(n) Form(en).
- **Bildschirm-konstant statt auflösungsabhängig:** `strokeWidth` ist eine **Ziel-Bildschirmstärke in CSS-px**. Das Rendern (`AnnotationLayer`) misst die **dargestellte (un-gezoomte) Overlay-Größe** über die Layout-Box (`clientWidth`/`ResizeObserver`-`contentRect`, vom Zoom-`transform` unberührt) und rechnet die Zoomstufe heraus: `swUser = px × maxNatural / (displayedLong × zoomScale)`. Ergebnis: gleiche optische Dicke über **native Auflösung UND Zoom**. `markerUnits="strokeWidth"` zieht den Pfeilkopf mit.
- **Datenmodell:** additives optionales `strokeWidth?` (CSS-px) an `AnnotationBase`. `resolveStrokePx()` erkennt Alt-Werte an der Größenordnung (alte Bruchteil-Presets < 1 → nächste px-Stufe; `undefined` = alter fixer Default 0,005 ≈ **Dick**) — **keine Datenmigration**, Alt-Annotationen bleiben treu.

### 25. „Alle Annotationen markieren" + Mehrfachauswahl — ✅ ERLEDIGT
Annotations-Auswahl von Einzel- auf **Mehrfachauswahl** umgestellt (`selectedAnnIds: string[]`): Einzelklick wählt eine Form, Hintergrundklick leert. Neuer Knopf in der Zeichnen-Werkzeugleiste wählt **alle** Formen des Bildes → gemeinsam **löschen** (Entf/Papierkorb) oder **umfärben/Strichstärke ändern**. Jede Aktion bleibt eine `updateCase`-Mutation → undo-fähig.

### 26. Dateiname im Speicherstatus-Tooltip — ✅ ERLEDIGT
Der Speicherstand in der Symbolleiste (seit #42 `StorageMenu`, früher `FileSaveIndicator`) zeigt beim Hover den **konkreten Sync-Ordner** („Sync-Ordner: \<name>", seit v2). Hinweis im Tooltip, dass die File System Access API browser-bedingt **nur den Namen, nicht den vollständigen Pfad** preisgibt (damit der Name nicht als unvollständig missverstanden wird). Teil des Speicher-Kontrollbereichs (#13).

### 27. Annotationen mit Text-Labels (+ Bild↔Listen-Indizierung) — ✅ ERLEDIGT
Annotationen (#17) können einen **optionalen Beschriftungstext** bekommen, der geordnet im neuen Bereich „Markierungen" **unter den Notizen** erscheint.
- **Datenmodell:** additives optionales `label?` an `AnnotationBase` (leer = unbeschriftet; keine Schema-Migration, fließt durch Dual-Write/Export).
- **Eingabe:** ~~schwebendes Text-Eingabefeld im Bildraum~~ → **abgelöst durch #31** (Texteingabe komplett in der „Markierungen"-Liste). Commit weiterhin gebündelt bei **Enter/Blur** (eine `updateCase`-Mutation → Undo bündelt), **Esc verwirft**.
- **Indizierung (`computeAnnotationIndices`):** nur **beschriftete** Annotationen, gruppiert nach **Form+Farbe** (`type:color`) in Erstellreihenfolge — Kombination einmalig → **kein Index**; ab zwei → fortlaufend `1,2,3 …`. Eine `id→Nummer`-Map → **konsistent in Bild und Liste**, dynamisch (Löschen renummeriert).
- **Bild-Badge (`IndexBadge`):** kleine Nummern-Scheibe in Annotationsfarbe + Kontrastziffer, **nur wenn indiziert** (ab der 2. gleichen Form+Farbe); beschriftet-aber-einzeln/unbeschriftet bleibt im Bild nackt. **Bildschirm-konstant** über die `swUser`-px-Umrechnung (#24).
- **Liste:** je beschrifteter Annotation `[Form-Symbol]` + optionaler Index + Label, alles in der Annotationsfarbe; eigener scrollbarer Block, **immer sichtbar**.

### 28. Auswahl/Bewegen-Werkzeug + Liste→Bild-Auswahl — ✅ ERLEDIGT
Zwei Ergänzungen am Annotations-Editor (#17/#27).
- **Auswahl/Bewegen-Werkzeug (`'select'`, `ToolKind`):** viertes Werkzeug (Cursor-Icon) vor Pfeil/Kreis/Rechteck und **Default beim Betreten** des Zeichen-Modus (man betritt ihn „sicher" zum Schauen/Auswählen, statt sofort zu zeichnen). Bei aktivem Select schaltet das SVG-Overlay auf `pointer-events: none` → Hintergrund-Gesten fallen auf den Stage-Wrapper durch (**Pan** bei Zoom, **Strg+Rad-Zoom** wie gehabt), während die **Form-Trefferflächen** sich per `pointer-events: visiblePainted` selbst re-aktivieren und klickbar bleiben (auswählen/umfärben/Stärke/löschen/relabeln). Pan-Guard von „aus sobald `drawMode`" auf `panAllowed = !drawMode || tool === 'select'` gelockert (weiterhin nur `scale > 1`); Stage-Cursor + Hinweistext passen sich an.
  - **Bewusste Konsequenzen:** im Select-Modus kein Deselektieren per Leerklick (Pan besitzt leere Drags — Abwahl über andere Form/Esc); Form-Innenflächen (Kreis/Rechteck) zählen als Treffer.
- **Liste → Bild:** Klick auf eine „Markierungen"-Zeile wählt die Annotation im Bild aus. Ergänzt die bestehende Bild→Liste-Zuordnung über den Index. (Verfeinert in **#31**: Form-Symbol = nur Hervorheben, Text = inline editieren.)

### 31. Annotations-Texteingabe komplett in der Markierungsliste — ✅ ERLEDIGT
Alle Label-Eingabe/-Bearbeitung von #27/#28 vom Bild in die „Markierungen"-Liste verlagert — das schwebende Bild-Eingabefeld verdeckte den Befund.
- **Entfernt:** das Screen-Space-`<input>` im Bildraum samt `labelPos`-State, dem `useLayoutEffect` (imgRect-Messung + resize) und dem `requestAnimationFrame`-Fokus; `annotationAnchor`-Nutzung in `Lightbox` raus (bleibt für die Bild-Badges).
- **Zeile, zwei Klick-Ziele:** **Form-Symbol** → `highlightFromList` (nur Halo im Bild, kein Eingabefeld; aktiviert ggf. den Zeichen-Modus). **Text** → `startEdit` (Inline-`<input>` an Ort und Stelle).
- **Neuzeichnen:** `addAnnotation` → Form + auswählen + `startEdit` → die neue Zeile erscheint sofort mit `autoFocus` (direkt lostippen). Leer gelassen → `label: undefined` → Zeile verschwindet, Form bleibt unbeschriftet.
- **Bild-Form-Klick:** nur Hervorheben (`setSelectedAnnIds`) — kein Editor, Entf löscht weiter (kein Fokus-Klau).
- **Relabel-Lücke geschlossen:** die im Bild einzeln ausgewählte Form erscheint zusätzlich als Zeile (`listAnnotations = hasLabel || editingAnnId || singleSelected`) mit kursivem Platzhalter „Beschriftung …" → Text-Klick beschriftet sie nachträglich.
- **Commit:** Enter/Blur → eine `updateCase`-Mutation (undo-fähig), Esc verwirft; der Inline-Input kapselt seine Tasten (`stopPropagation`), damit Pfeile/Entf/Esc nicht die Lightbox steuern.

### 29. Kompakte Zeichnen-Werkzeugleiste (Aufklapp-Auswahl) — ✅ ERLEDIGT
Die volle Werkzeugleiste (alle Werkzeuge/Farben/Stärken inline) auf drei **aufklappbare Auswahl-Elemente** (`ToolbarMenu`) reduziert: **Form** (Werkzeug-Icon → 4 Werkzeuge), **Farbe** (Farbpunkt → 5 Farben), **Strichstärke** (Balken → Dünn/Mittel/Dick). Der zugeklappte Knopf zeigt die **aktuelle Wahl** (aktiver Zustand ohne Aufklappen sichtbar); das Flyout erscheint unter dem Knopf und verdeckt das Bild nur, solange offen.
- **Schließen:** bei Wahl (`choose`) sowie **Außenklick** (Capture-`pointerdown`) und **Esc**; Esc wird in der Capture-Phase abgefangen + gestoppt, sodass es **nur das Menü** schließt (nicht den Zeichen-Modus verlässt). Immer nur **ein** Menü offen.
- **Direkt** (kein Aufklapp-Schritt): Alle markieren · Undo · Redo · Löschen · Schließen.
- Bedien-Hinweiszeile entfernt (Bedienung intuitiv genug).

### 30. Start-Dialog ohne verbundene Datei (Onboarding / Datenverlust-Warnung, inkl. Disclaimer-Merge) — ✅ ERLEDIGT
Beim App-Start ohne lebende Datei (Weg B) ein abgestufter Dialog (`StartupStorageDialog`), der die bestehenden Funktionen nutzt (v2: `connectFolder`, `saveBackup`) — kein neuer Pfad.
- **Erststart (kombiniert):** Datenschutzhinweis (⚠️ „Nur anonymisierte Bilder …") **und** Willkommens-/Sicherungs-Teil in EINEM Dialog — statt früher Banner, dann Dialog (das Banner wurde reflexhaft weggeklickt, der Sicherungsteil nie gesehen). Bewusste Quittierung: **Esc/Hintergrund schließen NICHT** (`Modal dismissable={false}`, kein ×); jede Aktion (Verbinden/Export/„Verstanden – später") setzt `disclaimerAccepted`. `disclaimerAccepted` steuert nun den Dialog-INHALT, kein separates `DisclaimerBanner` mehr (gelöscht).
- **Fall A (Willkommen):** Disclaimer bereits akzeptiert, kein eigener Bestand (nur Demo-Seed) → freundliches Onboarding ohne Disclaimer-Block, „Datei verbinden" oder „Später / nur im Browser", dauerhaft ausblendbar (`settings.startupNoticeDismissed`), leicht wegklickbar.
- **Fall B (Warnung):** echte Fälle nur im flüchtigen IndexedDB → deutliche Warnung „Ihre N Fälle nur im Browser …" mit Verbinden / Jetzt exportieren / Schließen; **kein** dauerhaftes Abschalten (nur pro Sitzung).
- **Datenlage-Erkennung:** Demo-Fälle haben stabile `DEMO_CASE_IDS`; `hasOwnData(cases)` = mind. ein Nicht-Demo-Fall. Demo-only/leer → Fall A, sonst Fall B.
- **Disjunkt per `fileStatus`:** erscheint nur bei `'none'`/`'unsupported'` — bei `'connected'` alles gesichert, bei `'needs-reconnect'`/`'error'` besitzt das Reconnect-Band die Aktion (keine Doppelung). Unsupported (Firefox/Safari): Verbinden ausgeblendet, Export als Primärweg.
- **Lückenlosigkeit:** `!disclaimerAccepted` ⇒ allererster Start ⇒ keine gemerkte Datei ⇒ `fileStatus 'none'/'unsupported'` ⇒ der kombinierte Dialog erscheint garantiert (der Disclaimer wird also immer gezeigt).
- **Timing:** neues `fileRestoreSettled`-Flag im Store (gesetzt am Ende des Start-Reconnect-Versuchs in allen Zweigen) verhindert Aufblitzen; Einmal-Bewertung pro App-Start; Auto-Schließen sobald `fileStatus === 'connected'`.
- **Bugfix dabei:** im Start-Reconnect-Effekt das `active`-Cleanup-Flag entfernt — unter `<StrictMode>` (dev) verhinderte dessen Cleanup zusammen mit dem `fileRestoreAttempted`-Ref, dass `setFileRestoreSettled(true)` lief → Dialog erschien nie. Einmaligkeit garantiert nun allein der Ref (überlebt das StrictMode-Remount); der Root-Provider unmountet ohnehin nicht.
- **`Modal`:** neues `dismissable`-Prop (false → kein ×, kein Esc-/Hintergrund-Schließen) für den Erststart-Dialog.

### 32. Pflicht-Checkbox für den Anonymisierungs-Hinweis (Erststart) — ✅ ERLEDIGT
Der Datenschutz-Teil des Erststart-Dialogs (#30) verlangt jetzt eine **aktive Bestätigung** statt nur eines Knopfdrucks: Pflicht-Checkbox „Ich habe verstanden und verwende ausschließlich anonymisierte Bilder (keine Patientennamen, Geburtsdaten oder IDs im Bild)" im Disclaimer-Block.
- **Gate:** `blocked = includeDisclaimer && !check.checked` (`useRequiredCheck`). Solange nicht angekreuzt, sind **alle** Aktionen grau, aber anklickbar (seit 2026-12-18, Muster „Pflicht-Häkchen“ unter Design-Prinzipien); ein Klick zeigt den Hinweis am Häkchen. Zusammen mit `dismissable={false}` (kein Esc/Hintergrund) kommt man ohne aktives Ankreuzen nicht aus dem Dialog.
- **Persistenz:** nutzt das vorhandene `disclaimerAccepted` (jede freigeschaltete Aktion setzt es via `ackDisclaimer()`/`close()`) — **kein neues Schema-Feld**, Bestätigung nur einmal nötig. `confirmed` ist reines UI-Gate für diesen Durchlauf.
- **Nur Erststart:** greift ausschließlich im `includeDisclaimer`-Zweig; Fall A (Willkommen) und Fall B (Warnung) unverändert.

### 33. Neuer Default-Zustand für frische Nutzer (Theme · Kategorien · Seed-Notiz) — ✅ ERLEDIGT
Erststart-Defaults überarbeitet — **betrifft nur neue Nutzer mit leerer IndexedDB**; Bestandsnutzer bleiben unberührt (gespeicherte Settings/Kategorien/Fälle gewinnen beim Merge `{ ...DEFAULT_SETTINGS, ...stored }` bzw. liegen schon im Snapshot).
- **Theme-Default → `light`** (`DEFAULT_SETTINGS.theme` in `format.ts`). Neue Nutzer starten im Tagmodus; bestehende behalten ihr explizit gespeichertes `theme`.
- **Start-Kategorien ersetzt** (`defaultTagGroups` in `seed.ts`): statt „Modalität" + langer „Region"-Liste nur noch **Region** (grün `#2ea043`: Gehirn · Kopf/Hals · Wirbelsäule) und **Ätiologie** (`#a371f7`: entwicklungsbedingt · exogen · neoplastisch · entzündlich · kardiovaskulär/hämatologisch · strukturell/funktionell). `MODALITY_GROUP_ID` entfernt (nirgends sonst genutzt), `ETIOLOGY_GROUP_ID` neu.
- **Demo-Fälle → eine Willkommens-/Anleitungs-Notiz** (`WELCOME_NOTE_ID = 'demo-welcome'`, reine Notiz ohne Bild): erklärt Importieren/Taggen/Annotieren/Sichern und dass man sie löschen kann. Die alten fachlichen Demo-Notizen (Mediainfarkt/ICB/MS) entfallen für neue Nutzer. *(Ein Demo-Bild mit Beispiel-Annotationen folgt später separat.)*
- **`hasOwnData` unberührt:** Logik unverändert (`!DEMO_ID_SET.has(id)`). `DEMO_CASE_IDS` enthält jetzt die neue Notiz-ID **plus** die drei Alt-IDs (nur zur Erkennung) → Bestandsnutzer, die alte Demo-Fälle nie gelöscht haben, bleiben korrekt Fall A (Willkommen) statt Fall B (Warnung).

### 34. Stabile Bildgröße in der Lightbox bei wechselnder Markierungsliste — ✅ ERLEDIGT (2026-12-17, Branch `beta`)
> **Stand:** Ursache war der Fußbereich unter dem Bild im Fluss (Kategorien, Textfelder, Markierungsliste; dazu zählte schon die bloß angeklickte Form als Zeile). Lösung: **Seitenpanel „Fall-Infos“** rechts neben dem Bild (`CaseSidePanel`), feste Breite 320 px, scrollt intern; Ein-/Ausblenden über den Knopf „Infos“ in der Kopfzeile, Anfangszustand aus `settings.notesExpandedByDefault` (neu beschriftet). Unter 900 px Breite liegt es als Einschub unten **über** dem Bild. Textfälle zeigen Kategorien und Felder in der Mitte. **Übung:** Frage und Lösung im selben Panel; ob es das Panel gibt, hängt nur davon ab, ob der Fall Frage- oder Lösungstext hat (nicht vom Aufdecken); Antwortfelder, eigene Notiz und beschriftete Markierungen erst nach dem Aufdecken (Markierungen im Bild ebenso); Fußleiste mit fester Höhe. Die **Diashow** nutzt seit #36 dieselbe Bühne mit Seitenpanel. Die Planung unten ist historisch.

Nach dem Zeichnen einer Annotation erscheint unter dem Bild die Beschriftungszeile der „Markierungen"-Liste (#31); dadurch wird die Bühne niedriger, das Bild **schrumpft und springt**. Ebenso beim Verschwinden einer Zeile (leer gelassenes Label).
- **Ziel:** Die Bildgröße bleibt stabil, wenn Zeilen in der Markierungsliste dazukommen oder verschwinden.
- **Ansatzpunkte (vor dem Bauen abwägen):** feste/reservierte Höhe für den Fußbereich (Liste scrollt intern) · Liste als Overlay/Seitenleiste statt im Fluss unter dem Bild · Bühnenhöhe nur bei Bildwechsel neu bemessen, nicht bei Listenänderungen.
- Zusammenhang: Das Annotations-Overlay ist seit dem v2-Umbau exakt an die gemessene Bildgröße gebunden — ein Größensprung verschiebt also nichts gegeneinander, ist aber optisch störend.

### 35. Eigene Notizen zu Paket-Fällen (eigene Ebene neben dem Fall) — ✅ ERLEDIGT
> **Stand:** umgesetzt als `Snapshot.personalNotes`, Zuordnung über die feste Fall-ID `pkg:<paketId>:<quellId>` (siehe Abschnitt „Pakete"). Die Planung unten ist historisch.

Gehört zur **Paket-Funktion**. Paket-Fälle sind inhaltlich schreibgeschützt (v2-Schritt 5: Titel, Felder, Bilder samt Markierungen geschützt; nur Tags änderbar). Nutzer sollen trotzdem **eigene Notizen** zu einem Paket-Fall festhalten können.
- **Ablage:** in einer **eigenen Ebene neben dem Fall**, analog zum Lernstand (`Snapshot.learning`, caseId → Eintrag) — **nicht im Fall selbst**. So **überstehen** die Notizen jede **Paket-Aktualisierung** (die den Fall-Inhalt ersetzt).
- **Zuordnung:** über die Fall-ID bzw. stabil über `origin.sourceId` (falls ein Update Fall-IDs neu vergibt) — beim Bau klären.
- **Weitergabe:** persönliche Ebene → wie der Lernstand **nicht** Teil von `stripForSharing`-Ausgaben; in Sicherung/Sync-Ordner enthalten.
- **Anzeige:** in Formular/Großansicht neben den (schreibgeschützten) Paket-Feldern, klar als „eigene Notiz" erkennbar.

### 36. Diashow-Oberfläche überarbeiten + optionaler Timer — ✅ ERLEDIGT (2026-12-18, Branch `beta`, Nutzertest bestanden 2026-12-19)
Code: `lib/slideshow/` (rein, getestet: `settings`, `timeline`, `progress`, `cine`, `cases`), `CaseViewer` (gemeinsame Bildbühne mit der Übung, Option `slideshow`), `SlideshowStartDialog`, `Slideshow`, `hooks/useCine`, `hooks/useIdleHide`. Entscheidungen Nutzer 2026-12-18.
- **Start-Dialog** (D / „Diashow“, aufgebaut wie der Übungs-Dialog, gemeinsame Bausteine `DialogControls`): Umfang Auswahl · aktuelle Ansicht · alle Fälle (vorbelegt wie beim Üben, nicht gemerkt); Reihenfolge wie die Sammlung / gemischt (= Shuffle #5); Weiter automatisch / nur per Taste; Dauer je Fall 3–120 s (**Vorgabe 20 s**); Restzeit zeigen; „Erst Bild, dann aufdecken“ (Aufdecken nach ¼, ½, ¾ der Dauer oder nur per Taste) / „Alles sofort“; Stapel als Film (5–20 Bilder/s, Schleife / hin und zurück, „Stapel ganz zeigen (Fall dauert notfalls länger)“ / „Feste Dauer (Film wiederholt sich oder bricht ab)“, je mit Tooltip und Beispiel); Häkchen **„Vollbild“** (Vorgabe an, `slideshowFullscreen`). Nicht passende Zeilen grau statt ausgeblendet, Enter startet. **Start-Knopf** nach dem Muster der Pflicht-Häkchen: immer anklickbar, grau solange etwas fehlt (kein zeigbarer Fall im Umfang, Dauer oder Bilder/s außerhalb des Bereichs); ein Klick zeigt den Hinweis an der Stelle und setzt den Fokus dorthin. Alle Werte außer dem Umfang in den Einstellungen (`SlideshowSettings`, `Settings extends SlideshowSettings`; alte Schlüssel `slideshowMetaHidden`/`slideshowAutoDrill` werden übernommen und entfernt).
- **Fälle:** Bilder, Stapel, eingebettete Videos (erste zeigbare Serie; Video einmal stumm, seine Länge verlängert die Dauer); Textfälle und Pfad-Videos übersprungen („Ohne Bild, Stapel oder Video: N, werden übersprungen.“). Set beim Start eingefroren. Serien von Hand (Bild↑/↓).
- **Zwei Phasen:** vorher Bild und Felder mit Übungs-Rolle „Frage“, danach Titel, Kategorien, Antwortfelder, eigene Notiz, Markierungen (im Bild und im Seitenpanel). Zeitplan `planCase`: Dauer je Fall, Aufdeck-Zeitpunkt als Anteil; Film-Durchlauf bzw. Video verlängern die Phasen.
- **Tasten:** Leertaste Pause/Weiter (hält auch ein laufendes Video an) · Enter aufdecken, danach nächster Fall (in der Übung zusätzlich zur Leertaste) · ← / → Fall (hebt eine Pause auf, Fall beginnt in Phase 1) · ↑/↓ Pos1/Ende Schichten · Bild↑/↓ Serie · Rad mit „Stapel durchblättern“ (S) Schichten, sonst Fall · C Film an/aus · + / − Geschwindigkeit (beides gemerkt, auch als Knöpfe in der Kopfzeile) · I Infos · F Vollbild · Strg+Rad Zoom · B/V Werkzeug · Esc beenden (im Vollbild verlässt das erste Esc nur das Vollbild). **Tastenlegende** in der Fußleiste („Enter aufdecken/weiter · ← → Fall · Leertaste Pause · Esc beenden“), blendet mit ihr aus.
- **Eingreifen** (Blättern, Rad, Zoom, Ziehen im Bild, Serienwechsel) hält Timer und Film gemeinsam an; Fußleiste „Pausiert – Leertaste setzt fort“. Der Film setzt ab der gezeigten Schicht fort (`cineResumeMs`). Ohne Timer lässt sich ein laufender Film trotzdem anhalten.
- **Fortschrittsbalken** über die ganze Show: ein Abschnitt je Fall mit sichtbarer Lücke, der überfahrene hebt sich ab (bis 120 Fälle, sonst durchgehend; springt nur zu Fallanfängen), aktueller füllt sich, Teilstrich bis zum Aufdecken, Restzeit rechts; Klick springt, Ziehen blättert, Tooltip nur „Fall 12 / 20“; bei „Nur per Taste“ nur Position.
- **Vollbild** beim Start, wenn das Häkchen gesetzt ist (Geste aus dem Start-Dialog), sonst im Fenster; F schaltet in beiden Fällen um, beim Beenden verlassen, außer es war vorher schon an. **Ausblenden** nach 2,5 s ohne Maus (Leisten, Serienleiste, Stapel-Werkzeuge, Mauszeiger; Platz bleibt, Bild springt nicht; nicht über den Leisten, nicht pausiert); bei „Restzeit zeigen“ bleibt unten eine dünne Linie.
- **Ende:** anhalten mit Ende-Bildschirm („Von vorn“ = Enter, „Beenden“), keine Endlosschleife.
- **Tarif:** Diashow samt Film im Gratis-Tarif. **Kontrast** im Browser gemessen: Start-Dialog hell ab 5,9:1, dunkel ab 6,0:1; Diashow (immer `theme-dark`) ab 5,1:1.
- **Dabei:** Bildbühne passt Bilder ein, kleine werden hochskaliert (`lib/fitSize`, Großansicht, Übung, Diashow; Zoom 100 % = eingepasst).

### 37. Konflikt-Dialog beim Synchronisieren vereinfachen — ✅ ERLEDIGT (seit 2026-12-16 auf master)
> **Stand:** umgesetzt in `ConflictDialog` + `lib/snapshotDiff.ts` (`onlyOnSide`, getestet). `FileConflict` trägt jetzt beide Stände (`folder`, `browser`) statt Fallzahlen. Je Karte: zuletzt geändert, Fälle insgesamt, „Nur hier vorhanden:" = eigene Fälle, die drüben fehlen · eigene Fälle, die hier später bearbeitet wurden · Pakete nur hier oder in anderer Version (mit Fallzahl) · Übungsergebnisse nur hier (Abgleich über den Zeitstempel der Antwort). Ist eine Karte gewählt, steht bei der anderen rot „Geht beim Übernehmen verloren:". „Abbrechen" nur beim Verbinden (`reason: 'connect'`); bei Änderungen von außen (#39) gibt es keins. Die Planung unten ist historisch.

`ConflictDialog` (Ordner-Stand ↔ Browser-Stand) auf eine eindeutige Auswahl umbauen:
- **Ordner-Stand und Browser-Stand als zwei anklickbare Karten** (mit Fallzahl + Speicherzeit, „neuer"-Hinweis wie bisher).
- Darunter nur **„Abbrechen"** und **„Übernehmen"**; „Übernehmen" ist **gesperrt, bis eine Karte gewählt** ist.
- **Keine Karte vorausgewählt** — die Wahl ersetzt den jeweils anderen Stand, daher bewusste Entscheidung statt Default.
- Ersetzt die bisherigen drei Knöpfe (Abbrechen · Browser-Stand behalten · Ordner-Stand übernehmen); Texte über `de.ts`/`en.ts`.
- **Zeigen, was beim Übernehmen verloren geht:** je Seite aufführen, was **nur dort** vorhanden ist: Anzahl eigener Fälle, installierte Pakete mit Fallzahl, Übungsergebnisse. Beispiel: „Im Browser: Paket ‚X' mit 12 Fällen und 3 eigene Fälle, die im Ordner fehlen – sie gehen beim Übernehmen des Ordner-Stands verloren."
  - **Anlass (Nutzerfund 2026-12-15):** Paket installiert, danach Ordner verbunden, Ordner-Stand übernommen → das Paket war **ohne erkennbaren Hinweis weg**.

### 38. Verkaufte Pakete an das Konto binden — ❌ OFFEN (vor dem Paketverkauf; konkretisiert in #56)
Verkaufte Pakete sind ZIP-Dateien und lassen sich frei weitergeben. **Vor dem Verkauf** braucht es eine **Bindung an das Konto beim Installieren** (Prüfung über den Hub).
- Zusammenhang: Paket-Funktion (Branch `pakete`). Lizenz-Vorschläge im Export bewusst nur „Eigenes Material, alle Rechte vorbehalten" + freie Eingabe — **nicht-kommerzielle Inhalte (z. B. CC BY-NC-SA) dürfen nicht in Pakete, die verkauft werden.**
- Offen: wie sich die Prüfung mit dem Lokal-only-Prinzip und dem Konto verträgt (z. B. einmalige Prüfung über den Hub beim Installieren, danach offline; Muster wie die Tarifabfrage mit Karenzfrist).

### 39. Sync-Ordner in einem Cloud-Ordner robust machen (Dropbox, OneDrive, Google Drive) — 🟡 TEILWEISE
Der Nutzer legt den Sync-Ordner (Weg B) in einen Cloud-Ordner; der Dienst gleicht zwischen seinen Geräten ab — **auf seine Verantwortung**. PAKS selbst spricht weiterhin mit keinem Server (kein eigener Cloud-Sync, siehe Datenschutz). Funktioniert grundsätzlich schon mit v2; damit es robust wird:
- ✅ **Änderungen von außen erkennen** (seit 2026-12-16 auf master): beim Zurückkehren ins Fenster (Fokus/`visibilitychange`, entprellt) prüft `checkExternalChanges` (Store) über `FolderAdapter.readIfChangedExternally`, ob `paks.json` seit dem letzten eigenen Lesen/Schreiben geändert wurde (erst Änderungszeit/Größe, dann `savedAt`; gleicher Stand neu abgelegt zählt nicht, eigenes laufendes Schreiben auch nicht). Dann Konflikt-Dialog (#37) im Modus `reason: 'external'` (ohne Abbrechen); bis zur Wahl schreibt PAKS nicht in den Ordner. Wahl des Ordner-Stands liest `media/` neu ein (`FolderMediaMirror.rescan`), **leert den Rückgängig-Verlauf** (sonst überschriebe Strg+Z den fremden Stand) und schreibt sofort; Wahl des Browser-Stands überschreibt den Ordner sofort. Läuft immer **vor** der Eingangsprüfung (#40).
- **Konfliktkopien erkennen:** liegen im Ordner Dateien wie „paks (Konflikt).json" oder „paks (conflicted copy).json", **deutlich warnen** und zeigen, wie man sie zusammenführt.
- **Hinweis „in Benutzung":** kleine Markierungsdatei mit Gerätename und Zeitpunkt; ein zweites Gerät warnt, solange sie frisch ist.
- **Hilfe-Text:** Ordner auf „immer auf diesem Gerät behalten" stellen; nur **ein Gerät gleichzeitig**; **private Felder liegen unverschlüsselt beim Cloud-Anbieter**; auf verwalteten Klinik-PCs nicht verfügbar.

### 40. Eingangsordner im Sync-Ordner — ✅ ERLEDIGT (seit 2026-12-16 auf master)
Unterordner **`Eingang`** im Sync-Ordner (fester Name, Teil der Daten, sprachunabhängig; beim Verbinden angelegt). Code: `lib/persistence/inbox.ts` (rein, getestet), `hooks/useInbox.ts` (Ablauf), Anzeige in `AppShell`/`Sidebar`.
- **Prüfzeitpunkte:** sobald der Ordner verbunden ist (Start, Verbinden, Wieder-Verbinden nach Schreibfehler, Einschalten der Einstellung) und bei jeder Rückkehr ins Fenster — dort **nach** der Prüfung auf Änderungen von außen (#39). Nicht verbunden / „Nicht synchronisiert" / Schreibfehler / Firefox+Safari → kein Eingang, kein Zähler (Ersatz: Dateien ins Fenster ziehen).
- **Erkennung:** nur Bild-/Videodateien direkt im Eingang (keine Unterordner); System-, versteckte, Temp- und Teildateien sowie leere Dateien zählen nicht. **Stabilitätsprüfung:** zweimal einlesen (1,5 s Abstand), nur unveränderte Dateien; wachsende → nach 3 s erneut. Nicht lesbare (nur online in der Cloud) → Hinweis. **Bereits im Bestand** (SHA-256, bis 100 MB) → nicht im Dialog, Hinweis; Klick auf „Eingang" fragt, ob sie entfernt werden.
- **Dialoge** wie beim Ablegen im Fenster: Bilder zuerst (eins → Formular, mehrere → Import), dann **je Video ein Formular nacheinander**. Automatisch nur, wenn nichts anderes offen ist und keine frische fremde Markierung `Eingang/.paks-in-arbeit.json` (Gerät + Zeit, 10 Min.) besteht; sonst nur Zähler.
- **Nach dem Anlegen:** Stand sofort schreiben (`flushToFolder`), erst dann löschen — nur Dateien, die unverändert sind und deren SHA-256 zu einem neuen Fall gehört **und** in `media/` liegt (im Formular ersetzte Bilder, Pfad-Videos, im Import entfernte Dateien bleiben). Schreiben fehlgeschlagen → Dateien bleiben, Hinweis.
- **Abbrechen:** Dateien bleiben und gelten für die Sitzung als zurückgestellt (öffnen sich erst mit einer neuen Datei wieder; über die Seitenleiste jederzeit).
- **Rückgängig** eines Eingangs-Imports legt die gelöschten Dateien aus dem Bild-Speicher in den Eingang zurück (gleicher Name, sonst „name (2).ext"; identische nicht doppelt), **Wiederherstellen** entfernt sie wieder (nur unverändert). Umgesetzt als `MutationOptions.undoEffect`.
- **Seitenleiste:** „Eingang (N)" unter „Hinzufügen", nur bei aktivem Eingang und N > 0. **Einstellung** „Eingangsordner prüfen" (`settings.inboxEnabled`, Standard an) unter „Mit Ordner synchronisieren".

### 41. Stapel: Bildfolgen durchblättern wie am PACS — ✅ ERLEDIGT (2026-12-17, Branch `beta`, Nutzertest bestanden 2026-12-19)
Ein Fall kann **mehrere Serien** haben (`Case.items`, gemischt: Einzelbild, Stapel, Video, Pfad-Video); ein **Stapel** ist eine Serie aus Schichten. **Keine DICOM-Stacks** (siehe „Was dieses Projekt NICHT ist“) — Quelle sind gewöhnliche Bild-/Videodateien.
- **Datenmodell:** `MediaItem.kind 'stack'` mit `slices: StackSlice[]` (`id`, `media` = SHA-256, `mime`, `annotations` **je Schicht**), `label?` (Serienname, alle Arten), `cover?` (Vorschau-Schicht, fehlt = mittlere). Jede Schicht ist eine eigene Datei im Bild-Speicher / `media/` (läuft ohne Sonderweg durch Sicherung, Sync-Ordner, Pakete, SHA-Prüfung, Aufräumen). Helfer in `lib/caseMedia.ts` (`FrameRef {series, slice}`, `frameAnnotations`, `withFrameAnnotations`, `coverHash`, `duplicateKey`, `stackBadge` …). **Stand-Version 3** (liest 2): ältere Versionen weisen den Stand ab, statt beim Aufräumen Schicht-Dateien zu löschen. **Paketformat 2** nur, wenn ein Paket Stapel enthält. Duplikat = gleiche Schicht-Hashes. Ein Stapel-Fall zählt als **ein** Fall; Stapel und Video-Umwandlung auch im Gratis-Tarif.
- **Bausteine `lib/stack/`** (rein, getestet außer `encode`/`videoFrames`): `naturalSort` (`Intl.Collator` numerisch, umkehrbar), `crop` (Rechteck 0..1, Vorschlag ohne 10-%-Rand: fest, ohne Bildanalyse; Knopf „Rand 10 % weg“ mit Tooltip, früher „Vorschlag“), `dedupe` (Fingerabdruck 32², Vergleich mit dem zuletzt behaltenen Bild), `limits` (**höchstens 500 Schichten**, Hinweis ab 200 MB, PNG/WebP 0,92), `navigation` (Tasten, Rad-Schritte), `encode` (Canvas), `videoFrames` (mp4box.js + WebCodecs).
- **Import (`StackImportDialog`):** „Importieren …“, mehrere Bilder ins Fenster ziehen und Eingang: Wahl „Je Bild ein Fall | Alle als Stapel in einem Fall“. Natürliche Sortierung nach Dateiname (umkehrbar), Bilder anderer Größe werden weggelassen und genannt. **Zuschnitt** (`CropEditor`) für alle Schichten gemeinsam, prüfbar per Regler; Pflicht-Häkchen „enthält keine Patientendaten“ (beim ganzen Bild ausführlicher). Format wählbar mit geschätzter Größe (Vorgabe PNG für Bilder, WebP für Videos), Serienname, Fortschritt mit Abbrechen. **Datenschutz:** Originale werden nur im Speicher dekodiert, abgelegt wird nur der Ausschnitt (AGB C4.3); auch der Batch-Import legt Dateien erst beim Importieren ab. **Eingang:** Originale nach Rückfrage (vorgewählt) löschen — nicht rückgängig machbar, weil PAKS sie nie speichert.
- **Video als Stapel:** MP4/MOV (H.264/H.265, soweit der Browser dekodiert; nur Chrome/Edge); WebM/AVI → Hinweis „als MP4 exportieren“. Bereich von/bis, Schrittweite, „gleiche aufeinanderfolgende Bilder weglassen“ (nach dem Zuschnitt), Analyse „294 Bilder → 61 verschieden“. Einstieg im Formular: eingebettetes Video „Als Stapel umwandeln …“ und „Medien“ → „+ Video als Stapel …“.
- **Formular „Medien“ (`SeriesEditor`):** bei Stapel oder mehreren Serien; Serien umordnen (erste = Kachel), benennen, entfernen, hinzufügen (Bild, Stapel aus Bildern, Video als Stapel, Video). Eingebetteter Stapel (`StackPreview`) blättert erst nach Klick. **Zuschnitt auch für Einzelbilder** („Zuschneiden …“, `ImageCropDialog`, PNG; Markierungen des Bildes fallen nach Rückfrage weg). Das **Original wird beim Schließen des Formulars endgültig gelöscht** (Browser + Sync-Ordner, `purgeMedia` im Store), sofern kein anderer Fall es verwendet; vorher wird der Stand geschrieben, der Rückgängig-/Wiederherstellen-Verlauf wird bis zum letzten Schritt gekappt, der noch auf das Original verweist (`lib/historyTrim.ts`). Nicht rückgängig machbar; ältere Sicherungen enthalten das Original weiterhin (der Dialog sagt beides vorher). Aus dem Eingang zählt das Original als übernommen und wird dort gelöscht (Entscheidung Nutzer 2026-12-17).
- **Bedienung:** `StackStage` (Schicht, Regler rechts mit Marken an Schichten mit Markierungen in deren Farbe (mehrere Farben nebeneinander; nur wenn Markierungen gezeigt werden, in der Übung also erst nach dem Aufdecken), „12 / 48“, ±15 Schichten vorgeladen, Zoom bleibt beim Blättern). ↑/↓ Schicht · Pos1/Ende erste/letzte · Bild↑/Bild↓ Serie (Serienleiste links) · B Blättern / V Verschieben (Ziehen) · Strg+Rad Zoom. **Mausrad in Großansicht und Diashow:** Schalter **„Stapel durchblättern“ (S)** ist **standardmäßig an** (Nutzertest 2026-12-18: man geht in die Großansicht und scrollt): das Rad blättert bei Stapeln die Schichten (hält an den Enden an); ausgeschaltet wechselt es den Fall. Gespeichert in `settings.stackScroll` (über Sitzungen hinweg; das frühere `stackWheel` mit Vorgabe aus wird bewusst verworfen, damit es auch bei bestehenden Einstellungen an ist). **Übung:** Rad und ↑/↓ blättern immer die Schichten, nie die Karte; Markierungen erst nach dem Aufdecken, die Lösung nennt die Schicht. Großansicht: Zeichnen je Schicht, Markierungsliste mit Schicht und Sprung (darunter „Ohne Beschriftung (N)“: unbeschriftete Formen mit Form-Symbol und Schicht, auch im Übungs-Panel nach dem Aufdecken), „Schicht N als Vorschaubild“. **Diashow** (#36): erste Serie, ↑/↓ und Rad (mit Schalter), Film (Cine). Kachel-Abzeichen „▤ 48“ bzw. Serienzahl.
- **Testdaten:** synthetische Serie und MP4 außerhalb des Repos (`Documents/PAKS-Testdaten`), Generator-Idee: Node-PNG + WebCodecs im Browser.
- **Cine:** gebaut in der Diashow (#36): 5–20 Bilder/s, Schleife oder hin und zurück; kein eigenes Feld im Datenmodell (Geschwindigkeit ist eine Einstellung der Diashow).
- **Offen:** Verschieben/Anpassen des Zuschnitts nachträglich (nur neu importieren), „Befund finden“ mit Lösungskreis auf einer Schicht.

### 42. Symbolleiste mit wenigen Gruppen, Seitenleiste nur zum Filtern — ✅ ERLEDIGT (2026-12-17, Branch `beta`)
Die Kopfzeile ist zur **Symbolleiste** (`AppToolbar`) geworden; die **Seitenleiste** dient nur noch dem Filtern (Suche, Typ, Filter, Herkunft, Kategorien) — Befehlszone, verstellbare Trennlinie (`settings.sidebarBottomHeight` entfällt) und Mini-Leiste sind weg. Kein Menüband: eine Zeile (~44 px), ruhige Knöpfe ohne Rahmen.
- **Reihenfolge (seit 2026-12-18 direkte Knöpfe, Leiste fest 56 px, Trennstrich zwischen allen Gruppen und vor dem rechten Block):** Wortmarke + Auflösung + Beta · Gruppe **Fälle** mit kleiner Überschrift: „＋ Fall“ · „Importieren“ (Eingang-Zähler am Knopf) · ▾ (Eingang (N) · Duplikate finden) · Gruppe **Lernen**: „Üben“ („fällig · neu“ im Tooltip, Punkt bei fälligen Karten) · „Diashow“ (kein ▾, solange es nur diese zwei gibt) · **Pakete** (Menü: installieren · erstellen · verwalten → Einstellungen → Pakete) · Rückgängig/Wiederherstellen · … · **Sicherung** (siehe #13) · Feedback · **Konto** (Tarifname: Konto … · Anmelden bei abgelaufener Sitzung · Konto verwalten ↗ · Tarife ansehen · Abmelden) · **⚙** (Einstellungen … · Hell/Dunkel · Rechtliches … · Über PAKS).
- **Bausteine:** `toolbar/Menu.tsx` (`ToolbarButton`, `MenuButton`, `SplitButton`; ARIA-Muster „Menu“: Pfeile/Pos1/Ende, Esc gibt den Fokus zurück, Klick daneben schließt, `lib/menuNav.ts`), Symbole in `toolbar/icons.tsx`. Gesperrte Einträge (heute nur die Fall-Grenze) bleiben sichtbar, ohne Schloss, und laufen über den Sperr-Hinweis (`useFeatureGate`, `withAddCase`).
- **Schmale Fenster** (`lib/toolbarLayout.ts`, nie zweizeilig, Höhe bleibt): Stufen nach **Messung** statt fester Breiten (AppToolbar misst den Inhalt und geht vor dem Zeichnen so lange eine Stufe weiter, bis er passt; neu bei jeder Änderung von Breite, Zählern, Speicherstand, Konto, Sprache): 1 ohne Auflösung der Wortmarke · 2 Importieren und Diashow nur als Symbol · 3 alle Gruppenwörter und Gruppenüberschriften weg (Platz der Überschrift bleibt) · 4 Feedback im Menü ⚙ · 5 Speicherstand ohne Kurztext · 6 Pakete und Rückgängig/Wiederherstellen im Menü „⋯“ · 7 Gruppe Lernen ins „⋯“ · 8 Gruppe Fälle ins „⋯“ (Punkt am „⋯“ bei fälligen Karten bzw. Dateien im Eingang) · 9 Beta-Abzeichen weg (Hinweis dann über ⚙). Sicherung, Konto („Anmelden“) und ⚙ bleiben immer sichtbar am rechten Rand; die Leiste wird nie breiter als das Fenster, die Seite scrollt nie waagrecht (`overflow-x-clip` am Wurzelelement). Alles passt bis etwa 360 px Fensterbreite; sinnvoll arbeiten lässt sich ab etwa 640 px (Seitenleiste mindestens 180 px).
- **Tastenkürzel** (`lib/shortcuts.ts`): N Fall hinzufügen · I Importieren · U Üben · D Diashow · F oder / Suche (/ braucht auf DE/CH-Tastatur Umschalt+7) · Strg+S (Cmd+S) Sicherung speichern statt „Seite speichern“. Einzeltasten nur ohne Dialog/Großansicht/Diashow/Übung und nicht in Eingabefeldern; Strg+S fängt immer ab und sichert, solange kein Dialog offen ist. Menüs und Tooltips nennen die Kürzel.
- **Stichwort-Galerie** aus der Oberfläche genommen, bis sie gebaut ist.
- **Platz für Stapel (#41) und Diashow (#36):** deren Bedienelemente gehören in die Vollbild-Ansichten; die Symbolleiste bekommt nur Einstiege (Lernen ▸ …, Fälle ▸ …).

### 43. Darstellung der Textfälle einstellbar — ❌ OFFEN (Backlog, Nutzertest 2026-12-18)
Textfälle (Kachel, Großansicht, Übung) in der Darstellung einstellbar machen:
- **Schriftart** aus einer kleinen Auswahl (lokal, kein CDN — siehe Datenschutz),
- **Schriftgröße**, **Schriftfarbe**, **Hintergrund**, **Innenabstand**.
- Vor dem Bauen klären: global in den Einstellungen (Tab Darstellung) oder je Fall; Zusammenspiel mit Hell/Dunkel (Farben je Modus?); Kachel-Vorschau mit denselben Werten.

### 44. PowerPoint-Import (.pptx) im Browser — ✅ ERLEDIGT (2026-12-18, Branch `beta`, Nutzertest bestanden 2026-12-19)
Präsentationen mit eigenen Fällen direkt einlesen, vollständig client-side (.pptx ist ein ZIP mit XML; kein Backend). Ersetzt den PPTX-Weg aus #4. Code: `lib/pptx/` (rein, getestet: `zip`, `read`, `group`, `toCases`, `selection`, `sensitive`, `render`; `thumbs` nur im Browser; `testing.ts` baut Test-Präsentationen, XML in Tests über die Entwicklungs-Abhängigkeit `@xmldom/xmldom`, im Browser `DOMParser`), `PptxImportDialog`, `PptxCaseCard`, `PptxCaseDetail`. Entscheidungen Nutzer 2026-12-18.
- **Lesen:** Folien in Präsentationsreihenfolge, ausgeblendete erkannt. Titel aus Titel-Platzhalter; übriger Text in Leserichtung (Zeilen von oben, dann links nach rechts), Aufzählungen mit „•“ und Einrückung, Tabellen als „ | “; Foliennummer/Datum/Fußzeile weg. Gruppen, `mc:AlternateContent`. **Sprechernotizen** der Folie. Bilder mit **Zuschnitt, Drehung (auch frei) und Spiegelung aus PowerPoint**; ohne diese bleibt das Original, sonst wird der gezeigte Ausschnitt als PNG abgelegt. Formen, Pfeile, Diagramme, SmartArt, EMF/WMF/TIFF bleiben weg (genannt); **keine Markierungen** aus PowerPoint (soll durch #54 abgelöst werden).
- **Folien zu Fällen:** „Je Folie ein Fall“ · „Folien mit gleichem Titel zusammenfassen“ (Zusätze wie „(Forts.)“, „2/3“ zählen nicht; „Fall 1: Glioblastom“ + „Fall 1 (Forts.)“ = ein Fall, Teil vor dem Doppelpunkt) · „Folienpaare als Frage und Antwort“ (Titel aus der Antwort, Text der ersten Folie ins Frage-Feld, der zweiten ins Antwort-Feld). In der Liste jede Grenze einzeln „zu einem Fall verbinden“ / „in zwei Fälle trennen“ (mit Tooltip). Leere Folien entfallen; Folien ohne Bild als Textfall oder weglassen (wählbar); ausgeblendete abgewählt.
- **Felder** im Dialog wählbar (Folientext, Notizen, bei Paaren Frage/Antwort; Vorgabe Beschreibung/Notizen bzw. Felder mit Übungs-Rolle). Kategorien für alle, Dateiname als freies Stichwort (wählbar), Datei-Datum.
- **Vorschau:** Karte je künftigem Fall (Folien, Titel änderbar, Bilder an-/abwählbar, Videos, Textauszug, Hinweise). Bilder auf mehr als der Hälfte der Folien (mind. 3, etwa Logos) sind abgewählt. **„Details …“:** alle Bilder groß, voller Text, **Zuschnitt je Bild** (`CropEditor`, „Rand 10 % weg“, „Für alle Bilder dieser Größe übernehmen (N)“, weil PACS-Beschriftungen meist gleich liegen).
- **Datenschutz:** Pflicht-Häkchen „Bilder, Folientext und Notizen geprüft: keine Patientendaten“ (`RequiredCheckbox`); Hinweis „möglicher Patientenbezug“ an Fällen, deren Text „geb.“, „Geb.-Datum“, „Geburtsdatum“, „DOB“, „Pat.“ oder „Name:“ enthält oder eine Ziffernfolge ab 6 Stellen (**ein Datum allein nicht**). Originale nur im Speicher; abgelegt wird nur, was importiert wird.
- **Videos:** eingebettete MP4/MOV/WebM als Video-Serien mit dem PowerPoint-Vorschaubild als Poster, einzeln abwählbar, Hinweis ab 50 MB; verknüpfte Videos und Audio bleiben weg (genannt).
- **Importieren:** alle Fälle in **einer** Änderung (ein Rückgängig-Schritt), Fortschritt mit Abbrechen; Fall-Grenze des Tarifs wie beim Bilder-Import. **Auch im Gratis-Tarif** (kein Eintrag in `FEATURE_MIN_RANK`).
- **Einstiege:** .pptx ins Fenster ziehen · „Importieren …“ (Auswahl und Ablegen; .pptx/.ppsx/.pptm) · **Eingang** (#40; danach Rückfrage, ob die Präsentation gelöscht wird, vorgewählt, nicht rückgängig machbar). Mehrere Präsentationen → einzeln ablegen.
- **Grenzen:** Hinweis ab 200 MB, abgelehnt ab 1 GB (`lib/pptx/limits.ts`). **Alte .ppt/.pps/.pot** und kennwortgeschützte Dateien (beide OLE) → Hinweis „in PowerPoint ohne Kennwort als .pptx speichern“; Vorlagen (.potx) abgelehnt.
- **Kontrast** im Browser gemessen: Dialog, Einzelansicht und Zuschnitt hell und dunkel ab 5,09:1 (abgewählte Karten gestrichelt statt mit `opacity`).
- **Folie als Ganzes (2026-12-18, Entscheidungen Nutzer):** Wahl **„Übernehmen als“** Einzelne Bilder (wie oben) · **Bildtafel** · **Ganze Folie (aus einem PDF)**; bei Tafel und Folie Häkchen „Einzelne Bilder als weitere Serien (volle Auflösung)“ (Tafel/Folie ist die erste Serie und die Kachel). Code `lib/pptx/pictures.ts` (Serien je Fall), `board.ts`, `pdfMatch.ts` (rein, getestet), `pdf.ts` (Browser).
  - **Bildtafel:** die gewählten Bilder einer Folie mit Lage, Größe, Zuschnitt, Drehung, Spiegelung und Stapelreihenfolge aus PowerPoint, nur der Bereich um die Bilder plus kleiner Rand, Hintergrund wählbar **„Schwarz“ (Vorgabe) oder „wie auf der Folie“** (gemerkt in `settings.pptxBoardBackground`; Hintergrund der Folie, sonst des Layouts, sonst des Masters, Designfarben über Theme und `clrMap` samt Helligkeit; bei Verlauf der Stopp mit dem größten Anteil, bei Hintergrundbild dessen vorherrschende Farbe; nicht lesbar = Weiß; `PptxSlide.background`), so groß, dass das schärfste Bild in voller Auflösung erscheint, **höchstens 4000 px** an der langen Kante, PNG. Abgewählte Bilder (Logos) fehlen auch auf der Tafel; Folien mit nur einem Bild bekommen das Bild selbst. Ohne Text, Pfeile, Rahmen.
  - **Ganze Folie:** der Browser kann Folien nicht zeichnen, daher „PDF dazu wählen …“ (Hinweis „Datei → Exportieren → PDF erstellen“). **pdf.js** (`pdfjs-dist`, Apache-2.0) wird erst beim Wählen geladen (eigener Teil des Builds, ~150 KB gz, plus Worker; lokal, ohne CMaps/Schriften aus dem Netz). Zuordnung: Seiten = sichtbare Folien (ausgeblendete fehlen, üblich) oder = alle Folien; sonst **gesperrt mit Grund** (beide Zahlen), ebenso bei anderem Seitenformat (Notizenseiten, Handzettel); fehlender Folientitel im Seitentext → Warnung mit Foliennummern. Folienbild 2000–4000 px nach dem schärfsten Bild, PNG. **Folien ohne Bild** werden zum Bild, ihr Text kommt zusätzlich ins Feld; ausgeblendete Folien ohne Seite behalten ihre Einzelbilder.
  - Tafel und Folie sind in Karte („Tafel“/„Folie“) und Einzelansicht Bilder wie die anderen: zuschneidbar; die Übernahme „für alle“ gilt bei Tafeln und Folien nach **Seitenverhältnis** (auf etwa 1 % genau) und **anteilig**, nicht nach Pixelzahl („Für alle Folienbilder mit diesem Seitenverhältnis übernehmen (N, anteilig)“), weil Folien je nach Bildern 2000–4000 px haben; bei Einzelbildern weiter nach exakter Größe. In der Einzelansicht steht **„Zurück zur Übersicht“** in der Fußleiste links neben „Abbrechen“ und „Importieren“. Prüf-Häkchen nennt dann auch die **Folienbilder**. Kontrast hell ab 5,80:1, dunkel ab 6,04:1.
- **Offen:** Formen als Markierungen übernehmen (#54).

### 45. PowerPoint-Export (.pptx) im Browser — ✅ ERLEDIGT (2026-12-19, Branch `beta`, Nutzertest bestanden 2026-12-19)
Fälle als Präsentation ausgeben, vollständig im Browser, nichts geht an einen Server. Bibliothek **PptxGenJS** (MIT, `pptxgenjs`), erst beim Erstellen geladen (eigener Teil des Builds, ~127 KB gz). Code: `lib/pptxExport/` (rein, getestet: `prepare`, `plan`, `shapes`, `write`, `settings`; `burn` nur im Browser), `PptxExportDialog`. Entscheidungen Nutzer 2026-12-18/19.
- **Tarif:** mit Konto, auch in Gratis (`pptxExport` in `FEATURE_MIN_RANK`; bis 2026-12-19 ganz Plus). Einstiege: Menü ▾ der Gruppe Fälle „Als PowerPoint exportieren …“ und Knopf „PowerPoint“ in der Großansicht (nur dieser Fall; nicht in Übung und Diashow).
- **Umfang:** Auswahl (wählbar ab einem markierten Fall, vorbelegt ab zwei; ebenso bei Üben, Diashow und „Paket erstellen“) · aktuelle Ansicht · alle Fälle (bzw. der eine Fall aus der Großansicht), Reihenfolge wie die Sammlung sortiert. Später: Mappe (#50).
- **Weitergabe (`prepareExport`):** läuft über `stripForSharing()`; private Felder samt Werten und die eigene Notiz nur auf ausdrückliche Wahl (nie vorbelegt, Hinweis „nicht für Vorträge gedacht“), Ort Sprechernotizen oder Folie. **Lernstand nie.** Pfad-Videos bleiben weg (genannt).
- **Paket-Fälle:** nur mit Paket-Angabe **„Nutzung in Vorträgen erlaubt“** (`PackageMeta.presentationUse`, additiv, fehlt = nicht erlaubt; im Dialog „Paket erstellen“ wählbar, in Installieren-Vorschau und Paketverwalter angezeigt), dann mit **Quellenangabe** (Paketname, Autor, Lizenz) in der Fußzeile. Sonst ausgenommen und im Dialog unter einem Aufklapper genannt, mit einem Satz Begründung — **ohne AGB-Ziffer** in der Oberfläche. `stripForSharing` hat dafür `allowPackageCase`.
- **Aufbau (`buildPlan`):** „Ein Fall je Folie“ (Titel oben, Bild links, Text rechts) · „Frage und Lösung“ (erst „Fall N“ ohne Markierungen, nur Frage-Felder; Titel nur bei Titel-Rolle Frage; dann Lösung mit allem) · „Nur Bild“ (Text in die Sprechernotizen). Je Element (Titel, jedes Feld, Kategorien, freie Stichwörter, Beschriftungen der Markierungen, private Angaben) Ort **Folie / Sprechernotizen / Weglassen**; Vorgaben: Notizen-Feld und private Angaben in die Notizen, freie Stichwörter weg. Zu langer Text wird **höchstens auf 16 pt** verkleinert (Start 20 pt), der Rest kommt mit Hinweis in die Sprechernotizen. Titelfolie wählbar.
- **Serien:** „Jede Serie auf eigener Folie“ (Vorgabe) · „Nebeneinander, bis 4 je Folie“ · „Nur die erste Serie“. **Stapel:** Vorschau-Schicht (`cover`) oder zusätzlich alle Schichten mit Markierungen. **Videos** (MP4/MOV) eingebettet mit Vorschaubild; WebM nur als Vorschaubild (Hinweis).
- **Markierungen** (`shapes.ts`): **bearbeitbare PowerPoint-Formen** (Vorgabe; Pfeil als Linie mit Spitze, Ellipse, Rechteck, Text, Nummern-Abzeichen mit dünnem Rand; Formen **ohne Schein** (wirkte in PowerPoint wie ein Schatten, Nutzertest 2026-12-19), jede Form mit ausdrücklich leerer Effektliste (`<a:effectLst/>`, `withoutEffects` in `write.ts`), damit kein Design über den Formstil einen Schatten nachreicht, Text mit echter Schriftkontur (dünn, dunkel; bei Schwarz hell); Strichstärke bildschirm-konstant, 1 px = 0,5 pt) · **ins Bild eingebrannt** (Canvas, `burn.ts`, gleiche Zeichnung wie in PAKS, mit Kontur) · weglassen.
- **Gestaltung:** 16:9, dunkler (Vorgabe) oder heller Hintergrund, Calibri; Bilder in Originalgröße, wahlweise auf 2560 px verkleinert. Eigene Vorlagen (.potx) erst später.
- **Ergebnis-Vorschau** mit Fall- und Folienzahl, geschätzter Größe (Hinweis ab 300 MB, Sperre ab 1,5 GB) und Hinweisen; Fortschritt mit Abbrechen; Datei `paks-vortrag-<Datum>.pptx`. Wahl außer Umfang und privaten Angaben gemerkt (`PptxExportSettings`, Teil von `Settings`).
- **Kontrast** im Browser gemessen: Dialog hell und dunkel ab 5,09:1.
- **Offen:** eigene Vorlagen (.potx); Umfang „Mappe“ (#50). `npm audit` meldet für die Unterabhängigkeit `image-size` DoS-Warnungen (Parser für JXL/HEIF/ICNS), hier ohne Wirkung, weil PAKS Größen selbst übergibt.

### 46. Schwarz als Markierungsfarbe + Kontur um alle Formen — ✅ ERLEDIGT (2026-12-18, Branch `beta`)
- **Kontur (Entscheidung Nutzer):** alle Formen (Pfeil, Kreis, Rechteck, Text) bekommen eine dünne Kontur, **dunkel** um bunte und helle Farben, **hell** um Schwarz (`contourColor`, `lib/annotations.ts`); 0,75 px je Seite (`CONTOUR_PX`; anfangs 1,5 px, halbiert nach Nutzertest), bildschirm-konstant wie die Strichstärke (#24). Gilt überall: Großansicht, Übung, Diashow, Stapel, Paket-Fälle. Die Pfeilspitze ist ein berechnetes Dreieck (`arrowHeadPoints`) statt eines SVG-Markers, damit sie dieselbe Kontur trägt.
- **Schwarz** `#000000` additiv in `AnnotationColor`/`ANNOTATION_COLORS`; **keine neue Format-Version** (ältere Versionen zeigen Schwarz als Rot, Entscheidung Nutzer). Heller Rand (`swatchEdge`) an Farbpunkt der Werkzeugleiste, Nummern-Abzeichen, Regler-Marken bei Stapeln und Listenpunkt in Übung/Diashow; Schrift in Listen über `useReadableText()`; davor das **Form-Symbol in der echten Farbe** der Markierung (`AnnShapeMark`; kein eigener Farbpunkt mehr, Nutzerwunsch 2026-12-18): Schwarz steht im dunklen Design auf einer kleinen weißen Fläche, Weiß im hellen auf einer dunklen, alle anderen Farben direkt auf dem Grund (die Listen liegen heute nur in Vollbild-Ansichten, also dunkel). Im Browser geprüft auf weißem, grauem und schwarzem Grund.

### 47. Klick auf eine Markierung schaltet Zeichnen ein — ✅ ERLEDIGT (2026-12-18, Branch `beta`)
> **Stand:** `AnnotationLayer` `onActivate` (über `MediaStageEditing.onActivate`, auch Stapel), nur in der Großansicht (`activateMarking` → `highlightFromList`): Klick mit höchstens 4 px Bewegung auf eine Markierung bei sichtbaren Markierungen und nicht gesperrtem Fall. Trefferfläche bei Kreis/Rechteck nur der **Rand** (die Innenfläche bleibt Bild), bei Text der ganze Kasten; Mauszeiger Hand. Der Druck wird nicht abgefangen: Ziehen ab einer Markierung verschiebt bzw. blättert weiter. Text: erster Klick wählt aus, Doppelklick bearbeitet. Die Planung unten ist historisch.
Heute muss man erst „Zeichnen“ einschalten, um eine Markierung auszuwählen und zu ändern.
- **Gewünscht:** überall, wo es „Zeichnen“ gibt (Großansicht), wählt ein **Klick ohne Ziehen** auf eine Markierung diese aus und schaltet Zeichnen ein (Werkzeug „Auswählen“, wie `highlightFromList`).
- **Mauszeiger** zeigt beim Überfahren, dass die Markierung anklickbar ist.
- **Nicht** in Übung und Diashow (dort nur Anzeige).
- Beim Bauen beachten: Ziehen/Verschieben bei Zoom und Blättern bei Stapeln dürfen nicht als Klick zählen (Schwelle wie beim Leerklick der Großansicht); Paket-Fälle und gesperrte eigene Fälle (Fall-Grenze) schalten nicht ein.

### 48. Bilder in PAKS zu einem Stapel verbinden — ❌ OFFEN (Backlog, Nutzertest 2026-12-18)
Mehrere vorhandene Bild-Fälle bzw. Bilder auswählen und zu **einem Stapel** verbinden (wie der Stapel-Import #41, aber aus dem Bestand). Haben die Bilder unterschiedliche Größen, wird höchstens die **gemeinsame Schnittmenge** übernommen.
- Vor dem Bauen klären: Reihenfolge (Auswahl, Titel, Datum), was mit den Ursprungsfällen geschieht (behalten, löschen, Felder/Tags/Markierungen übernehmen), Ausrichtung bei unterschiedlicher Größe.

### 49. Üben auf dem Handy — ❌ OFFEN (Backlog 2026-12-19)
- **Ziel:** Karteikasten unterwegs, nicht ganz PAKS. Fälle anlegen und bearbeiten bleibt am Computer.
- **Hürden:** Ordnerzugriff fehlt auf iOS; auf Android unsicher, ob Dropbox-Ordner wählbar sind, und Schreiben dort nicht atomar. Bedienung heute für Maus und Tastatur gebaut.
- **Lernstand:** freiwillig über den Server abgleichen, **nur Kennungen, Fächer, Fälligkeiten und Übungszeitpunkte, keine Inhalte**. Damit Computer und Handy nicht aneinander vorbei üben.
- **Bilder bleiben lokal;** aufs Handy über ein Paket oder die Dropbox des Nutzers (Dropbox-Schnittstelle direkt aus dem Browser).
- **Vorher** AGB Teil C und Datenschutzerklärung anpassen.
- **Bis dahin:** auf kleinen Bildschirmen ein klarer Hinweis, dass PAKS für den Computer gebaut ist.

### 50. Mappen (Lesezeichen) — ❌ OFFEN (Backlog 2026-12-19)
- Fälle **zusätzlich zu den Kategorien** in Mappen ablegen, wie Lesezeichen im Browser. Mappen liegen quer zu den Kategorien: **Kategorien sagen, was ein Fall ist, Mappen, wofür man ihn braucht** (Vortrag, Lehrfälle, Fehlerkonferenz, Prüfung).
- Eigener Bereich in der Seitenleiste, Ordnerstruktur mit **höchstens zwei Ebenen** (Mappe, Untermappe).
- Ein Fall kann in **mehreren Mappen** liegen. Die **Reihenfolge innerhalb einer Mappe** ist von Hand festlegbar.
- **Stern am Fall** legt ihn in eine Mappe, mit Wahl der Mappe (Vorgabe: zuletzt benutzte).
- Klick auf eine Mappe **filtert wie eine Kategorie** und lässt sich mit den übrigen Filtern kombinieren (Zusammenhang #16).
- **Anschlüsse:** Umfang „Mappe“ in Diashow und Üben (Diashow in der Reihenfolge der Mappe), PowerPoint-Export einer Mappe (#45), Paket aus einer Mappe erstellen.
- Mappen sind **privat** und gehen **nicht in Pakete** mit.

### 51. Item-Response-Theorie für Fallpakete — ❌ ZUKUNFT
- Ausbaustufe der **Fallpakete, nicht für private Sammlungen:** Jeder Fall eines viel genutzten Pakets bekommt eine geschätzte **Schwierigkeit**, jeder Nutzer einen **Fähigkeitswert je Thema**. Grundlage für adaptives Üben und Einstiegstests.
- **Voraussetzung:** sehr viele Antworten je Fall, eher hundert als zehn; die Antworten gehen **anonym und mit Einwilligung** an den Server. Passt zu Detektionspaketen („Befund finden“) und ARIA-Training.

### 52. Cloud-Option — ❌ ZUKUNFT
- Für Zielgruppen **ohne sensible Daten** (Lehre, andere Bildfächer), **gegen Aufpreis:** Speicherung auf dem Server, Nutzung auf allen Geräten. Ausnahme vom Grundsatz „kein Cloud-Sync“ nur für diese Zielgruppen und nur als eigene Option.
- **Technik:** Metadaten in der bestehenden Supabase-Datenbank, Bilder in Supabase Storage mit denselben Konten. Bilder im Browser zwischenspeichern, weil die Übertragung der Kostentreiber ist; bei hohen Übertragungskosten Bilder auf Cloudflare R2.
- **Voraussetzung:** Speicherung im Code sauber vom Rest getrennt; bei Gelegenheit prüfen, ohne etwas zu ändern.
- **Positionierung:** PAKS als High-End-Werkzeug für Radiologen, von dem andere Gruppen mitprofitieren. Hauptbotschaft bleibt radiologisch.

### 53. Dashboard im Hub als Startseite für Nutzer — ❌ OFFEN (Backlog 2026-12-19, nach dem Livegang)
Betrifft den Hub (Monorepo `neurorad-strukturen-app`, `apps/hub`): Startseite für Nutzer, nicht nur Verkaufsseite. **Ziel: ein Grund zur Rückkehr.**
- **STRUKTUR:** zuletzt angesehene Strukturen und Nutzungsstatistik. Dafür Aufrufe speichern und die Datenschutzerklärung ergänzen.
- **PAKS:** Kachel „PAKS öffnen / Üben“, **freiwillig** mit einer reinen Zahl wie „12 Karten fällig“, die PAKS meldet. **Keine Inhalte und keine Bilder aus PAKS im Hub.**
- **Zeitpunkt:** nach dem Livegang.

### 54. PowerPoint-Import: Formen als Markierungen übernehmen — ❌ OFFEN (Backlog 2026-12-19, Ausbaustufe von #44)
In PowerPoint gezeichnete **Pfeile, Kreise, Rechtecke und Textfelder**, die **über einem Bild** liegen, als **PAKS-Markierungen dieses Bildes** übernehmen.
- **Lage relativ zum Bild** (0..1-Koordinaten), unter Berücksichtigung von Zuschnitt, Drehung und Spiegelung des Bildes.
- **Farbe:** nächstliegende PAKS-Markierungsfarbe.
- **Gegenstück zum Export (#45)**, der Markierungen als bearbeitbare Formen schreibt.
- **Ersetzt die bisherige Festlegung in #44**, dass Formen und Pfeile aus PowerPoint nicht übernommen werden.

### 55. Zweisprachige Pakete (Deutsch/Englisch) — ❌ OFFEN (Backlog 2026-12-19)
- Beim **Erstellen eines Pakets** lassen sich alle sichtbaren Texte **in beiden Sprachen** pflegen: Titel, Felder, Beschriftungen der Markierungen, Kategorien.
- **Angezeigt** wird die in PAKS eingestellte Sprache (`settings.locale`), fehlt sie, die andere.
- **Nur für Pakete**, nicht für private Sammlungen.
- **Ausbaustufe:** Vorschlag der Übersetzung per KI, der Autor prüft.
- **Voraussetzung:** englische Oberfläche (`en.ts` vollständig).
- **Im Plan klären:** Folgen für das Paketformat (neue `formatVersion`, additiv; was ältere PAKS-Versionen zeigen), Ablage der Zweitsprache (je Text ein Sprach-Paar oder getrennte Übersetzungstabelle), Abgleich der Kategorien über den Namen bei der Installation (#Pakete) mit zwei Namen, Suche über beide Sprachen.

### 56. Schutz verkaufter Pakete — ❌ OFFEN (Backlog 2026-12-19, vor dem Verkauf des ersten Pakets)
Heute kann jeder das Paket-ZIP entpacken. Konkretisiert #38 (Bindung an das Konto).
- **Verschlüsselt:** Inhalt verkaufter Pakete verschlüsselt im ZIP. Beim Installieren holt PAKS den **Schlüssel vom Hub**, der ihn nur herausgibt, wenn **dieses Konto das Paket gekauft** hat; danach **offline wie bisher**.
- **Keine Weitergabe:** Fälle aus gekauften Paketen **nicht in eigene Pakete** übernehmbar und **nicht exportierbar** ohne „Nutzung in Vorträgen erlaubt“ (#45). `stripForSharing` lässt Paket-Fälle schon heute in „Paket erstellen“ zurück (`allowPackageCase` nur im PowerPoint-Export). **Lücke:** „Duplikate finden“ → Zusammenführen (`mergeInto`, `lib/duplicates.ts`) übernimmt Feldtexte und Tags eines Paket-Falls in einen behaltenen eigenen Fall, der danach weitergebbar ist — beim Bauen Paket-Fälle dort ausnehmen.
- **Ausbaustufe:** unsichtbares Wasserzeichen mit dem Käufer.
- **Muss vor dem Verkauf des ersten Pakets stehen.**

### 57. Text-Import aus Word (.docx), .txt und .md — ❌ OFFEN (Backlog 2026-12-19, nach #43)
Texte in **Textfälle** einlesen, etwa Checklisten; mit Bildern aus .docx auch Bild-Fälle.
- **Trennen** wahlweise nach **Überschrift** (Ebene wählbar; die Überschrift wird zum Titel), **Seitenumbruch**, **Absatz**, **Leerzeile**, **eigenem Trennzeichen** (z. B. „---“) oder **gar nicht**. Ohne Überschrift wird die erste Zeile zum Titel.
- **Vorschau, Pflicht-Häkchen** und **Hinweis auf Patientenbezug** wie beim PowerPoint-Import (#44, `lib/pptx/sensitive.ts`); Teile des .pptx-Lesers wiederverwenden (ZIP, XML, Textauszug).
- **Aufzählungen und Fettschrift** möglichst erhalten (Zusammenhang Plan „Formatierter Text“).
- **Bilder aus .docx:** jedes Bild wird eine **Serie des Falls**, in dessen Abschnitt es steht. Zu jedem Bild wird der zugehörige Text übernommen: die **Bildbeschriftung** (Formatvorlage „Beschriftung“/„Caption“), falls vorhanden, sonst der **Absatz, an dem das Bild verankert** ist. In der Vorschau ist die Zuordnung **sichtbar und korrigierbar**. Zuschnitt, Drehung und nicht darstellbare Formate (EMF, WMF) wie beim PowerPoint-Import; Leser wiederverwenden.
- **Hängt an #43** (Darstellung der Textfälle), das zuerst kommt.

### 58. Word-Export (.docx) — ❌ OFFEN (Backlog 2026-12-19, Schwester von #45)
**Ziel:** PAKS als primäre Quelle, aus der Inhalte für **Handouts, Skripte, Fallberichte und Booklets** exportiert und in Word gestaltet werden.
- **Je Fall:** Titel, Bilder (Serien), Felder nach Wahl, Kategorien. **Markierungen nur eingebrannt** (`lib/pptxExport/burn.ts`), dazu eine **Legende der beschrifteten Markierungen** unter dem Bild.
- **Auswahl, Reihenfolge und Weitergabe-Prüfung wie #45** (`lib/pptxExport/prepare.ts` wiederverwenden).
- **Fälle aus Paketen sind ausgeschlossen:** ein Dokument wird weitergegeben, „Nutzung in Vorträgen erlaubt“ deckt nur das Zeigen ab.
- **Ausbaustufe:** eigene Word-Vorlage (.dotx).
- **Bibliothek im Plan vorschlagen** (lokal im Browser, nur bei Bedarf nachgeladen wie PptxGenJS); naheliegend `docx` (MIT).

### 59. Strukturographie-Arbeitsfläche — ❌ ZUKUNFT (eigenes Projekt, nicht in PAKS)
**Methode:** erst Inhalte sammeln, dann strukturieren, dann darstellen.
- Fälle und Texte aus PAKS-Sammlungen und -Paketen auf einer **Arbeitsfläche** gruppieren, verknüpfen, hierarchisieren; Texte daneben mit **Gliederungsebenen** gestalten, auch per **Diktat** (Spracherkennung lokal im Browser, nicht über fremde Server).
- **Kern:** Struktur (Hierarchie, Reihenfolge, Verknüpfungen) und Darstellung sind **getrennt**; der Nutzer wählt und wechselt die Darstellung (Baum, Mengendiagramm, Ablauf, Matrix). Export nach PowerPoint und Word.
- **Eigenes Projekt mit eigener Adresse**, damit das Live-PAKS unberührt bleibt; es **liest das PAKS-Datenformat** (`paks.json` + `media/`, Paket-ZIP).
- **Erster Schritt:** Prototyp mit Gliederung und zwei umschaltbaren Ansichten (Baum, verschachtelte Kästen).
- **Für PAKS heißt das jetzt nur:** Datenformat und Speicherung so halten, dass ein zweites Werkzeug sie lesen kann.

### 60. Formatierter Text in Textfeldern und Textfällen — ❌ OFFEN (Plan freigegeben 2026-12-19, Umsetzung erst nach dem Livegang von PAKS, zusammen mit #43)
Gliederungsebenen, Aufzählungen, nummerierte Listen, fett, kursiv.
- **Speicherung als Markdown** (kleine Teilmenge: `**fett**`, `*kursiv*`, `- `, `1. `, Einrückung = Ebene). Bisheriger Text bleibt gültig, keine Umwandlung; Paketformat bleibt Text, keine neue Format-Version. Ältere PAKS-Versionen zeigen die Zeichen roh (lesbar, nichts geht verloren). Folge: vorhandener Text mit `*` oder `- ` am Zeilenanfang erscheint künftig formatiert.
- **Editor: Tiptap v3** (MIT, auf ProseMirror) mit Markdown-Speicherung, nur beim Bearbeiten nachgeladen (Größe im Plan messen, geschätzt 100–150 KB gz). Kleine Leiste: fett, kursiv, Aufzählung, Nummerierung, ein-/ausrücken; Tab/Umschalt+Tab ändern die Ebene, „- “ und „1. “ am Zeilenanfang beginnen eine Liste.
- **Einzeilige Felder bleiben unformatiert** (Entscheidung Nutzer). **Einfügen aus Word** wird auf die unterstützten Formate reduziert.
- **Anzeige** formatiert in Großansicht, Seitenpanel, Übung und Diashow über einen eigenen kleinen Renderer (ohne den Editor zu laden); Kachel ohne Formatierung. **Suche** ignoriert die Formatzeichen (gleicher Parser).
- **PowerPoint-Export (#45):** echte Listen mit Ebene, fett/kursiv als Textläufe. **PowerPoint-Import (#44):** Aufzählungen/Nummerierung mit Ebene und Fettschrift als Markdown statt „•“. Text-Import (#57) nutzt dasselbe.

### Zusätzlich umgesetzt (außerhalb dieser nummerierten Liste) — ✅
Kam über die „Layout der Archiv-Funktion"-Sektion oder als Ad-hoc-Wünsche dazu:
- **Vollbild-Ansicht (Lightbox):** Doppelklick öffnet groß, Pfeil-Navigation im gefilterten Set, Bearbeiten/Löschen, aufklappbares Notizfeld (Default-Klappstatus in Settings).
- **Grid-Bedienung:** Sortierung (Titel/Datum, auf/ab, persistiert) · Mehrfachauswahl (Klick / Strg / Shift) · Löschen per Entf (mit Anzahl-Rückfrage) · Drag&Drop-Tagging inkl. Mehrfachauswahl.
- **Undo/Redo** (Strg+Z bzw. Strg+Y / Strg+Shift+Z, Toolbar-Buttons + Buttons in der Lightbox-Zeichenleiste): Session-Ringpuffer am `applyMutation`-Pfad. Redo ist das Spiegelbild von Undo; beide umgehen `applyMutation`, sodass nur echte Mutationen den Redo-Stack kappen (keine widersprüchlichen Historien). Toast-Rückmeldung („Rückgängig: …" / „Wiederhergestellt: …").
- **Suche:** Groß-/Kleinschreibung-Umschalter (persistiert), Clear-✕ im Feld, Esc leert.
- **Lightbox-Politur:** Klick auf den leeren Hintergrund neben dem Bild schließt (echter Leerklick, kein Drag-Ende/Inhalts-Klick, nicht im Zeichen-Modus) · Kopfzeile: Knopfgruppen links/rechts, Titel genau zentriert dazwischen und **nie überlagert**; reicht die Mitte nicht (< 240 px, `lib/headerLayout.ts`, `useHeaderLayout`), eigene Zeile unter den Knöpfen, zentriert; Knöpfe oben verankert (springen beim Blättern nicht) · sehr hohe Bilder passen vollständig in die Bühne (minmax(0,1fr)-Grid, Overlay bleibt deckungsgleich) · Undo-Button in der Zeichenleiste.
- **Konstante Grid-Kachelhöhe:** unabhängig vom Bild-Seitenverhältnis (Bild absolut im `aspect-square`-Rahmen, `object-cover`) UND von Tag-Anzahl/-Länge (feste einzeilige Tag-Zone mit gemessenem „+N" und Ellipsis); „Notiz vorhanden" als Eck-Badge statt variabler Body-Zeile. Listen-Modus: horizontale Zeile mit festem 96px-Thumbnail.
- **Hauptbereich-Werkzeugleiste:** oben **sticky** (deckender Hintergrund, scrollende Kacheln scheinen nicht durch) · auf gleiche Höhe/Mitte wie der Sidebar-Kopf ausgerichtet · **einzeilig & container-responsive** (progressive Reduktion: „Sortieren"-Label weg, Fälle-Anzeige nur Zahl), konstante Höhe über alle Breiten. Seit #42 nur noch Trefferzahl/Auswahl, Sortierung und Ansicht (Rückgängig/Wiederherstellen in der Symbolleiste).
- **Import-Dialog:** Dateinamen-Aufteilung (Titel/Notizen) als **sichtbare** Option mit Trennzeichen + Live-Vorschau (Titel | Notiz); Wahl persistiert, teilt geladene (nicht manuell editierte) Einträge sofort neu auf (Teil von #2).
- **Eingeblendete Meldungen** (`lib/toasts.ts`, `ToastStack`, `notify(text, kind, action?)` in AppShell): gestapelt (höchstens 5, gleiche nicht doppelt), jede mit ✕. Fehler und Warnungen bleiben stehen, bis man sie wegklickt; Hinweise und Bestätigungen ~8 s, Meldungen mit Knopf (z. B. „Rückgängig“) ~10 s; Maus darüber oder Fokus darin hält die Zeit an. Code außerhalb von AppShell (lib, Store) meldet über `notify()` aus `lib/notifications.ts` (gepuffert bis zur Anzeige). Keine `window.alert` mehr für reine Hinweise; Rückfragen bleiben `window.confirm`.
- **Speichern beim Verlassen:** `visibilitychange` → hidden und `pagehide` schreiben Ausstehendes sofort statt nach 400 ms (`lib/persistence/debouncedSave.ts`).
- **Tooling/Qualität:** ESLint (`rules-of-hooks`) + Typecheck als `lint`-Script, im Build vorgeschaltet und als Pre-Commit-Hook (Husky) — nur lauffähige Stände sind committbar.

### Nächste Schritte (Stand 2026-12-17)
- **Auf `beta` (2026-12-18), getestet 2026-12-19:** Diashow (#36) Schritte 1–7 und Bilder einpassen, je ein Commit.
- **Auf `beta` (2026-12-18), Ergebnisse aus dem Nutzertest umgesetzt** (je ein Commit, kein Merge): Symbolleiste nach Messung („Nur im Browser“ bleibt länger sichtbar), Ordnername im Menü Sicherung, Titel der Großansicht nie überlagert, Auswahl-Dialog beim Laden einer Sicherung, Wiederholung nicht gewusster Karten wählbar, Knopf zu den Übungs-Einstellungen, Übersicht immer mit Karteikasten, Strg+Z nimmt das Aufdecken zurück, „Stapel durchblättern“ standardmäßig an, Pflicht-Häkchen-Muster, farbige Regler-Marken und „Ohne Beschriftung“, Zuschnitt-Knopf „Rand 10 % weg“. Danach (Skizze freigegeben) Symbolleiste mit direkten Knöpfen und Gruppenüberschriften (#42), Dialoge ohne Datenverlust beim Schließen, Markierungswerkzeug „Text“ (#17). Offen: Textfall-Darstellung (#43).
- **Auf `beta` (2026-12-17), getestet 2026-12-19:** **Stapel (#41)**, Schritte 1–9 (neue Abhängigkeit mp4box.js; Stand-Version 3 — eine ältere Version lädt diesen Stand nicht mehr); Symbolleiste (#42) und Seitenpanel in Großansicht/Übung (#34), je ein Commit (Schritte 1–8); **Karteikasten (#6, Leitner statt SM-2)**, Schritte 1–8. Nach dem Merge überträgt jeder Ladevorgang den SM-2-Stand in Fächer — vorher eine Sicherung speichern.
- **Live auf master:** v2 und Übungsmodus seit 2026-12-14; Pakete seit 2026-12-15 (✅ Nutzertest bestanden, Merge-Checkliste unten abgearbeitet); Übersetzbarkeit, Dateien ins Fenster ziehen, Eingangsordner (#40), Änderungen von außen (#39, Teil) und Konflikt-Dialog (#37) seit 2026-12-16.
- **Nächstes Vorhaben: Beta-Start** (Plan und Entscheidungen 2026-12-16; siehe „Konto & Tarif“). Hub-Seite auf Branch `paks-beta` im Monorepo: Tarife + `tier_prices`, Berechtigungsauskunft, `/abmelden`, Admin „Beta-Zugang“ erledigt; Kaufseite wartet auf die Rechtstexte. PAKS-Seite auf Branch `beta`, Reihenfolge: (1) `lib/plan` + Hub-Abfrage/Karenz ✅ · (2) Fall-Grenze in `applyMutation` + Sperr-Hinweis ✅ · (2b) **Einstellungen in Tabs** ✅ (`SettingsModal`, `SettingsTab`, `initialTab`): Darstellung · Kategorien · Felder (inkl. Dateiname-Import) · Üben · Daten & Sicherung (Sync-Ordner, Eingang, Sicherung) · Pakete; die Tabs Konto und Rechtliches kommen mit ihrem Inhalt in (3)/(4) · (3) Kontobereich im Tab „Konto“ ✅ (`AccountSettings`: Anmeldestand, Tarif mit Hinweis zu Ablauf/Frist, eigene Fälle von Grenze, zuletzt geprüft, Erneut prüfen, Anmelden/Abmelden mit sofortigem Speichern davor, Konto verwalten, Tarife ansehen) · (4) ✅ Beta-Abzeichen neben der Wortmarke (Klick → Hinweis), Knopf „Feedback geben“ in der Kopfzeile (`VITE_FEEDBACK_URL`, nur http(s), `lib/legal.ts`), Sicherungs-Erinnerung als Band nach 7 Tagen ohne Sicherung, auch mit Sync-Ordner (`lib/backupReminder.ts`, Stand in localStorage `paks.backupReminder.v1`, „Später“ = 1 Tag; ohne je eine Sicherung zählt die Frist ab den ersten eigenen Daten), Tab „Rechtliches“ (Rechtstexte der Hauptdomain, `VITE_LEGAL_BASE_URL`, Kontakt, Feedback, Datenschutz kurz) · (5) CLAUDE.md nachgezogen ✅ (Tarife und Auslieferung) · (6) **Konto vor eigenen Fällen** ✅ (2026-12-16, Schritte 1–5: Zustand „ohne Konto“, Abmelde-Regel, Sperren mit Anmelden/Konto erstellen, Startdialog + Anonymisierung, Konto-Tab). Hub dazu: Rücksprung nach Registrierung über den Bestätigungslink, produktneutrale Texte, AGB-Häkchen bei der Registrierung.
  - **Hub-Anbindung mit Tarifen.**
  - **Paddle-Produkt mit Early-Access-Preis** (bis 2026-12-19 „Gründerpreis“).
  - **Besonderer Teil PAKS in den AGB.**
  - **Produktseite.**
  - **Feedbackformular.**
- **Übersetzung:** Umzug der fest kodierten Texte erledigt (seit 2026-12-16 auf master). Datumsformate folgen der Sprache (`intlLocale` in `lib/dates.ts`). Offen: englische Texte in `en.ts` ergänzen. **Bewusst Deutsch:** die Herkunftsvermerke „(ohne Titel)“/„[aus …]“ beim Zusammenführen von Duplikaten (`lib/duplicates.ts`) — sie werden Falldaten, keine Oberfläche (Entscheidung Nutzer, 2026-12-15).
- **Vor dem Paketverkauf:** #38 (Bindung an das Konto); Basisbibliothek #7 als Paket.
- **Lern-Engine erweitern** auf Basis von `PracticeTask` : Übungsart „Befund finden" (Detektion), Quiz #11.
- **Auf `beta` (2026-12-18), getestet 2026-12-19:** PowerPoint-Import #44, Schritte 1–8, je ein Commit (neue Entwicklungs-Abhängigkeit `@xmldom/xmldom`, nur Tests); danach „Folie als Ganzes“ (Bildtafel, ganze Folie aus PDF), Schritte 1–5 (neue Abhängigkeit `pdfjs-dist`, nachgeladen).
- **Auf `beta` (2026-12-19), getestet 2026-12-19:** PowerPoint-Export #45, Schritte 1–8, je ein Commit (neue Abhängigkeit `pptxgenjs`, nachgeladen).

## Pakete-Merge-Checkliste — ✅ ERLEDIGT (Pakete seit 2026-12-15 auf master)

> Abgearbeitet; bleibt als Vorlage für künftige Merges nach master (master geht sofort live).

1. Nutzertest der Schritte 1–7 auf `pakete` bestanden.
2. Vor dem Merge eine **ZIP-Sicherung** des Live-Bestands speichern. Keine Migration nötig: `authoredPackages` und `personalNotes` sind additiv, ältere Stände laden unverändert.
3. Lokal `npm run build` grün (Lint, Typprüfung, Tests, Vite-Build).
4. Merge `pakete` → `master` (kein Squash nötig), pushen; Deployment abwarten.
5. Live-Seite neu laden: Bestand unverändert, Sync-Ordner verbindet wie bisher.
6. Stichprobe: kleines Paket aus zwei eigenen Fällen erstellen, in einem zweiten Browser-Profil installieren, Paket-Fall gesperrt, eigene Notiz und Tag setzen, neue Version erstellen und aktualisieren — Notiz und Tag bleiben.

---

## Design-Prinzipien

- **UI-Sprache: Deutsch** (Endnutzer sind deutschsprachige Radiologen)
- **Anrede: durchgängig „Sie"** (Höflichkeitsform: Sie/Ihr/Ihnen, Imperative als „Wählen Sie …") — professioneller Außenauftritt, auch für institutionelle Nutzer. Keine Du-Form in neuen Texten; gemischte Anrede vermeiden.
- **Glossar Speicher-Funktionen** (intern ↔ sichtbar) — sichtbare Texte verwenden NUR die rechte Spalte, keine Fachbegriffe („lebende Datei", „Backup", „Export/Import") und **nie „öffnen"** für diese Funktionen (Verwechslung mit Office-„öffnen", bei dem Änderungen zurückfließen):

  | Intern (Code/Doku) | Sichtbare Bezeichnung | Icon |
  |---|---|---|
  | Weg B: Sync-Ordner verbinden (`connectFolder`) | **Mit Ordner synchronisieren** · Knopf „Ordner wählen …" | Sync-Pfeile |
  | `disconnectFile` (Trennen) | **Synchronisierung beenden** | Sync-Pfeile durchgestrichen |
  | `reconnectFile` | (Erneut) synchronisieren | Sync-Pfeile |
  | `fileStatus 'connected'` / `'needs-reconnect'` | Synchronisiert / Nicht synchronisiert | – |
  | Weg A: ZIP-Sicherung (`saveBackup`, Menü Sicherung in der Symbolleiste, Strg+S) | **Sicherung speichern** (Datei `paks-sicherung-<Datum>.zip`) | Download-Pfeil |
  | Menü in der Symbolleiste (`StorageMenu`) | **Sicherung** · Stand „Nur im Browser“ wenn nicht synchronisiert | Statuspunkt |
  | Weg A: Sicherung laden (`loadBackup`) | **Sicherung laden** | Upload-Pfeil |
  | Konflikt-Dialog (`ConflictDialog`) | Karten **Ordner-Stand** / **Browser-Stand** · Knopf **Übernehmen** | – |
  | IndexedDB-Spiegel | „im Browser" | – |
  | `createPackage` / `planInstall`+`applyInstall` / `PackageManager` | **Paket erstellen** · **Paket installieren** · Einstellungen → **Pakete** | – |

  Icons zentral in `src/components/StorageIcons.tsx`.
- **Übersetzbarkeit (ab v2-Umbau):** ALLE neuen Oberflächentexte nur über die Sprachdateien `src/i18n/de.ts` (Quelle) und `src/i18n/en.ts` (vom Typ erzwungen vollständig; `null` = Platzhalter → Deutsch als Fallback). In Komponenten `const t = useT()`, außerhalb von React `translate(locale, key, params)`; Platzhalter `{name}`. Sprache in `settings.locale`. Im Code **fachneutrale Begriffe** (Fall, Bild, Kategorie, Feld) — radiologische Begriffe stehen nur in den Sprachdateien/Seeds. In lib-Code die Sprache als Parameter durchreichen (in Komponenten `useLocale()`). Hervorhebungen im Satz als `<b>…</b>` im Text statt Satzteilen (Beispiel: `rich()` in StartupStorageDialog). Mehrzahl über getrennte Schlüssel `…One`/`…Other`.
- **Code-Sprache: Englisch** (Variablen, Funktionen, Kommentare)
- **Hell- UND Dunkelmodus** – umschaltbar (`settings.theme: 'light' | 'dark'`). **Default für neue Nutzer: Hell (Tagmodus).** Bestehende Nutzer behalten ihre gespeicherte Wahl. Dunkel-Farbschema: `#0d1117` Hintergrund, `#2673ab` Akzent (Füllfarbe; bis 2026-12-18 `#2a7db8`, für weiße Schrift zu hell). (Früher „dark mode only" — der Light-Modus ist inzwischen vollwertig und der neue Standard.)
- **Kontrast (2026-12-18): Schrift mindestens 4,5:1 in Hell und Dunkel** (WCAG AA), Werte in `src/index.css` geprüft. Akzent als Schrift immer `text-accent-text`, `bg-accent` nur als Fläche (weiße Schrift 5,1:1). `text-success`/`text-danger`/`text-warning`/`text-due` sind Schriftfarben; volle Flächen mit weißer Schrift über `bg-success-fill`/`bg-danger-fill`. Frei gewählte Farben (Kategorien, Markierungen) als Schrift nur über `useReadableText()` (`lib/contrast.ts`: mischt zum Weiß bzw. Schwarz, bis es reicht), Flächen und Rahmen behalten die Originalfarbe. Keine zusätzliche `opacity` auf Text (außer bei gesperrten Bedienelementen); Platzhalter global in `text-muted`. **Vollbild-Ansichten** (Großansicht, Diashow, Übung samt Übersicht) liegen immer auf Schwarz und tragen deshalb die Klasse `theme-dark` (Farben des dunklen Designs auch im hellen; Kinder über `SurfaceThemeContext`) — sonst stand dort dunkle Schrift auf Schwarz (gemessen 1,2:1). Kontrast im Browser messen (berechnete Farbe gegen zusammengesetzten Hintergrund), nicht nur aus den Farbwerten rechnen.
- **Pflicht-Häkchen (Muster für ganz PAKS, 2026-12-18):** der Knopf dahinter wird **nicht deaktiviert**, sondern grau, aber anklickbar (`ModalButton muted`); ohne Häkchen erscheint beim Klick ein Hinweis direkt am Häkchen (rot umrandet, „Bitte bestätigen Sie zuerst dieses Häkchen.“) und der Fokus springt dorthin; mit Häkchen ist der Knopf farbig. Bausteine `useRequiredCheck` + `RequiredCheckbox`; im Einsatz in StartupStorageDialog, AnonymizationDialog, PackageCreateDialog, StackImportDialog. Andere Sperrgründe (z. B. nichts ausgewählt) deaktivieren weiterhin.
- **Dialoge schließen ohne Datenverlust (2026-12-18, `Modal`, `lib/dialogDismiss.ts`):** **Ein Klick neben einen Dialog bewirkt nichts** (Nutzertest Runde 3; früher schloss er, teils ohne Rückfrage). Schließen nur über die Knöpfe, × oder Esc. Dialoge mit Entwurf geben `dirty` an (`useDraftDirty(entwurf)` vergleicht mit dem Stand beim Öffnen): dann fragen Esc und × „Änderungen verwerfen?“ mit „Weiter bearbeiten“ (Vorgabe, Enter/Esc) und „Verwerfen“. „Abbrechen“ im Fuß schließt ohne Rückfrage. Mit `dirty`: Fall-Formular, Import, Stapel-Import, Paket erstellen, Zuschnitt, Duplikate. Neue Dialoge mit Eingaben bekommen `dirty`.
- Notizen visuell von Beschreibung abgesetzt (goldgelb: `#d4c97a`)
- Kein unnötiges UI-Rauschen – Radiologen arbeiten konzentriert

## Layout der Archiv-Funktion (analog Strukturen-App)

Das Grundlayout orientiert sich bewusst am Layout der Strukturen-App (siehe `design-referenz/`, falls vorhanden — **nur als visuelle Referenz lesen, nichts importieren**):

- **Symbolleiste oben** (seit #42): Befehle in wenigen Gruppen — Fälle · Lernen · Pakete · Rückgängig · Sicherung · Feedback · Konto · ⚙; eine Zeile, wird bei schmalem Fenster stufenweise kompakter.
- **Linke Seitenleiste (nur Filtern):** Suche, Typ, Filter, Herkunft und nutzerdefinierte Kategorien, **gruppiert** (Gruppe → Werte, z. B. „Modalität" → CT, MRT, …). Gruppen sind vom Nutzer **priorisierbar** (Reihenfolge festlegbar) und aufklappbar. Auswahl filtert das Hauptfeld.
- **Suchfeld:** über der Seitenleiste, Volltext über Titel, Beschreibung, Notizen, Tags.
- **Hauptfeld:** passende Fälle als **Kacheln** (Bild-Vorschau + Titel + Tag-Chips).
- **Vergrößerung bei Doppelklick:** Kachel öffnet sich zur **Vollbild-Ansicht** (PowerPoint-artig), mit **Navigation zum nächsten/vorherigen** Fall (Pfeiltasten + Klick), bleibt im aktuell gefilterten Set. Esc schließt zurück.
- **Fall-Infos in der Vollbild-Ansicht:** Seitenpanel rechts neben dem Bild (Kategorien, Textfelder, Markierungen; #34), per Knopf „Infos“ ein-/ausblendbar. (Früher als Hover-Klappbox geplant, dann Klappfeld unter dem Bild — das ließ das Bild springen.)

---

## Datenschutz-Entscheidungen

- **Lokal-only ist ein Feature**, kein Kompromiss
- Kein Cloud-Sync – volle Verantwortung beim Nutzer
- Hinweis beim ersten Start: keine Patientendaten hochladen
- Sync-Ordner bzw. ZIP-Sicherung als einzige Wege zum Gerätewechsel (beides nutzerkontrollierte Dateien, kein Server)
- Weitergabe an andere nur über `stripForSharing()` (private Felder und Lernstand bleiben zurück)
- Keine Telemetrie, kein Analytics, kein CDN für Schriften (alles lokal)
- **Konto nur für den Tarif:** nach außen geht nur die Tarifabfrage (Antwort in localStorage, nicht im Stand); das Konto braucht man für eigene Fälle, aber Fälle und Bilder gehen nie dorthin. Feedback läuft über ein externes Formular in einem neuen Tab, ohne Daten aus PAKS.

---

## Was dieses Projekt NICHT ist

- Kein DICOM-Viewer (Screenshots reichen für den Use Case)
- **Keine DICOM-Stacks.** Bewusst und endgültig ausgeschlossen: widerspricht dem Kernversprechen (leicht & schnell), bricht die Lokal-only-Datenschutzposition (DICOM-Header = Gesundheitsdaten), erfordert echten Viewer + Storage-Management. Nicht „Stufe 2", sondern raus.
- Kein kollaboratives Tool (single user)
- Kein Ersatz für Radiopaedia oder StatDx
- Nicht verwandt mit der Strukturen-App (anderes Produkt, anderer Stack, anderes Repo)

---

## Tarife und Auslieferung (entschieden für die Beta, 2026-12-16)

- **Auslieferung:** gehostete Web-App; Konto, Kauf und Abo über den Hub (Paddle). PAKS bleibt lokal-first: Daten im Browser bzw. Sync-Ordner, kein Cloud-Speicher.
- **Ohne Anmeldung:** nur der Anmeldebildschirm; liegen Fälle auf dem Gerät, dazu „Sicherung speichern“ und „Daten löschen“ (seit 2026-12-19, AGB C3.1; vorher Ansicht mit Willkommensfällen).
- **Kostenlos** (kostenloses Konto): **alle Funktionen** (Archiv, Import inkl. PowerPoint, eigene Felder, Üben mit Karteikasten #6, Diashow, Eingangsordner, Pakete installieren und erstellen, PowerPoint-Export, Sicherung, Sync-Ordner), aber nur bis **50 eigene Fälle** (Paket-Fälle und Willkommens-Notiz zählen nicht). Über der Grenze nur lesen, nie löschen.
- **Plus** (Rang 2): **einziger Unterschied: unbegrenzt eigene Fälle** (Entscheidung 2026-12-19; bis dahin waren Eingang, Karteikasten, Pakete erstellen und PowerPoint-Export Plus). **Early-Access-Preis** (bis 2026-12-19 „Gründerpreis“, intern im Hub `gruender`) nur monatlich, angeboten bis zum offiziellen Start; gilt für die gesamte Laufzeit des Abos.
- **Nach der Beta:** Aufteilung in mehrere Tarife (Rang 1 ist frei) — nur Konfiguration in `lib/plan/features.ts`.
- Technik und Regeln: Abschnitt „Konto & Tarif“.

> **Historisch (verworfen):** Früher war PAKS als Download für Premium-Kunden der Strukturen-App geplant, mit Zugangskontrolle außerhalb der App (kontofrei, ohne Login), und mit dem Schnitt „Lite = Archiv + eine Wiederholungs-Variante, Premium = Vielfalt der Wiederholungsmodi + SM-2“. Der Grundgedanke bleibt: Das Archiv zieht rein und beweist Wert, das Lernen ist auch in Gratis sichtbar (freies Üben).

---

## Optionale Stufe 2 (nicht jetzt)

Falls echtes „Snipping Tool"-Verhalten gewünscht wird (Region direkt auswählen, globaler Hotkey, sofort in App) – das geht NICHT in einer reinen Web-App (Browser-Sicherheit). Dann Umstieg auf **Tauri** (Rust-basiert, leichter als Electron) als Desktop-App. Das ist eine grundlegende Architektur-Entscheidung und kein inkrementelles Feature. Bis dahin deckt Clipboard-Paste (Strg+V) den Bedarf ab, da Nutzer ihre OS-Snipping-Tools ohnehin gewohnt sind.

---

## Ideen / Zukunft (geparkt — kein Code)

Strategische bzw. produktübergreifende Überlegungen, bewusst geparkt — nicht Teil der nummerierten Feature-Prioritäten.

### Marken-/Domain-Dach
Überlegung, von der produkt-/regionsgebundenen bisherigen Domain der Strukturen-App auf ein **neutrales Dach** umzustellen, unter dem die Apps als Subdomains hängen (`paks.`, `structures.`, `dd.`). Alternativ: die Apps unter dem **persönlichen Namen-Dach** (`michaelmarquardt.ch`) als Absender/Autorität, wobei die Produkte **eigenständige Domains** behalten und die Personen-Domain auf sie verweist (nicht umgekehrt).
- **Erkenntnis:** Die persönliche Domain ist im akademisch-medizinischen Kontext **nicht provinziell, sondern autoritativ**; sie ist **kein Verkaufshindernis** (Verkauf = ohnehin Migration).
- Für den **NeuroRad-Kongress** (Untersetzer-Druck) reicht die Produkt-URL neuroradiology-resources.com — die Dach-Entscheidung muss dafür **nicht erzwungen** werden.
- **Migration** bewusst **einmalig**, wenn das Mehr-Produkte-Dach Form annimmt.

### DD-App als integrierendes Werkzeug auf der Strukturen-Datenbasis
Nicht eigenständig, sondern eine **zweite Sicht auf dieselbe Datenbasis**: Strukturen geht vom **Verdacht zum Differenzierungsweg** (top-down), die DD-App vom **Merkmal zur Diagnosenliste** (bottom-up). Beide sind Projektionen einer **richtungsneutralen Merkmals-Matrix** (Diagnose × Bildgebungsmerkmal). Da die bestehenden Schemata teils top-down, teils bottom-up vorgehen, **integriert** die DD-App diese heterogenen Sichten.
- **UI-Konzept:** Seitenleiste + **zweigeteiltes Hauptfenster** (oben Merkmals-Eingabe mit Vorschlagslisten + Freitextsuche, unten die sich fortlaufend **einengende DD-Liste**). Merkmals-Eingabe als **flexibler Korb** (beliebig viele Merkmale, nicht feste Listen).
- **WICHTIG zum Datenmodell:** nur das **POSITIV Vorliegende** pro Diagnose erfassen (nicht für jede Diagnose jede Kategorie als an/abwesend festlegen). „Merkmal nicht erfasst" ≠ „Merkmal abwesend" — der Filter darf ein fehlendes Merkmal **nicht** als hartes Ausschlusskriterium behandeln, sondern als **Ranking** arbeiten (passende Diagnosen oben, nichts verschwindet wegen Erfassungslücken). **Gezielte Ausnahme:** bei echten **Diskriminatoren** (Merkmale, die zwei ähnliche Diagnosen sicher trennen, z. B. CVS-Zeichen) bewusst eine **Abwesenheits-Aussage** erfassen.
- **Vorschlagslogik:** oben nur Merkmale anbieten, die bei den **verbleibenden** Diagnosen vorkommen und noch **diskriminieren**.
- **Datenpflege:** Vokabular/Kategorien legt der **Nutzer** fest (Kernarbeit, Expertise), die **KI** ordnet anhand der vorhandenen Strukturen-Materialien zu (Fleißarbeit) — **nur aus dem festen Vokabular**, mit **Quellenangabe**, vom Nutzer **abgenommen** (Halluzinationsrisiko → Abnahme-Gate).
- **Startpunkt:** ein Gebiet **hoher Schema-Dichte** als Prototyp, nicht die ganze Neuroradiologie.
- **Architektur offen:** zweiter Modus in der Strukturen-App vs. eigene App auf gemeinsamer Datenbasis.
