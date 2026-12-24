/* Auftrag 56 (2): Rechnung für das Detail-Blatt eines Verlaufs – dieselbe für alle Trends und für die Scores im Fortschritt
   (Anzeige in web/src/views/trendsheet.ts). Ohne Browser testbar: Zeitraum, Kennzahlen (aktuell, Ø, min, max, Änderung gegenüber
   dem Zeitraum davor), 7-Tage-Schnitt, Markierungen (Test, Wettkampf, krank, Pause) und „Was hilft“. */
import * as C from './core';
import { VALUE_FMT, DELTA_FMT } from './meaning';

export type SheetPeriod = '4w' | '3m' | '1y' | 'all';
export const SHEET_PERIODS: SheetPeriod[] = ['4w', '3m', '1y', 'all'];
export const SHEET_DAYS: Record<Exclude<SheetPeriod, 'all'>, number> = { '4w': 28, '3m': 91, '1y': 365 };
/** „Alles“: ab den ersten Daten, höchstens 3 Jahre (die Rechnungen je Tag bleiben schnell) */
export const ALL_MAX_DAYS = 1095;
const MON = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
const deN = (v: number, d: number) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d).replace('.', ',');
const num = (v: any): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function periodFrom(today: string, p: SheetPeriod, first?: string | null): string {
  if (p === 'all') { const lim = C.addDays(today, -ALL_MAX_DAYS + 1); return first && first > lim ? first : lim; }
  return C.addDays(today, -SHEET_DAYS[p] + 1);
}
/** Tage des Zeitraums (für „Alles“ ab den ersten Daten) */
export function periodDays(today: string, p: SheetPeriod, first?: string | null): number {
  const from = periodFrom(today, p, first);
  return Math.max(1, Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000) + 1);
}
export const inWindow = <T extends { date: string }>(pts: T[], from: string, to: string): T[] => (pts || []).filter(p => p && p.date >= from && p.date <= to);

/** Zahl im Format der Werte (Pace als mm:ss, Stunden mit „h“ …); sonst mit so vielen Stellen, wie die Werte brauchen */
export function fmtValue(v: number, fmt?: string, values: number[] = []): string {
  if (fmt && VALUE_FMT[fmt]) return VALUE_FMT[fmt](v);
  const dec = values.some(x => Math.abs(x - Math.round(x)) > 1e-6) && Math.max(...values.map(Math.abs)) < 100 ? 1 : 0;
  return deN(v, dec);
}
export function fmtDeltaV(v: number, fmt?: string, values: number[] = []): string {
  if (fmt && DELTA_FMT[fmt]) return DELTA_FMT[fmt](Math.abs(v));
  return fmtValue(Math.abs(v), fmt === 'pct' ? 'pct' : undefined, values);
}
/** Wort für den Zeitraum davor: 4 Wochen → Monat in der Mitte („gegenüber Nov.“), sonst beschrieben */
export function prevLabel(today: string, p: SheetPeriod): string | null {
  if (p === 'all') return null;
  if (p === '4w') { const mid = C.addDays(today, -42); return `gegenüber ${MON[+mid.slice(5, 7) - 1]}`; }
  return p === '3m' ? 'gegenüber den 3 Monaten davor' : 'gegenüber dem Jahr davor';
}
export interface SheetStats { n: number; cur: number | null; avg: number | null; min: number | null; max: number | null; change: number | null;
  /** fertig formatiert */ curT: string; avgT: string; minT: string; maxT: string; changeT: string | null }
