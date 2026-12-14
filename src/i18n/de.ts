/**
 * Deutsche Oberflächentexte — die Quelle aller Schlüssel.
 *
 * Regeln:
 * - Schlüssel sind fachneutral und nach Bereich gruppiert (`bereich.element`).
 *   Radiologische Begriffe stehen nur in den WERTEN, nie im Code oder Schlüssel.
 * - Platzhalter in geschweiften Klammern: „{count} Fälle" → t(key, { count: 3 }).
 * - Anrede durchgängig „Sie".
 * - Neue Texte zuerst hier eintragen; en.ts erzwingt per Typ, dass der Schlüssel
 *   dort ebenfalls (ggf. als Platzhalter `null`) angelegt wird.
 *
 * Bestehende, noch fest im Code stehende Texte werden in einem eigenen Schritt
 * vor dem Beta-Start hierher umgezogen.
 */
export const de = {
  'common.cancel': 'Abbrechen',
  'common.close': 'Schließen',
  'common.save': 'Speichern',
  'common.delete': 'Löschen',

  // ── Anlege-/Bearbeiten-Formular
  'caseForm.storingFile': 'Bild wird abgelegt …',
  'caseForm.chooseFile': 'Datei wählen …',
  'caseForm.zoneImagesOnly': 'Diese Fläche nimmt nur Bilder an.',
  'caseForm.zoneVideosOnly': 'Diese Fläche nimmt nur Videodateien an.',
  'caseForm.imageZoneHint': 'Bild hierher ziehen oder mit Strg+V einfügen',
  'caseForm.imageZoneScreenshot':
    'Screenshot machen (Win+Shift+S / Cmd+Shift+4), dann Strg+V — bleibt lokal',
  'caseForm.embedZoneHint':
    'Videodatei hierher ziehen — sie wird in PAKS gespeichert und ist im Detail abspielbar',
  'caseForm.referenceZoneHint':
    'Videodatei hierher ziehen — es wird ein Standbild als Vorschau erzeugt',
  'caseForm.thumbnailZoneHint':
    'Eigenen Screenshot hierher ziehen oder mit Strg+V einfügen, um die Vorschau zu überschreiben',
  'caseForm.embedLargeVideoConfirm':
    'Dieses Video ist ca. {mb} MB groß.\n\nEingebettete Videos werden vollständig in PAKS gespeichert (im Browser, im synchronisierten Ordner und in jeder Sicherung). Das vergrößert die Daten stark und verlangsamt das Speichern von Sicherungen.\n\nEmpfehlung: große Videos lieber „Per Pfad referenzieren“.\n\nTrotzdem einbetten?',
  'caseForm.videoEmbedded':
    '✓ Video eingebettet — im Detail abspielbar. Andere Datei wählen zum Ersetzen.',
  'caseForm.videoEmbeddedWithSize':
    '✓ Video eingebettet (~{mb} MB) — im Detail abspielbar. Andere Datei wählen zum Ersetzen.',
  'caseForm.registerText': '📝 Textfall',
  'caseForm.titleNewText': 'Neuer Textfall',
  'caseForm.titleEditText': 'Textfall bearbeiten',
  'caseForm.textCaseDropsImageConfirm':
    'Im Register „Textfall“ wird kein Bild gespeichert — das eingefügte Bild geht verloren. Trotzdem als Textfall speichern?',
  'caseForm.privateField': 'Privates Feld — wird nie an andere weitergegeben',

  // ── Seitenleiste
  'sidebar.typeText': 'Textfälle',
  'sidebar.withField': 'Mit {name}',

  // ── Felder in Großansicht/Diashow
  'viewer.noText': '(kein Text)',

  // ── Einstellungen: Feldverwaltung
  'settings.fields.heading': 'Felder',
  'settings.fields.intro':
    'Textfelder pro Fall. Die Reihenfolge gilt für Formular und Ansicht. Felder werden nicht gelöscht, sondern ausgeblendet — ihre Inhalte bleiben erhalten und kommen beim Einblenden zurück.',
  'settings.fields.add': '+ Feld hinzufügen',
  'settings.fields.newName': 'Neues Feld',
  'settings.fields.namePlaceholder': 'Feldname',
  'settings.fields.moveUp': 'Feld nach oben',
  'settings.fields.moveDown': 'Feld nach unten',
  'settings.fields.multiline': 'Mehrzeilig',
  'settings.fields.rows': 'Höhe (Zeilen)',
  'settings.fields.placeholder': 'Platzhalter',
  'settings.fields.placeholderHint': 'Beispieltext im leeren Feld (leer lassen für keinen)',
  'settings.fields.hidden': 'Ausgeblendet',
  'settings.fields.private': 'Privat',
  'settings.fields.privateHint':
    'Private Felder bleiben in Ihren eigenen Daten und Sicherungen, werden aber nie an andere weitergegeben (z. B. in Fallpaketen). Privat heißt nicht verschlüsselt.',
  'settings.viewer.fieldsExpanded': 'Textfelder unter dem Bild standardmäßig aufgeklappt',

  // ── Duplikate
  'duplicates.mergeAll': 'Tags & Texte übernehmen — Standard für alle Gruppen',
  'duplicates.mergeGroup': 'Tags & Texte dieser Gruppe übernehmen',
  'duplicates.mergedSummary':
    'In {merged} von {total} Gruppe(n) mit zusätzlichen Metadaten werden Tags & Texte auf den behaltenen Fall übertragen.',
  'duplicates.lossTexts': 'Text',

  // ── Erststart-Inhalte (Seed). Fachbegriffe gehören hierher, nicht in den Code.
  'seed.field.description': 'Beschreibung',
  'seed.field.notes': 'Notizen',
  'seed.field.description.placeholder': 'Typische Befundmerkmale, Fallstricke, DD …',
  'seed.field.notes.placeholder': 'Eigene Gedanken, Erinnerungshaken, persönliche Merkhilfen …',
  'seed.group.region': 'Region',
  'seed.group.region.values': 'Gehirn|Kopf/Hals|Wirbelsäule',
  'seed.group.etiology': 'Ätiologie',
  'seed.group.etiology.values':
    'entwicklungsbedingt|exogen|neoplastisch|entzündlich|kardiovaskulär/hämatologisch|strukturell/funktionell',
  'seed.welcome.title': '👋 Willkommen bei PAKS — so funktioniert es',
  'seed.welcome.description':
    'PAKS ist Ihr persönliches, lokales Bildarchiv & Lernsystem. Alle Daten bleiben auf Ihrem Gerät — kein Konto, keine Cloud. So legen Sie los:',
  'seed.welcome.notes':
    '1) Bilder importieren – per Drag & Drop, Datei-Auswahl oder Strg+V (Screenshot direkt einfügen).\n' +
    '2) Taggen – Fälle den Kategorien links zuordnen (z. B. Region, Ätiologie). Kategorien sind in den Einstellungen frei erweiterbar.\n' +
    '3) Annotieren – in der Großansicht (Doppelklick) Pfeile, Kreise und Rechtecke einzeichnen, beschriften und ein-/ausblenden.\n' +
    '4) Sichern – oben rechts mit einem Ordner synchronisieren (Sync-Pfeile, Chrome/Edge) oder per Download-Pfeil eine Sicherung speichern. Ohne Synchronisierung liegen die Daten nur im Browser und gehen bei „Browserdaten löschen“ verloren.\n\n' +
    'Diesen Textfall können Sie löschen, sobald Sie startklar sind (Mülleimer-Symbol auf der Kachel).',
  'sync.title': 'Mit Ordner synchronisieren',
  'sync.chooseFolder': 'Ordner wählen …',
  'sync.end': 'Synchronisierung beenden',
  'sync.again': 'Erneut synchronisieren',
  'sync.resume': 'Synchronisieren',
  'sync.buttonHint': 'Mit Ordner synchronisieren — jede Änderung wird laufend in einen Ordner geschrieben (Daten und Bilder)',
  'sync.unsupportedHint': 'Synchronisieren mit einem Ordner ist nur in Chrome oder Edge möglich. Sichern Sie Ihre Daten über „Sicherung speichern“ (Download-Pfeil).',
  'sync.noPermission': 'Ohne Schreibrecht kann PAKS nicht mit dem Ordner synchronisieren.',
  'sync.connectFailed': 'Synchronisieren mit dem Ordner fehlgeschlagen: {error}',
  'sync.endConfirm': 'Synchronisierung beenden?\n\nDer Ordner bleibt erhalten, wird aber nicht mehr aktualisiert. PAKS speichert danach nur noch im Browser (flüchtig) — bei „Browserdaten löschen“ gehen spätere Änderungen verloren, sofern Sie nicht erneut synchronisieren oder eine Sicherung speichern.',
  'sync.folderFallback': 'Sync-Ordner',
  'sync.state.connected': 'Synchronisiert',
  'sync.state.needsReconnect': 'Nicht synchronisiert',
  'sync.state.error': 'Schreibfehler',
  'sync.state.saving': 'Speichert …',
  'sync.indicatorTitle': 'Sync-Ordner: {name}\n(Der Browser gibt nur den Ordnernamen preis, nicht den vollständigen Pfad.)',
  'sync.indicatorTitleNone': 'Status der Synchronisierung',
  'sync.settings.intro': 'Wählen Sie einen Ordner, mit dem PAKS synchronisiert: Jede Änderung wird sofort hineingeschrieben (Datei „paks.json“ und Unterordner „media“ mit den Bildern) — ideal auf einem USB-Stick für den Gerätewechsel ohne Cloud. Eine Kopie bleibt zusätzlich im Browser erhalten. Nach jedem Neustart muss das Schreibrecht einmal per Klick neu erteilt werden. Legen Sie nur anonymisierte Bilder ab (keine Patientendaten).',
  'sync.settings.unsupported': 'Synchronisieren mit einem Ordner ist nur in Chrome oder Edge möglich. In diesem Browser sichern Sie Ihre Daten über „Sicherung speichern“ weiter unten.',
  'sync.settings.footnote': 'Ist der gewählte Ordner leer, schreibt PAKS Ihren aktuellen Bestand hinein (im Auswahl-Dialog lässt sich auch ein neuer Ordner anlegen). Enthält er bereits PAKS-Daten, wird mit ihnen synchronisiert — unterscheiden sich die Stände, fragt PAKS, welcher gilt. Speichern Sie zusätzlich gelegentlich eine Sicherung.',
  'sync.banner.folderFallback': 'den Sync-Ordner',
  'sync.banner.errorTitle': 'Synchronisierung mit {name} unterbrochen.',
  'sync.banner.errorBody': 'Ihre Daten sind sicher im Browser-Speicher — erneut synchronisieren, damit Änderungen wieder in den Ordner geschrieben werden.',
  'sync.banner.resumeTitle': 'Synchronisierung fortsetzen.',
  'sync.banner.resumeBody': 'Nach einem Neustart muss das Schreibrecht für {name} einmal per Klick erneut erteilt werden. Bis dahin speichert PAKS nur im Browser.',
  'sync.conflict.title': 'Unterschiedlicher Stand',
  'sync.conflict.body': 'Der Ordner „{name}“ enthält einen anderen Stand als der Browser. Wählen Sie, welcher Stand gilt — der andere wird dabei überschrieben. Im Zweifel: abbrechen, zuerst eine Sicherung speichern und dann erneut synchronisieren.',
  'sync.conflict.keepBrowser': 'Browser-Stand behalten',
  'sync.conflict.useFolder': 'Ordner-Stand übernehmen',
  'sync.conflict.sideFolder': 'Ordner',
  'sync.conflict.sideBrowser': 'Browser',
  'sync.conflict.newer': 'neuer',
  'sync.conflict.caseOne': '{count} Fall',
  'sync.conflict.caseOther': '{count} Fälle',
  'sync.conflict.savedAt': 'gespeichert {when}',
  'sync.conflict.savedUnknown': 'Speicherzeit unbekannt',
  'sync.conflict.explain': '„Ordner-Stand übernehmen“ ersetzt den Stand im Browser durch den Inhalt des Ordners. „Browser-Stand behalten“ überschreibt den Ordner mit Ihrem aktuellen Stand. In beiden Fällen wird danach synchronisiert.',
  'backup.title': 'Daten & Sicherung',
  'backup.intro': 'Ohne Synchronisierung liegen Ihre Fälle nur im Browser-Speicher und können durch „Browserdaten löschen“ verloren gehen. Speichern Sie regelmäßig eine Sicherung: eine ZIP-Datei mit allen Fällen und Bildern, die Sie selbst aufbewahren oder auf einen USB-Stick kopieren. Stellen Sie sicher, dass keine Patientendaten enthalten sind.',
  'backup.footnote': 'Laden ersetzt den aktuellen Stand vollständig. Spätere Änderungen landen nicht in der geladenen Datei. Entpackt ist eine Sicherung zugleich ein gültiger Sync-Ordner.',
  'backup.save': 'Sicherung speichern',
  'backup.saveCasesOne': 'Sicherung speichern ({count} Fall)',
  'backup.saveCasesOther': 'Sicherung speichern ({count} Fälle)',
  'backup.saving': 'Sicherung wird erstellt …',
  'backup.saveNow': 'Sicherung jetzt speichern',
  'backup.saved': 'Sicherung gespeichert ✓',
  'backup.load': 'Sicherung laden …',
  'backup.quickTitle': 'Sicherung speichern — alle Fälle inkl. Bilder als ZIP-Datei herunterladen',
  'backup.quickTitleConnected': 'Sicherung nicht nötig — mit Ordner synchronisiert (jede Änderung wird laufend gespeichert)',
  'backup.casesOne': '{count} Fall',
  'backup.casesOther': '{count} Fälle',
  'backup.missingOnSave': '{count} Bild(er) wurden nicht gefunden und fehlen in der Sicherung. Trotzdem speichern?',
  'backup.saveFailed': 'Die Sicherung konnte nicht erstellt werden: {error}',
  'backup.readFailed': 'Die Sicherung konnte nicht geladen werden: {error}',
  'backup.loadConfirm': 'Sicherung laden?\n\nIhr aktueller Stand ({current}) wird vollständig durch den Inhalt der Sicherung ({incoming}) ersetzt.\n\nDie geladene Datei wird danach NICHT automatisch aktualisiert — sie bleibt eine Momentaufnahme. Ist PAKS mit einem Ordner synchronisiert, wird der geladene Stand dorthin übernommen.\n\nSpeichern Sie vorher eine Sicherung, falls Sie den aktuellen Stand behalten möchten.',
  'backup.loadMissing': '\n\nAchtung: {count} Bild(er) fehlen in der Sicherung oder sind beschädigt; die betroffenen Fälle erscheinen ohne Bild.',
  'backup.loaded': 'Sicherung geladen.',
  'backup.error.notZip': 'Keine gültige ZIP-Datei. PAKS-Sicherungen heißen „paks-sicherung-….zip“.',
  'backup.error.noSnapshot': 'In der ZIP-Datei fehlt „paks.json“ — keine PAKS-Sicherung.',
  'practice.grade.again': 'Wieder',
  'practice.grade.hard': 'Schwer',
  'practice.grade.good': 'Gut',
  'practice.grade.easy': 'Leicht',
  'practice.role.question': 'Frage',
  'practice.role.answer': 'Auflösung',
  'practice.role.none': 'Nicht zeigen',
  'settings.fields.practiceRole': 'Beim Üben',
  'settings.fields.practiceRoleHint': 'Frage = vor dem Aufdecken sichtbar · Auflösung = erst nach dem Aufdecken. Unabhängig von „Ausgeblendet".',
  'settings.practice.heading': 'Übungsmodus',
  'settings.practice.intro': 'Beim Üben sehen Sie zuerst die Frage (Bild ohne Markierungen und die Felder mit der Rolle „Frage"). Mit der Leertaste decken Sie die Auflösung auf und bewerten sich selbst. Welche Felder Frage oder Auflösung sind, legen Sie oben bei den Feldern fest.',
  'settings.practice.newPerDay': 'Neue Fälle pro Tag',
  'settings.practice.newPerDayHint': 'Wie viele noch nie geübte Fälle täglich hinzukommen (0–999). Sie werden zufällig gewählt und unter die fälligen gemischt.',
  'settings.practice.titleMedia': 'Titel bei Bild- und Videofällen',
  'settings.practice.titleText': 'Titel bei Textfällen',
  'viewer.solution': 'Lösung',
  'viewer.solutionOn': 'Als Lösung markiert (für spätere Übungsarten, z. B. Befund finden) – Klick hebt die Markierung auf',
  'viewer.solutionOff': 'Als Lösung markieren (für spätere Übungsarten, z. B. Befund finden)',
  'practice.sidebar': 'Üben',
  'practice.sidebarCount': '{due} fällig · {fresh} neu',
  'practice.sidebarTitle': 'Üben – im aktuellen Set heute {due} fällig, {fresh} neu',
  'practice.start.title': 'Üben',
  'practice.start.source': 'Fälle',
  'practice.start.sourceSelection': 'Auswahl ({n})',
  'practice.start.sourceFilter': 'Aktuelle Ansicht ({n})',
  'practice.start.mode': 'Was üben?',
  'practice.start.modeDue': 'Fällige Fälle',
  'practice.start.modeDueHint': '{due} fällig · {fresh} neu (von {freshTotal} neuen; höchstens {perDay} neue pro Tag). Die Bewertung bestimmt, wann ein Fall wiederkommt.',
  'practice.start.modeAll': 'Alle aus der Auswahl',
  'practice.start.modeAllHint': '{n} Fälle. Freies Üben: Bewertungen werden protokolliert, der Wiederholungsplan bleibt unverändert.',
  'practice.start.shuffle': 'Reihenfolge mischen',
  'practice.start.task': 'Übungsart',
  'practice.task.selfRating': 'Selbstbewertung',
  'practice.task.detection': 'Befund finden',
  'practice.start.reveal': 'Auflösung',
  'practice.start.revealImmediate': 'Sofort nach jedem Fall',
  'practice.start.revealEnd': 'Erst am Ende',
  'practice.start.revealFixed': 'Bei der Selbstbewertung wird jeder Fall sofort aufgelöst.',
  'practice.start.excluded': '{n} Textfälle ohne Frage werden übersprungen (Titel oder ein Feld mit der Rolle „Frage" fehlt).',
  'practice.start.nothing': 'Heute ist hier nichts zu üben.',
  'practice.start.go': 'Üben starten ({n})',
  'practice.session.progress': '{pos} / {total}',
  'practice.session.undo': 'Rückgängig',
  'practice.session.undoTitle': 'Letzte Bewertung zurücknehmen (Strg+Z)',
  'practice.session.finish': 'Beenden',
  'practice.session.finishTitle': 'Sitzung beenden und Übersicht zeigen (Esc)',
  'practice.session.reveal': 'Aufdecken',
  'practice.session.revealKey': 'Leertaste',
  'practice.session.free': 'Freies Üben – der Wiederholungsplan bleibt unverändert',
  'practice.session.again': 'kommt in dieser Sitzung noch einmal',
  'practice.session.markings': 'Markierungen',
  'practice.session.noMedia': 'Video außerhalb von PAKS: {path}',
  'practice.when.today': 'heute',
  'practice.when.tomorrow': 'morgen',
  'practice.when.days': 'in {n} Tagen',
  'practice.summary.title': 'Übersicht',
  'practice.summary.cases': '{n} Fälle geübt',
  'practice.summary.answers': '{n} Bewertungen',
  'practice.summary.skipped': '{n} nicht mehr drangekommen',
  'practice.summary.duration': 'Dauer {time}',
  'practice.summary.firstTry': 'Gezählt wird der erste Versuch je Fall.',
  'practice.summary.failed': 'Nicht gewusst ({n})',
  'practice.summary.allKnown': 'Alles gewusst.',
  'practice.summary.empty': 'Es wurde nichts bewertet.',
  'practice.summary.repeatFailed': 'Nicht gewusste erneut üben',
  'practice.summary.close': 'Schließen',
  'practice.summary.openHint': 'Klick öffnet den Fall in der Vollbild-Ansicht.',
  'backup.error.isPackage': 'Das ist ein Paket, keine Sicherung. Pakete installieren Sie über „Paket installieren …“.',
  'package.error.notZip': 'Keine gültige ZIP-Datei. PAKS-Pakete heißen „paket-….zip“.',
  'package.error.isBackup': 'Das ist eine Sicherung, kein Paket. Sicherungen laden Sie unter Einstellungen → „Sicherung laden …“.',
  'package.error.noPackage': 'In der ZIP-Datei fehlt „paket.json“ — kein PAKS-Paket.',
  'package.error.newerFormat': 'Das Paket stammt aus einer neueren PAKS-Version. Bitte aktualisieren Sie PAKS.',
  'package.error.invalid': 'Die Paketdatei ist beschädigt oder unvollständig.',
  'package.error.invalidMeta': 'Bitte Name, Version (z. B. 1.0) und Lizenz angeben.',
} as const satisfies Record<string, string>

export type MessageKey = keyof typeof de
