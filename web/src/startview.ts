/* Auftrag 48: Start wie eine echte App.
   Nach einem Neustart bzw. längerer Zeit im Hintergrund beginnt die App auf „Heute“, der Plan auf der aktuellen Woche, Fenster zu, oben.
   Nach einem kurzen App-Wechsel bleibt alles, wie es war. Nur die Ansicht wird zurückgesetzt: Daten, Entwürfe (Extra-Einheit, Coach-Text),
   Einstellungen und alles im Hintergrund (Speichern, Abgleich, Analyse, Mitteilungen) bleiben unberührt.
   - Kalter Start (Seite neu geladen, auch wenn iOS die App beendet hat): zurück, wenn die App länger als COLD_KEEP_MS weg war.
     Kürzer heißt: Update-Neuladen oder iOS hat die App bei einem kurzen Wechsel beendet → Ansicht bleibt.
   - Warmer Start (App kommt aus dem Hintergrund zurück): zurück nach RESET_AFTER_MS.
   - Öffnen über eine Mitteilung bzw. einen Link: der Link gewinnt (openFromUrl läuft nach dem Zurücksetzen bzw. setzt linkedAt). */
import { UI, saveUi } from './store';

export const RESET_AFTER_MS = 30 * 60 * 1000;
export const COLD_KEEP_MS = 2 * 60 * 1000;
let linkedAt = -Infinity;
/** openFromUrl meldet hier, dass ein Link die Ansicht bestimmt (kein Zurücksetzen gleich danach) */
export function noteDeepLink(): void { linkedAt = Date.now(); }

/** Ansicht auf den Anfang: Heute, Plan auf der aktuellen Woche (planWeek leer = aktuelle Woche), keine Unterseite, kein Bearbeiten-Modus */
export function resetViewState(ui: any = UI): void {
  ui.tab = 'heute'; ui.sub = null; ui.planWeek = null; ui.planDate = null; ui.planEdit = false;
}
/** beim Start vor dem ersten Zeichnen: true = Ansicht zurückgesetzt */
export function coldStartView(now = Date.now()): boolean {
  const left = +UI.leftAt || 0;
  const reset = !left || now - left >= COLD_KEEP_MS || now < left;
  if (reset) resetViewState();
  UI.leftAt = 0; saveUi();
  return reset;
}
/** Zeitpunkt merken, an dem die App in den Hintergrund ging bzw. geschlossen wurde */
export function markLeft(now = Date.now()): void { if (UI.leftAt) return; UI.leftAt = now; saveUi(); }  // erstes Verlassen zählt (iOS beendet die App oft erst später)
/** Rückkehr aus dem Hintergrund: true = die Ansicht soll zurück auf den Anfang */
export function shouldResetOnReturn(now = Date.now()): boolean {
  const left = +UI.leftAt || 0;
  if (!left) return false;
  if (now - linkedAt < 5000) return false;
  return now - left >= RESET_AFTER_MS;
}