/** Auftrag 57 (7): unter so vielen Werten im Zeitraum kein Diagramm und keine Kennzahlen außer „Aktuell“ (sonst Linie aus 2 Punkten, 4 gleiche Zahlen) */
export const FEW_VALUES = 3;
/** Kennzahlen, die angezeigt werden: „Aktuell“ immer, Ø/Min/Max nur ab FEW_VALUES Werten und nur, wenn sie sich von den schon gezeigten unterscheiden */
export function statCells(s: SheetStats): [string, string][] {
  if (!s.n) return [];
  const out: [string, string][] = [['Aktuell', s.curT]];
  if (s.n >= FEW_VALUES) for (const [k, v] of [['Ø', s.avgT], ['Min', s.minT], ['Max', s.maxT]] as [string, string][]) if (!out.some(x => x[1] === v)) out.push([k, v]);
  return out;
}
/** Auftrag 57 (7): „gleich wie davor“ widerspricht einem Satz, der eine Richtung nennt („um 1 min langsamer geworden“) – dann nur der Satz */
export function changeConflicts(changeT: string | null, text: string | null | undefined): boolean {
  return !!changeT && !!text && /^gleich wie davor/.test(changeT) && /(langsamer|schneller|gestiegen|gesunken|höher|niedriger|besser|schlechter|mehr|weniger)\b/.test(text);
}
/** Einheit, die nur zur großen Zahl gehört („von 100“): in Kennzahlen und Änderung nicht noch einmal */
export const headOnlyUnit = (unit?: string): boolean => !!unit && /^von /.test(unit);
/** Kennzahlen eines Verlaufs im Zeitraum; Änderung = Ø im Zeitraum minus Ø im gleich langen Zeitraum davor (mindestens 2 Werte je Seite) */
export function sheetStats(pts: any[], key: string, today: string, p: SheetPeriod, o: { fmt?: string; unit?: string; first?: string | null } = {}): SheetStats {
  const from = periodFrom(today, p, o.first);
  const vals = (l: any[]) => l.slice().sort((a, b) => a.date.localeCompare(b.date)).map(x => num(x[key])).filter((v): v is number => v != null);
  const cur = vals(inWindow(pts, from, today));
  const days = periodDays(today, p, o.first);
  const prev = p === 'all' ? [] : vals(inWindow(pts, C.addDays(from, -days), C.addDays(from, -1)));
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  const all = [...cur, ...prev];
  const unit = o.unit && !(o.fmt && ['pct', 'h'].includes(o.fmt)) ? ' ' + o.unit : '';
  const f = (v: number | null) => (v == null ? '–' : fmtValue(v, o.fmt, all) + unit);
  const s: SheetStats = { n: cur.length, cur: cur.length ? cur[cur.length - 1] : null, avg: cur.length ? mean(cur) : null, min: cur.length ? Math.min(...cur) : null, max: cur.length ? Math.max(...cur) : null, change: null, curT: '', avgT: '', minT: '', maxT: '', changeT: null };
  s.curT = f(s.cur); s.avgT = f(s.avg); s.minT = f(s.min); s.maxT = f(s.max);
  if (cur.length >= 2 && prev.length >= 2) {
    s.change = mean(cur) - mean(prev);
    const lbl = prevLabel(today, p);
    const tiny = Math.max(Math.abs(mean(prev)) * 0.005, 1e-9);
    const txt = fmtDeltaV(s.change, o.fmt, all);
    s.changeT = Math.abs(s.change) < tiny || /^0(,0)?( |$)/.test(txt) ? `gleich wie davor` : `${s.change < 0 ? '−' : '+'}${txt}${o.fmt && DELTA_FMT[o.fmt] ? '' : unit} ${lbl}`;
  }
  return s;
}
/** liegen die Werte (fast) täglich vor? Nur dann ist ein 7-Tage-Schnitt eine eigene Linie wert */
export function isDaily(pts: any[], key: string): boolean {
  const d = (pts || []).filter(p => num(p[key]) != null).map(p => Date.parse(p.date + 'T12:00:00Z') / 86400000).sort((a, b) => a - b);
  if (d.length < 10) return false;
  const gaps = d.slice(1).map((v, i) => v - d[i]).sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)] <= 1.5;
}
/** gleitender Schnitt der letzten 7 Tage (mindestens 3 Werte im Fenster) als zusätzlicher Schlüssel `${key}_avg7` */
export function withAvg7(pts: any[], key: string): any[] {
  const l = (pts || []).filter(p => p && p.date).slice().sort((a, b) => a.date.localeCompare(b.date));
  return l.map((p, i) => {
    const lo = C.addDays(p.date, -6); const w: number[] = [];
    for (let k = i; k >= 0 && l[k].date >= lo; k--) { const v = num(l[k][key]); if (v != null) w.push(v); }
    return { ...p, [key + '_avg7']: w.length >= 3 ? Math.round(w.reduce((a, b) => a + b, 0) / w.length * 100) / 100 : null };
  });
}

