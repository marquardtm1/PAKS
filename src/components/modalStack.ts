/** Offene Modals in Öffnungsreihenfolge — Esc gilt nur dem obersten. */
export const openModals: object[] = []

/** true, solange irgendein Modal offen ist (z. B. für das Ablegen von Dateien im Fenster). */
export function isAnyModalOpen(): boolean {
  return openModals.length > 0
}
