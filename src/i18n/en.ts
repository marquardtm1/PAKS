/**
 * Englische Oberflächentexte.
 *
 * Jeder Schlüssel aus de.ts MUSS hier stehen (vom Typ erzwungen) — so geht beim
 * Hinzufügen kein Text verloren. `null` = Platzhalter, noch nicht übersetzt;
 * angezeigt wird dann der deutsche Text.
 */
import type { MessageKey } from './de'

export const en: Record<MessageKey, string | null> = {
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.save': 'Save',
  'common.delete': 'Delete',

  'caseForm.embedLargeVideoConfirm': null,
  'caseForm.storingFile': null,
  'caseForm.chooseFile': 'Choose file …',
  'caseForm.zoneImagesOnly': null,
  'caseForm.zoneVideosOnly': null,
  'caseForm.imageZoneHint': null,
  'caseForm.imageZoneScreenshot': null,
  'caseForm.embedZoneHint': null,
  'caseForm.referenceZoneHint': null,
  'caseForm.thumbnailZoneHint': null,
  'caseForm.videoEmbedded': null,
  'caseForm.videoEmbeddedWithSize': null,

  'seed.field.description': null,
  'seed.field.notes': null,
  'seed.group.region': null,
  'seed.group.region.values': null,
  'seed.group.etiology': null,
  'seed.group.etiology.values': null,
  'seed.welcome.title': null,
  'seed.welcome.description': null,
  'seed.welcome.notes': null,
}