export interface Mark { date: string; kind: 'test' | 'race' | 'ill' | 'pause'; label: string }
/** Markierungen im Zeitraum: erledigte Tests und Wettkämpfe (Plan), Krankheit (Beginn) und Pausen ab 10 Tagen ohne Training */
export function chartMarks(I: { weeks?: any[]; state?: any; activities?: { date: string }[]; illness?: any[]; goals?: any[] }, from: string, to: string): Mark[] {
  const out: Mark[] = [];
  const done = (s: any) => !!(((I.state || {}).sessions || {})[s.id] || {}).completed;
  try {
    for (const d of C.planDays(I.weeks || [])) {
      if (d.date < from || d.date > to) continue;
      for (const s of d.sessions || []) if (s && !s.cancelled && (s.race || C.isTestOrRace(s)) && done(s)) out.push({ date: d.date, kind: s.race || /wettkampf|rennen|race|triathlon/i.test(s.title || '') ? 'race' : 'test', label: String(s.title || 'Test') });
    }
  } catch (e) { /* Plan ohne Tage */ }
  for (const g of I.goals || []) if (g && g.date && g.date >= from && g.date <= to && g.result && !out.some(m => m.date === g.date && m.kind === 'race')) out.push({ date: g.date, kind: 'race', label: String(g.name || 'Wettkampf') });
  for (const p of I.illness || []) if (p && p.start && p.start <= to && (p.end || to) >= from) out.push({ date: p.start < from ? from : p.start, kind: 'ill', label: `krank${p.end ? ` bis ${+p.end.slice(8, 10)}.${+p.end.slice(5, 7)}.` : ''}` });
  const days = [...new Set((I.activities || []).map(a => a && a.date).filter(Boolean) as string[])].sort();
  for (let i = 1; i < days.length; i++) {
    const gap = Math.round((Date.parse(days[i] + 'T12:00:00Z') - Date.parse(days[i - 1] + 'T12:00:00Z')) / 86400000) - 1;
    const start = C.addDays(days[i - 1], 1);
    if (gap >= 10 && start >= from && start <= to && !out.some(m => m.kind === 'ill' && m.date >= start && m.date <= days[i])) out.push({ date: start, kind: 'pause', label: `Pause ${gap} Tage` });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** „Was hilft“: 1–2 kurze Punkte je Verlauf (Schlüssel = Karten-Kennung bzw. ihr Anfang) */
export const HELPS: Record<string, string[]> = {
  hrv: ['Genug Schlaf (7–9 h) zu festen Zeiten.', 'Nach harten Tagen einen lockeren Tag.'],
  rhr: ['Mehrere Tage erhöht: locker trainieren oder Pause.', 'Genug trinken und schlafen, wenig Alkohol.'],
  sleep: ['Feste Schlafzeiten, auch am Wochenende.', 'Hartes Training nicht spät am Abend.'],
  sleepq: ['Kühles, dunkles Zimmer und feste Zeiten.', 'Spät abends wenig Bildschirm und kein Koffein.'],
  bodytemp: ['Erhöht: nur locker oder Pause, viel trinken.', 'Hält es an: auf Krankheit achten.'],
  breath: ['Erhöht: lieber locker trainieren.', 'Genug Schlaf hilft der Erholung.'],
  readiness: ['Gelb oder rot: locker oder Pause statt hart.', 'Schlaf und Ruhetage halten die Ampel grün.'],
  cardiorec: ['Viel locker im Grundlagenbereich trainieren.', 'Regelmäßig über Wochen – die Zahl ändert sich langsam.'],
  cardiofit: ['Viel locker (Zone 2) und einmal pro Woche zügig.', 'Regelmäßig über Monate – die Zahl ändert sich langsam.'],
  load: ['Belastung langsam steigern, etwa 10 % pro Woche.', 'Jede 3. oder 4. Woche leichter.'],
  loadratio: ['Über 1,3: ein paar Tage lockerer.', 'Lange unter 0,8: wieder mehr trainieren.'],
  volume: ['Lieber regelmäßig als viel auf einmal.', 'Ausfälle verschieben statt ersatzlos streichen.'],
  adherence: ['Einheiten verschieben statt ausfallen lassen.', 'Passt der Plan nicht, sag es dem Coach.'],
  tests: ['Alle 6–8 Wochen ein Test, dann stimmen die Zonen.'],
  runpace: ['Viel locker laufen, einmal pro Woche an der Schwelle.', 'Lange Läufe langsam verlängern.'],
  bikehr: ['Lange lockere Ausfahrten.', 'Einmal pro Woche Sweet Spot.'],
  decoupling: ['Lange lockere Einheiten Schritt für Schritt verlängern.', 'Unterwegs trinken und essen.'],
  ef: ['Viel locker trainieren.', 'Gleichmäßig fahren und laufen, ohne Spitzen.'],
  intensity: ['Etwa 80 % locker, der Rest zügig oder hart.'],
  bests: ['Tests und Wettkämpfe ausgeruht angehen.'],
  long: ['Lange Einheiten um 10–15 min pro Woche verlängern.', 'Danach einen lockeren Tag.'],
  weight: ['Genug essen, vor allem um harte Einheiten.'],
  swim: ['Ruhig ausatmen und lange Züge.', 'Zwei- bis dreimal pro Woche schwimmen.'],
  crawl: ['Ruhig ausatmen und lange Züge.', 'Strecke langsam verlängern.'],
  dps: ['Lange Züge mit gutem Abdruck bis zur Hüfte.', 'Technik-Übungen vor dem Hauptteil.'],
  spl: ['Weniger, dafür längere Züge pro Bahn.', 'Gleiten nach dem Abstoßen.'],
  pull: ['Ruhig ausatmen und lange Züge.', 'Strecke langsam verlängern.'],
  'prog-': ['Was am meisten bringt, steht in der Prognose.'],
  score: ['Regelmäßig nach Plan trainieren.', 'Alle 6–8 Wochen ein Test.']
};
export function helpsFor(id: string): string[] {
  if (HELPS[id]) return HELPS[id];
  const k = Object.keys(HELPS).filter(x => id.startsWith(x)).sort((a, b) => b.length - a.length)[0];
  return k ? HELPS[k] : [];
}
