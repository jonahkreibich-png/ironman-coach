import { readinessDate } from '../../shared/readiness';
/* Kleine Hilfen: DOM, Datum, Zahlen. */
export const $ = (s: string): any => document.querySelector(s);
export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));
export function esc(s: unknown): string { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string)); }
export function ymd(d: Date): string { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
export function todayStr(): string { return readinessDate(); }
export function addDays(s: string, n: number): string { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); }
export function daysBetween(a: string, b: string): number { return Math.round((+new Date(b + 'T12:00:00') - +new Date(a + 'T12:00:00')) / 86400000); }
export const DOW = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const DOW_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
export function dowShort(s: string): string { return DOW[new Date(s + 'T12:00:00').getDay()]; }
export function dowLong(s: string): string { return DOW_LONG[new Date(s + 'T12:00:00').getDay()]; }
export function fmtDate(s: string): string { if (!s) return ''; const p = s.split('-'); return p[2] + '.' + p[1] + '.'; }
export function de(v: any, dec?: number): string {
  if (v == null || v === '' || (typeof v === 'number' && isNaN(v))) return '–';
  const n = Number(v);
  const str = dec != null ? n.toFixed(dec) : String(Math.round(n * 100) / 100);
  return str.replace('.', ',');
}
export function parseNum(v: any): number | null { if (v == null) return null; const s = String(v).trim().replace(',', '.'); if (s === '') return null; const n = parseFloat(s); return isNaN(n) ? null : n; }
export function paceToSec(str: any): number | null { const m = /^(\d+)[:.,](\d{1,2})$/.exec(String(str || '').trim()); if (!m) return null; return parseInt(m[1]) * 60 + parseInt(m[2]); }
export function secToPace(sec: number | null | undefined): string { if (sec == null) return '–'; sec = Math.round(sec); const m = Math.floor(sec / 60), s = sec % 60; return `${m}:${String(s).padStart(2, '0')}`; }
export function round5(x: number): number { return Math.round(x / 5) * 5; }
export function round50(x: number): number { return Math.round(x / 50) * 50; }
export function rng(a: number, b: number): string { return a === b ? String(a) : a + '-' + b; }
/** Auftrag 54 (Fehlerart A11): Zahlenbereiche („137–150 bpm“, „7,0-9,0 h“) brechen sonst am Strich in zwei Zeilen um.
    Fasst jeden Bereich Zahl–Zahl im sichtbaren Text in <span class="nr"> (kein Umbruch); der Text selbst bleibt gleich.
    Läuft auf dem fertigen HTML einer Ansicht bzw. eines Fensters; nicht in Attributen, Eingabefeldern, Auswahllisten, SVG, Skripten. */
const NR_SKIP = /^<(\/?)(textarea|select|option|svg|script|style|title)\b/i;
/* Auftrag 54 (A11): ganze Zahlen mit allen Teilen („3:53:53 – 4:56:50“, „1.234–1.500 m“); vorher nur ein Teil je Seite → „3:<span>53:53 – 4:56</span>:50“ */
/* Auftrag 55: eine Einheit mit Leerzeichen dahinter bleibt mit dran („7-9 h“ brach vor dem „h“ um); angehängte („6:56–7:37/km“)
   nicht – in schmalen Tabellenspalten darf „/km“ in die nächste Zeile */
/* Auftrag 55 (A11 erweitert): auch eine einzelne Zahl bleibt bei ihrer Einheit („normal 67 / ms“ brach im Coach zwischen Zahl und Einheit um) */
/* Auftrag 56: auch Einheiten aus mehreren Teilen („68 von 100“ brach im Fließtext vor „100“ um, „52 Schläge/min“). Eine Liste für App und
   Prüfer (`brokenRanges` in tests/e2e/pruefer.ts bekommt sie übergeben) – vorher hatten beide eine eigene und liefen auseinander. */
export const NR_UNIT = '(?:von 100|\\/100 ?m|Schläge\\/min|Atemzüge\\/min|h\\/Woche|km\\/h|\\/km|bpm|min|km|kg|kcal|°C|ms|h|m|s|W|%)(?![A-Za-zÄÖÜäöüß\\d])';
const NR_RANGE = new RegExp(`\\d+(?:[.,:]\\d+)*(?:\\s?[-–]\\s?\\d+(?:[.,:]\\d+)*(?:\\s${NR_UNIT})?|\\s${NR_UNIT})`, 'g');
const NR_ANY = new RegExp(`\\d\\s?[-–]\\s?\\d|\\d\\s${NR_UNIT}`);
export function nowrapRanges(html: string): string {
  if (!NR_ANY.test(html)) return html;
  let depth = 0;
  return html.replace(/(<[^>]*>)|([^<]+)/g, (m, tag: string | undefined, txt: string | undefined) => {
    if (tag) { const s = NR_SKIP.exec(tag); if (s && !tag.endsWith('/>')) depth = Math.max(0, depth + (s[1] ? -1 : 1)); return tag; }
    return depth || !txt || !NR_ANY.test(txt) ? m : txt.replace(NR_RANGE, '<span class="nr">$&</span>');
  });
}
/** Auftrag 55 (B neu): weiche Linie durch alle Punkte (monotone Kurve nach Fritsch–Carlson: kein Überschwingen, also keine
    Spitzen und Täler, die es in den Daten nicht gibt) */
export function smoothPath(c: number[][]): string {
  const n = c.length; const f = (v: number) => v.toFixed(1);
  if (n < 3) return c.map((q, i) => (i ? 'L' : 'M') + f(q[0]) + ',' + f(q[1])).join(' ');
  const d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) { const dx = c[i + 1][0] - c[i][0]; d.push(dx ? (c[i + 1][1] - c[i][1]) / dx : 0); }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) { if (!d[i]) { m[i] = 0; m[i + 1] = 0; continue; } const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b; if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; } }
  let p = 'M' + f(c[0][0]) + ',' + f(c[0][1]);
  for (let i = 0; i < n - 1; i++) { const dx = (c[i + 1][0] - c[i][0]) / 3; p += ' C' + f(c[i][0] + dx) + ',' + f(c[i][1] + m[i] * dx) + ' ' + f(c[i + 1][0] - dx) + ',' + f(c[i + 1][1] - m[i + 1] * dx) + ' ' + f(c[i + 1][0]) + ',' + f(c[i + 1][1]); }
  return p;
}
