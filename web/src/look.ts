/* Auftrag 53, Punkt 3: „Neues Design ausprobieren“ – nur in der Test-Umgebung (stamio-test) und lokal, nie in der echten App,
   bis Jonah zustimmt. Alt und neu jederzeit wechselbar (Mehr → Darstellung, oder ?look=neu bzw. ?look=alt in der Adresse).
   Das neue Design steht in look53.css (alles unter <html data-look="neu">) und an wenigen Stellen im Aufbau (newLook()).
   Das bisherige Design „Glas“ (data-design) bleibt die Grundlage, das neue legt sich darüber. */
import { APP_ENV } from './config';
import { UI, saveUi } from './store';
import './look53.css';

/** Schalter sichtbar und wirksam? In der echten App nie. */
export const LOOK_ALLOWED: boolean = APP_ENV !== 'production';
export function newLook(): boolean { return LOOK_ALLOWED && UI.look === 'neu'; }
export function applyLook(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.look = newLook() ? 'neu' : 'alt';
}
export function setLook(v: 'neu' | 'alt'): void { if (!LOOK_ALLOWED) return; UI.look = v; saveUi(); applyLook(); }
/** ?look=neu|alt (für Bildschirmfotos und zum schnellen Wechseln) */
export function lookFromUrl(href: string): void {
  if (!LOOK_ALLOWED) return;
  try { const v = new URL(href, typeof location !== 'undefined' ? location.href : undefined).searchParams.get('look'); if (v === 'neu' || v === 'alt') setLook(v); } catch (e) { /* keine gültige Adresse */ }
}
