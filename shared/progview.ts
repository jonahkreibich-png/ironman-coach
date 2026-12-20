/* Auftrag 56 (4): einheitliche Anzeige einer Prognose – für alle Zieltypen gleich aufgebaut:
     „Erwartet am 04.04.“  2:00 · 1:57–2:04
     Ziel 1:50 · noch 10 min            (oder „Ziel 2:10 · 5 min Luft“)
     kleiner Verlauf (Fortschritt), Basis-Zeile je Sportart, Sicherheit hoch/mittel/gering mit Grund,
     „Was bringt am meisten“ (1–2 Punkte); alles andere unter „Details“ (web/src/views/fortschritt.ts).
   Dazu der Prüfer progIssues: Zahlen endlich und im Bereich, Basis-Zeile je Sportart, keine Widersprüche, Texte sauber. */
import type { Goal } from './goals';
import { legsOf } from './goals';
import type { Prognosis } from './prognosis';
import { wishTarget } from './goalcheck';
import { textIssues } from './texttidy';

export type ConfWord = 'hoch' | 'mittel' | 'gering';
export interface ProgView {
  when: string; main: string; range: string; best: number; low: number; high: number; approx: boolean;
  /** Zeitformat aller drei Zahlen: m:ss (unter 1 h), h:mm (ab 1 h), h:mm:ss (Bereich über die Stunde – sonst „1:00 · 59:14–1:02“) */
  fmt: 'ms' | 'hm' | 'hms';
  target: number | null; goalLine: string | null; basis: string[]; conf: ConfWord; confWhy: string; gains: string[];
}
/** h:mm ab einer Stunde, sonst m:ss */
export const hmShort = (s: number) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
const p2 = (n: number) => String(n).padStart(2, '0');
export function fmtIn(s: number, fmt: 'ms' | 'hm' | 'hms'): string {
  s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return fmt === 'hms' ? `${h}:${p2(m)}:${p2(x)}` : fmt === 'hm' ? `${h}:${p2(Math.floor(s % 3600 / 60))}` : `${Math.floor(s / 60)}:${p2(x)}`;
}
const gapText = (s: number) => { s = Math.abs(s); return s >= 90 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`; };
const dm = (d: string) => `${+d.slice(8, 10)}.${+d.slice(5, 7)}.${d.slice(2, 4)}`;

export function progView(goal: Goal, p: Prognosis): ProgView | null {
  if (!p || !p.ok || !p.total) return null;
  const race = p.race || null;
  const t = race ? race.total : p.total;
  const approx = !!(race && race.approx);
  const target = wishTarget(goal, p);
  const conf0 = race ? race.confidence || p.confidence : p.confidence;
  const conf: ConfWord = conf0 === 'niedrig' ? 'gering' : conf0;
  const reasons = (p.confReasons || []).filter(Boolean);
  // Grund: bei gering/mittel der wichtigste Grund; ein ferner Wettkampf ist ein eigener, verständlicher Grund
  const far = race && race.horizon === 'lang' ? 'Wettkampf in über einem Jahr: nur ein grober Bereich' : null;
  const confWhy = conf === 'hoch' ? 'genug aktuelle Werte' : (far || reasons[0] || 'noch wenige Werte');
  let goalLine: string | null = null;
  if (target) {
    const d = t.best - target;
    goalLine = Math.abs(d) < 30 ? `Ziel ${hmShort(target)} · fast genau getroffen` : d > 0 ? `Ziel ${hmShort(target)} · noch ${gapText(d)}` : `Ziel ${hmShort(target)} · ${gapText(d)} Luft`;
  }
  const gains = (p.gains && p.gains.length ? p.gains : p.improve ? [p.improve] : []).slice(0, 2);
  const fmt = Math.round(t.high) < 3600 ? 'ms' : Math.round(t.low) >= 3600 ? 'hm' : 'hms';
  return { when: race ? `Erwartet am ${dm(race.date)}` : 'Wenn du heute starten würdest', main: (approx ? '≈ ' : '') + fmtIn(t.best, approx ? 'hm' : fmt), range: approx ? `ca. ${race!.approx}` : `${fmtIn(t.low, fmt)}–${fmtIn(t.high, fmt)}`,
    best: t.best, low: t.low, high: t.high, approx, fmt: approx ? 'hm' : fmt, target, goalLine, basis: p.basis || [], conf, confWhy, gains };
}

const SPORT_WORD: Record<string, string> = { swim: 'Schwimmen', bike: 'Rad', run: 'Laufen' };
/** Zeit aus der Anzeige zurück in Sekunden (im Format der Anzeige) */
const back = (s: string, fmt: ProgView['fmt']): number => { const m = /(\d+):(\d{2})(?::(\d{2}))?/.exec(s); if (!m) return NaN; return m[3] != null ? +m[1] * 3600 + +m[2] * 60 + +m[3] : fmt === 'hm' ? +m[1] * 3600 + +m[2] * 60 : +m[1] * 60 + +m[2]; };
const shape = (s: string) => (s.match(/\d+(?::\d{2})+/g) || []).map(x => x.split(':').length);
/** Prüfer (Auftrag 56): leere Liste = in Ordnung */
export function progIssues(goal: Goal, p: Prognosis, v: ProgView | null = progView(goal, p)): string[] {
  const out: string[] = [];
  if (!p || !p.ok) return out;
  if (!v) return ['Prognose ohne Anzeige'];
  const all = [p.total!, ...(p.parts || []), ...(p.race ? [p.race.total, ...p.race.parts] : [])];
  for (const x of all) if (!x || ![x.best, x.low, x.high].every(n => Number.isFinite(n) && n > 0) || x.low > x.best + 0.5 || x.high < x.best - 0.5) out.push(`Zahl ungültig oder außerhalb des Bereichs: ${x && x.label}`);
  // Hauptzahl = wahrscheinlichster Wert, innerhalb des angezeigten Bereichs (in der Einheit der Anzeige)
  const unit = v.fmt === 'hm' ? 60 : 1;
  const mainS = back(v.main, v.fmt);
  if (!(Math.abs(mainS - v.best) <= unit)) out.push(`Hauptzahl ${v.main} passt nicht zu ${Math.round(v.best)} s`);
  if (!v.approx) {
    const [lo, hi] = v.range.split('–').map(x => back(x, v.fmt)); if (!(lo <= mainS + unit && hi >= mainS - unit)) out.push(`Hauptzahl ${v.main} außerhalb von ${v.range}`);
    // Fehlerart P12: alle Zeiten einer Zeile im selben Format (nicht „1:00 · 59:14–1:02“)
    if (new Set([...shape(v.main), ...shape(v.range)]).size > 1 || (v.fmt === 'ms' && mainS >= 3600)) out.push(`Zeitformat gemischt: ${v.main} · ${v.range}`);
  }
  // Basis-Zeile je Sportart des Ziels
  for (const sp of [...new Set(legsOf(goal).map(l => l.sport))]) if (!v.basis.some(b => b.startsWith(SPORT_WORD[sp] + ':'))) out.push(`Basis-Zeile fehlt: ${SPORT_WORD[sp]}`);
  // Widersprüche
  if (v.target && v.goalLine) {
    if (/noch/.test(v.goalLine) && v.best <= v.target) out.push('„noch“, obwohl die Prognose schneller als das Ziel ist');
    if (/Luft/.test(v.goalLine) && v.best > v.target) out.push('„Luft“, obwohl die Prognose langsamer als das Ziel ist');
  }
  // Fehlerart E7: derselbe Wert-Name mit zwei verschiedenen Zahlen in einer Karte (Basis 22,5 km/h, Annahmen 20,2 km/h)
  const named = new Map<string, Set<string>>();
  for (const t of [...v.basis, ...(p.assumptions || [])]) for (const m of String(t).matchAll(/(Schwellen-Tempo|Schwelle|FTP|Kraul|Brust)\s+(\d+(?:[:,]\d+)?)\s*(km\/h|\/km|W\b|\/100 m)/g)) {
    const k = m[1] + ' ' + m[3]; const set = named.get(k) || new Set<string>(); set.add(m[2]); named.set(k, set);
  }
  for (const [k, set] of named) if (set.size > 1) out.push(`Widerspruch: ${k.split(' ')[0]} ${[...set].join(' und ')} ${k.split(' ').slice(1).join(' ')}`);
  if (v.conf === 'hoch' && v.basis.some(b => /hochgerechnet|aus deinen Angaben geschätzt/.test(b))) out.push('Sicherheit „hoch“, aber Basis nur geschätzt');
  if (v.conf !== 'hoch' && !v.confWhy) out.push('Sicherheit ohne Grund');
  if (v.gains.length > 2 || (p.gains || []).length > 2) out.push('mehr als 2 Punkte unter „Was bringt am meisten“');
  for (const t of [v.when, v.goalLine || '', ...v.basis, v.confWhy, ...v.gains].filter(Boolean)) for (const i of textIssues(t)) out.push(`Text „${t}“: ${i}`);
  return out;
}
