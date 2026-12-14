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
} as const satisfies Record<string, string>

export type MessageKey = keyof typeof de
