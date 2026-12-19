/* Auftrag 53, Punkt 3: „Neues Design ausprobieren“ – nur in der Test-Umgebung (stamio-test) und lokal, nie in der echten App,
   bis Jonah zustimmt. Alt und neu jederzeit wechselbar (Mehr → Darstellung, oder ?look=… in der Adresse).
   Das neue Design steht in look53.css (alles unter <html data-look="neu">) und an wenigen Stellen im Aufbau (newLook()).
   Das bisherige Design „Glas“ (data-design) bleibt die Grundlage, das neue legt sich darüber.
   Auftrag 54 (6): Runde 2 mit drei Entwürfen auf derselben Grundlage – A „Ruhig“, B „Sportlich“, C „Kompakt“ (look54.css,
   <html data-look="neu" data-variant="a|b|c">). Jonah wählt; übernommen wird erst danach. Der frühere Wert „neu“ zeigt Entwurf A. */
import { APP_ENV } from './config';
import { UI, saveUi } from './store';
import './look53.css';
import './look54.css';

export type Look = 'alt' | 'a' | 'b' | 'c';
export const LOOKS: [Look, string][] = [['alt', 'Bisher'], ['a', 'A'], ['b', 'B'], ['c', 'C']];
export const LOOK_NAMES: Record<Exclude<Look, 'alt'>, string> = { a: 'Ruhig', b: 'Sportlich', c: 'Kompakt' };
/** Schalter sichtbar und wirksam? In der echten App nie. */
export const LOOK_ALLOWED: boolean = APP_ENV !== 'production';
const norm = (v: any): Look => (v === 'neu' ? 'a' : v === 'a' || v === 'b' || v === 'c' ? v : 'alt');
/** gewählter Entwurf (in der echten App immer „Bisher“) */
export function lookOf(): Look { return LOOK_ALLOWED ? norm(UI.look) : 'alt'; }
export function newLook(): boolean { return lookOf() !== 'alt'; }
export function variant(): 'a' | 'b' | 'c' | null { const l = lookOf(); return l === 'alt' ? null : l; }
export function applyLook(): void {
  if (typeof document === 'undefined') return;
  const v = variant();
  document.documentElement.dataset.look = v ? 'neu' : 'alt';
  if (v) document.documentElement.dataset.variant = v; else delete document.documentElement.dataset.variant;
}
export function setLook(v: string): void { if (!LOOK_ALLOWED) return; UI.look = norm(v); saveUi(); applyLook(); }
/** ?look=a|b|c|alt (auch „neu“) – für Bildschirmfotos und zum schnellen Wechseln */
export function lookFromUrl(href: string): void {
  if (!LOOK_ALLOWED) return;
  try { const v = new URL(href, typeof location !== 'undefined' ? location.href : undefined).searchParams.get('look'); if (v && ['neu', 'alt', 'a', 'b', 'c'].includes(v)) setLook(v); } catch (e) { /* keine gültige Adresse */ }
}
