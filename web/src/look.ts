/* Auftrag 53, Punkt 3: „Neues Design ausprobieren“ – nur in der Test-Umgebung (stamio-test) und lokal, nie in der echten App,
   bis Jonah zustimmt. Alt und neu jederzeit wechselbar (Mehr → oben, oder ?look=… in der Adresse).
   Auftrag 54 (6): drei Entwürfe A/B/C; Jonah hat B gewählt.
   Auftrag 55: „B neu“ – ein Design-System (web/src/ds.css, Regeln in docs/design/system.md) über dem bisherigen Design „Glas“
   (<html data-look="neu" data-variant="b">). Frühere gespeicherte Werte („neu“, „a“, „b“, „c“) zeigen jetzt B neu. */
import { APP_ENV } from './config';
import { UI, saveUi } from './store';
import './ds.css';

export type Look = 'alt' | 'b';
export const LOOKS: [Look, string][] = [['alt', 'Bisher'], ['b', 'B neu']];
/** Schalter sichtbar und wirksam? In der echten App nie. */
export const LOOK_ALLOWED: boolean = APP_ENV !== 'production';
const norm = (v: any): Look => (v === 'neu' || v === 'a' || v === 'b' || v === 'c' ? 'b' : 'alt');
/** gewähltes Design (in der echten App immer „Bisher“) */
export function lookOf(): Look { return LOOK_ALLOWED ? norm(UI.look) : 'alt'; }
export function newLook(): boolean { return lookOf() !== 'alt'; }
export function variant(): 'b' | null { const l = lookOf(); return l === 'alt' ? null : l; }
export function applyLook(): void {
  if (typeof document === 'undefined') return;
  const v = variant();
  document.documentElement.dataset.look = v ? 'neu' : 'alt';
  if (v) document.documentElement.dataset.variant = v; else delete document.documentElement.dataset.variant;
}
export function setLook(v: string): void { if (!LOOK_ALLOWED) return; UI.look = norm(v); saveUi(); applyLook(); }
/** ?look=b|alt (auch die früheren „neu“, „a“, „c“) – für Bildschirmfotos und zum schnellen Wechseln */
export function lookFromUrl(href: string): void {
  if (!LOOK_ALLOWED) return;
  try { const v = new URL(href, typeof location !== 'undefined' ? location.href : undefined).searchParams.get('look'); if (v && ['neu', 'alt', 'a', 'b', 'c'].includes(v)) setLook(v); } catch (e) { /* keine gültige Adresse */ }
}
