import {effectiveCustomBuckets} from './custom-state26';
/* Auftrag 13, Punkt 3: Trends im Bereich „Fortschritt“. Jeder Trend: eine große Zahl, eine kurze Veränderung, ein Satz
   (was er bedeutet und ob es gut ist) und der Verlauf. Zeitraum 4 Wochen / 3 Monate / 1 Jahr. Trends ohne genug Daten
   zeigen „ab X … verfügbar“ statt einer wackligen Zahl. Extra-Einheiten zählen überall mit (sie stecken in activities). */
import * as C from './core';
import { intervalsOf } from './activity/structure';
import { zoneSeconds, type Activity } from './activity/analyze';
import { sleepNeed, type Profile } from './profile';
import { wattsTrusted, withMain } from './scores';
import { change, ratioWord } from './meaning';
import { cardioPoints, cardioOrigin, vo2Class, recoveryText, lastVo2 } from './cardio';
import { ageOf } from './profile';
import { thresholdHistory, LOWER_IS_BETTER_THR } from './fields';
import { STROKES, strokePaces, type StrokeKey } from './strokes';

export type Period = '4w' | '3m' | '1y';
export const PERIOD_DAYS: Record<Period, number> = { '4w': 28, '3m': 91, '1y': 365 };
export type TrendGroup = 'goal' | 'recovery' | 'fitness' | 'efficiency' | 'intensity' | 'swim' | 'bests' | 'long' | 'relations';
/** Auftrag 54 (4): Wichtigstes zuerst – Ziel und Plan, dann Erholung und Fitness */
export const GROUPS: TrendGroup[] = ['goal', 'recovery', 'fitness', 'efficiency', 'intensity', 'swim', 'bests', 'long', 'relations'];
export interface Pt { date: string; [k: string]: number | string | null }
export interface TrendSeries { key: string; name: string; color: string; dashed?: boolean }
export interface TrendCard {
  id: string; group: TrendGroup; title: string;
  /** große Zahl (fertig formatiert) und Einheit */
  value: string | null; unit?: string;
  /** Veränderung im Zeitraum, kurz („▲ 4 %“) */
  delta?: string;
  /** ein Satz: was es bedeutet und ob es gut ist */
  text: string;
  tone: 'good' | 'warn' | 'info';
  /** kleine Linie (Sparkline) */
  spark?: number[];
  /** Verlauf für die Detailansicht */
  chart?: { pts: Pt[]; series: TrendSeries[]; lines?: { v: number; label: string; color?: string }[]; invert?: boolean; fmt?: 'pace' | 'pace100' | 'num' | 'pct' | 'h' | 'time';
    /** Auftrag 54 (4): guter bzw. normaler Bereich als Fläche */ band?: { lo: number | null; hi: number | null; label: string }; min?: number; max?: number };
  /** Liste statt Zahl (Bestwerte, Intensität) */
  rows?: { label: string; value: string; date?: string; badge?: 'neu' | 'best' }[];
  /** zu wenig Daten: Hinweis statt Zahl */
  locked?: string;
  /** Auftrag 54 (2): Herkunft der Zahl (kurz, grau) und eine Erklärung in der Detailansicht */
  origin?: string; originMore?: string;
}
export interface TrendInput {
  today: string; period: Period;
  /** Auftrag 56 (2): Länge des Zeitraums in Tagen statt des festen Werts (Detail-Blatt „Alles“) */
  days?: number;
  activities: Activity[];
  trend: any[]; illness: any[];
  profile: Profile;
  /** App-Zustand (sessions, customWorkouts, nutrition …) und Plan-Wochen für die Belastung */
  state: any; weeks: any[];
  /** Auftrag 54 (4): Ziele und Prognose an einem früheren Tag (aus der App; ohne: keine Prognose-Karte) */
  goals?: any[]; progAt?: (goal: any, date: string) => { low: number; high: number; best: number } | null;
}

/* ---------- kleine Helfer ---------- */
const de = (v: number, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d).replace('.', ',');
const mmss = (s: number) => { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const avg = (a: number[]) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const median = (a: number[]) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const num = (v: any): number | null => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const pctTxt = (p: number) => `${p > 0 ? '▲ +' : p < 0 ? '▼ ' : '± '}${de(Math.abs(p), Math.abs(p) < 10 ? 1 : 0)} %`;
const monday = (d: string) => C.weekRange(d)[0];
/* Anfang gegen Ende des Zeitraums: Mittel des ersten und letzten Drittels (mindestens 2 Werte je Seite) */
function firstLast(vals: number[]): { first: number; last: number } | null {
  if (vals.length < 4) return null;
  const k = Math.max(2, Math.floor(vals.length / 3));
  return { first: avg(vals.slice(0, k))!, last: avg(vals.slice(-k))! };
}
const isHardAct = (a: Activity) => !!((intervalsOf(a) || { count: 0 }).count >= 2) || /intervall|schwelle|tempo|test|vo2|sweet|rennen|wettkampf/i.test(a.name || '');
const runs = (I: TrendInput, from: string) => I.activities.filter(a => a.sport === 'run' && a.date >= from && a.date <= I.today);
const rides = (I: TrendInput, from: string) => I.activities.filter(a => a.sport === 'bike' && a.date >= from && a.date <= I.today);
const swims = (I: TrendInput, from: string) => I.activities.filter(a => a.sport === 'swim' && a.date >= from && a.date <= I.today);
const sorted = <T extends { date: string }>(a: T[]) => [...a].sort((x, y) => x.date.localeCompare(y.date));
const lock = (id: string, group: TrendGroup, title: string, need: number, have: number, what: string): TrendCard =>
  ({ id, group, title, value: null, text: '', tone: 'info', locked: `ab ${need} ${what} verfügbar (bisher ${have})` });

/* ---------- Erholung ---------- */
function rollingVsBase(I: TrendInput, key: string, id: string, title: string, unit: string, betterUp: boolean, dec: number, from: string): TrendCard {
  const pts = sorted((I.trend || []).filter(p => p && num(p[key]) != null && p.date <= I.today && !C.illnessAt(I.illness, p.date)));
  const last7 = pts.filter(p => p.date > C.addDays(I.today, -7)).map(p => num(p[key])!);
  const base = pts.filter(p => p.date <= C.addDays(I.today, -7) && p.date > C.addDays(I.today, -67)).map(p => num(p[key])!);
  if (last7.length < 3 || base.length < 14) return lock(id, 'recovery', title, 14, base.length, 'Tagen mit Messwerten');
  const a7 = avg(last7)!, b60 = avg(base)!;
  const diff = a7 - b60, rel = diff / b60 * 100;
  // Verlauf: 7-Tage-Schnitt im Zeitraum, dazu die Basis als Linie
  const chartPts: Pt[] = pts.filter(p => p.date >= from).map(p => { const w = pts.filter(q => q.date <= p.date && q.date > C.addDays(p.date, -7)).map(q => num(q[key])!); return { date: p.date, v: num(p[key]), avg7: avg(w) }; });
  const good = betterUp ? rel >= -5 : diff <= 2;
  const bad = betterUp ? rel <= -10 : diff >= 5;
  const text = key === 'hrv'
    ? (rel >= 3 ? `HFV liegt über deiner Basis: dein Körper ist gut erholt.` : rel > -5 ? `HFV im normalen Bereich: Erholung passt.` : rel > -10 ? `HFV etwas unter deiner Basis: achte auf Schlaf und lockere Tage.` : `HFV deutlich unter deiner Basis: Zeichen von Müdigkeit oder Stress, lieber locker trainieren.`)
    : (diff <= -1 ? `Ruhepuls unter deiner Basis: gutes Zeichen für Fitness und Erholung.` : diff < 3 ? `Ruhepuls normal: Erholung passt.` : diff < 5 ? `Ruhepuls leicht erhöht: etwas mehr Erholung tut gut.` : `Ruhepuls deutlich erhöht: Müdigkeit oder ein Infekt im Anmarsch? Lieber locker.`);
  return { id, group: 'recovery', title, value: de(a7, dec), unit, delta: key === 'hrv' ? pctTxt(Math.round(rel * 10) / 10) + ' zur Basis' : (Math.round(diff) === 0 ? '± 0' : `${diff > 0 ? '▲ +' : '▼ '}${de(Math.abs(diff), 0)}`) + ' zur Basis', text, tone: good ? 'good' : bad ? 'warn' : 'info',
    spark: chartPts.map(p => p.avg7 as number).filter(v => v != null), chart: { pts: chartPts, series: [{ key: 'v', name: 'Tageswert', color: 'var(--info)' }, { key: 'avg7', name: '7-Tage-Schnitt', color: 'var(--accent)' }], lines: [{ v: Math.round(b60 * 10) / 10, label: '60-Tage-Basis' }] } };
}
function sleepCard(I: TrendInput, from: string): TrendCard {
  const pts = sorted((I.trend || []).filter(p => p && num(p.sleepHours) != null && p.date >= from && p.date <= I.today));
  if (pts.length < 5) return lock('sleep', 'recovery', 'Schlaf', 5, pts.length, 'Nächten mit Schlafwerten');
  const need = sleepNeed(I.profile, I.today);
  const last7 = pts.filter(p => p.date > C.addDays(I.today, -7)).map(p => num(p.sleepHours)!);
  const a7 = avg(last7.length ? last7 : pts.slice(-7).map(p => num(p.sleepHours)!))!;
  const short = pts.filter(p => num(p.sleepHours)! < need[0]).length;
  const fl = firstLast(pts.map(p => num(p.sleepHours)!));
  return { id: 'sleep', group: 'recovery', title: 'Schlaf', value: de(a7, 1), unit: 'h', delta: fl ? `${fl.last - fl.first >= 0 ? '▲ +' : '▼ '}${de(Math.abs(fl.last - fl.first), 1)} h` : undefined,
    text: a7 >= need[0] ? `Im Schnitt ${de(a7, 1)} h, dein Bedarf ist ${de(need[0], 1)}-${de(need[1], 1)} h: genug für gute Erholung.` : `Im Schnitt ${de(a7, 1)} h, dein Bedarf ist ${de(need[0], 1)}-${de(need[1], 1)} h. ${short} von ${pts.length} Nächten waren zu kurz – mehr Schlaf ist die einfachste Leistungsreserve.`,
    tone: a7 >= need[0] ? 'good' : a7 >= need[0] - 0.5 ? 'info' : 'warn', spark: pts.map(p => num(p.sleepHours)!),
    chart: { pts: pts.map(p => ({ date: p.date, v: num(p.sleepHours) })), series: [{ key: 'v', name: 'Schlaf (h)', color: 'var(--info)' }], lines: [{ v: need[0], label: 'Bedarf' }], fmt: 'h' } };
}
function readinessCard(I: TrendInput, from: string, n: number): TrendCard {
  const hist = C.readinessHistory(I.trend, I.illness, I.today, n, (I.state.settings || {}).readiness).filter((h: any) => h.score != null && h.level !== 3 && !h.ill && h.date >= from); // Krankheitstage zählen nicht
  if (hist.length < 7) return lock('readiness', 'recovery', 'Bereitschaft', 7, hist.length, 'Tagen mit Morgenwerten');
  const g = hist.filter((h: any) => h.level === 0).length, y = hist.filter((h: any) => h.level === 1).length, r = hist.filter((h: any) => h.level === 2).length;
  const last7 = avg(hist.slice(-7).map((h: any) => h.score))!;
  const share = g / hist.length;
  return { id: 'readiness', group: 'recovery', title: 'Bereitschaft', value: String(Math.round(last7)), unit: '/100', delta: `🟢 ${g} · 🟡 ${y} · 🔴 ${r}`,
    text: share >= 0.7 ? `Meist grün: Training und Erholung sind im Gleichgewicht.` : share >= 0.5 ? `Viele gelbe Tage: die Erholung kommt gerade knapp.` : `Oft gelb oder rot: dein Körper braucht mehr Erholung, als er bekommt.`,
    tone: share >= 0.7 ? 'good' : share >= 0.5 ? 'info' : 'warn', spark: hist.map((h: any) => h.score),
    chart: { pts: hist.map((h: any) => ({ date: h.date, v: h.score })), series: [{ key: 'v', name: 'Bereitschaft', color: 'var(--good)' }] } };
}

/* ---------- Fitness ---------- */
/* Tagesbelastung aus allen erledigten Einheiten (Plan, Extra, Uhr) – gleiche Formel wie im Coach (sessionLoad) */
function loadState(I: TrendInput): any {
  const activities = { ...(I.state.activities || {}) };
  I.activities.filter(a => a && !a.id.startsWith("sess-")).forEach(a => { activities[a.id] = a; });
  return { ...I.state, trend: I.trend, profile: I.profile, activities };
}
export function loadsFromActivities(I: TrendInput): Record<string, number> { return C.dailyLoads(loadState(I), I.weeks); }
function loadSeries(I: TrendInput) { return C.ownLoadSeries(loadState(I), I.weeks, I.today); }
/* ---------- Auftrag 54 (4): Ziel und Plan ---------- */
const hm = (sec: number) => { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), x = sec % 60; return h ? `${h}:${String(m).padStart(2, '0')} h` : `${m}:${String(x).padStart(2, '0')} min`; };
const minDiff = (sec: number) => { const m = Math.round(Math.abs(sec) / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m >= 1 ? `${m} min` : `${Math.round(Math.abs(sec))} s`; };
/** Prognose-Verlauf je Ziel (höchstens 3 Ziele mit Datum in der Zukunft): erwartete Zeit an mehreren Tagen im Zeitraum */
function progCards(I: TrendInput, from: string): TrendCard[] {
  if (!I.progAt || !I.goals) return [];
  const goals = I.goals.filter(g => g && g.date && g.date >= I.today && g.type !== 'fitness').sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
  const span = daysApart(from, I.today), step = Math.max(7, Math.ceil(span / 10 / 7) * 7);
  const dates: string[] = []; for (let d = I.today; d >= from; d = C.addDays(d, -step)) dates.unshift(d);
  const out: TrendCard[] = [];
  for (const g of goals) {
    const pts = dates.map(d => { try { const p = I.progAt!(g, d); return p ? { date: d, v: Math.round(p.best), lo: Math.round(p.low), hi: Math.round(p.high) } : null; } catch (e) { return null; } }).filter(Boolean) as { date: string; v: number; lo: number; hi: number }[];
    if (pts.length < 2) continue;
    const first = pts[0], last = pts.at(-1)!, diff = last.v - first.v;
    const text = Math.abs(diff) < 30 ? 'Die erwartete Zeit ist im Zeitraum gleich geblieben.' : diff < 0 ? `Seit ${dShort(first.date)} um ${minDiff(diff)} schneller geworden.` : `Seit ${dShort(first.date)} um ${minDiff(diff)} langsamer geworden.`;
    out.push({ id: 'prog-' + g.id, group: 'goal', title: `Prognose ${g.name}`.slice(0, 40), value: hm(last.v).replace(/ (h|min)$/, ''), unit: / h$/.test(hm(last.v)) ? 'h' : 'min', delta: Math.abs(diff) < 30 ? 'gleich' : `${diff < 0 ? '▼' : '▲'} ${minDiff(diff)}`,
      text, tone: diff <= 0 ? 'good' : diff > 60 ? 'warn' : 'info', spark: pts.map(p => p.v),
      origin: 'Aus deinen Einheiten und Tests berechnet', originMore: 'So hätte die App an diesen Tagen deine Zeit am Wettkampftag geschätzt. Neue Tests und Einheiten verschieben sie.',
      chart: { pts: pts.map(p => ({ date: p.date, v: p.v })), series: [{ key: 'v', name: 'erwartete Zeit', color: 'var(--accent)' }], invert: true, fmt: 'time', ...(g.targetTimeSec ? { lines: [{ v: g.targetTimeSec, label: 'Wunschzeit' }] } : {}) } });
  }
  return out;
}
const SPORT_NAME: Record<string, string> = { run: 'Laufen', bike: 'Rad', swim: 'Schwimmen', strength: 'Kraft', football: 'Teamsport', walk: 'Gehen' };
/** Plan-Treue: Anteil der erledigten geplanten Einheiten je Woche und Sportart (ausgefallene zählen nicht als geplant) */
function adherenceCard(I: TrendInput, from: string): TrendCard {
  const sess = (I.state && I.state.sessions) || {};
  const rows: { date: string; sport: string; done: boolean }[] = [];
  for (const d of C.planDays(I.weeks || [])) {
    if (d.date < from || d.date > I.today) continue;
    for (const s of d.sessions || []) {
      if (!s || s.sport === 'rest' || s.cancelled) continue;
      const st = sess[s.id] || {}; const done = !!st.completed;
      if (d.date === I.today && !done) continue; // heute noch offen zählt noch nicht
      rows.push({ date: d.date, sport: s.sport === 'walk' ? 'run' : s.sport, done });
    }
  }
  const weeks: Record<string, { n: number; d: number }> = {};
  for (const r of rows) { const w = monday(r.date); const x = weeks[w] = weeks[w] || { n: 0, d: 0 }; x.n++; if (r.done) x.d++; }
  const keys = Object.keys(weeks).sort();
  if (keys.length < 2) return lock('adherence', 'goal', 'Plan geschafft', 2, keys.length, 'Wochen mit Plan');
  const recent = rows.filter(r => r.date >= C.addDays(monday(I.today), -21)); // diese und die 3 Wochen davor
  const pct = (a: { done: boolean }[]) => a.length ? Math.round(a.filter(x => x.done).length / a.length * 100) : 0;
  const p = pct(recent);
  const sports = [...new Set(rows.map(r => r.sport))];
  return { id: 'adherence', group: 'goal', title: 'Plan geschafft', value: String(p), unit: '%', delta: 'letzte 4 Wochen',
    text: p === 0 ? 'In den letzten 4 Wochen keine geplante Einheit abgehakt. Wenn du anders trainierst, kannst du den Plan unter Plan anpassen.' : p >= 85 ? 'Du machst fast alles, was geplant ist.' : p >= 65 ? 'Das meiste klappt. Einzelne Einheiten fallen aus – das ist normal.' : 'Viele Einheiten fallen aus. Passt der Plan zu deiner Woche? Tage und Zeiten kannst du unter Plan ändern.',
    tone: p >= 85 ? 'good' : p >= 65 || p === 0 ? 'info' : 'warn', spark: keys.map(k => Math.round(weeks[k].d / weeks[k].n * 100)),
    rows: sports.map(sp => { const a = recent.filter(r => r.sport === sp); return { label: SPORT_NAME[sp] || sp, value: a.length ? `${a.filter(x => x.done).length} von ${a.length} (${pct(a)} %)` : '–' }; }),
    chart: { pts: keys.map(k => ({ date: k, v: Math.round(weeks[k].d / weeks[k].n * 100) })), series: [{ key: 'v', name: 'geschafft je Woche', color: 'var(--good)' }], fmt: 'pct', min: 0, max: 100, band: { lo: 80, hi: 100, label: 'gut' } } };
}
/** Schwellen und Testwerte im Verlauf (nur wer Tests gemacht hat) */
function testValuesCard(I: TrendInput, from: string): TrendCard[] {
  const hist = thresholdHistory(I.profile);
  if (!hist.length) return [];
  const inP = hist.flatMap(h => h.pts.filter(p => p.date >= from).map(p => p.date));
  const main = [...hist].sort((a, b) => b.pts.length - a.pts.length)[0];
  const better = (h: typeof main, a: number, b: number) => LOWER_IS_BETTER_THR.has(h.key) ? b < a : b > a;
  const rows = hist.map(h => { const last = h.pts.at(-1)!; const prev = h.pts.length > 1 ? h.pts.at(-2)!.v : h.prev; return { label: h.label, value: h.fmt(last.v) + (prev != null && prev !== last.v ? ` (vorher ${h.fmt(prev)})` : ''), date: last.date, badge: prev != null && better(h, prev, last.v) ? 'neu' as const : undefined }; });
  const n = new Set(inP).size;
  return [{ id: 'tests', group: 'goal', title: 'Schwellen und Testwerte', value: String(n), unit: n === 1 ? 'Test im Zeitraum' : 'Tests im Zeitraum',
    text: n ? 'Nach jedem Test rechnet die App Zonen und Prognose neu.' : 'Im Zeitraum kein neuer Test. Ein Test alle 6 bis 8 Wochen hält Zonen und Prognose genau.',
    tone: n ? 'good' : 'info', rows,
    ...(main.pts.length >= 2 ? { chart: { pts: main.pts.map(p => ({ date: p.date, v: p.v })), series: [{ key: 'v', name: main.label, color: 'var(--accent)' }], invert: LOWER_IS_BETTER_THR.has(main.key), fmt: (/Pace|Schwelle \(CSS\)|Kraul|Brust/.test(main.label) ? 'pace' : 'num') as any } } : {}) }];
}
/** Atemfrequenz in der Nacht (nur mit Messwerten): 7-Tage-Schnitt gegen die 60-Tage-Basis */
function breathCard(I: TrendInput, from: string): TrendCard[] {
  const pts = sorted((I.trend || []).filter(p => p && num(p.breathingRate) != null && p.date <= I.today));
  if (!pts.length) return [];
  const last7 = pts.filter(p => p.date > C.addDays(I.today, -7)).map(p => num(p.breathingRate)!);
  const base = pts.filter(p => p.date <= C.addDays(I.today, -7) && p.date > C.addDays(I.today, -67) && !C.illnessAt(I.illness, p.date)).map(p => num(p.breathingRate)!);
  if (last7.length < 3 || base.length < 14) return [lock('breath', 'recovery', 'Atemfrequenz nachts', 14, base.length, 'Nächten mit Messwerten')];
  const a7 = avg(last7)!, b = avg(base)!, diff = a7 - b;
  return [{ id: 'breath', group: 'recovery', title: 'Atemfrequenz nachts', value: de(a7, 1), unit: 'Atemzüge/min', delta: `${diff >= 0 ? '▲ +' : '▼ '}${de(Math.abs(diff), 1)} zur Basis`,
    text: diff >= 1 ? 'Höher als sonst. Das kann ein Infekt im Anmarsch sein – lieber locker trainieren.' : diff >= 0.5 ? 'Etwas höher als sonst. Achte auf Schlaf und Erholung.' : 'Wie sonst – ein ruhiges Zeichen.',
    tone: diff >= 1 ? 'warn' : diff >= 0.5 ? 'info' : 'good', spark: pts.filter(p => p.date >= from).map(p => num(p.breathingRate)!),
    chart: { pts: pts.filter(p => p.date >= from).map(p => ({ date: p.date, v: num(p.breathingRate) })), series: [{ key: 'v', name: 'Atemfrequenz', color: 'var(--info)' }], fmt: 'num', band: { lo: Math.round((b - 0.5) * 10) / 10, hi: Math.round((b + 0.5) * 10) / 10, label: 'deine Basis' } } }];
}

/* ---------- Auftrag 54 (3): Cardiofitness und Cardio-Erholung – nur, wer solche Werte hat ---------- */
const daysApart = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
const dShort = (d: string) => `${+d.slice(8, 10)}.${+d.slice(5, 7)}.`;
function cardioFitCard(I: TrendInput, from: string): TrendCard[] {
  const all = cardioPoints(I.state, I.weeks, I.today).filter(p => p.vo2max != null);
  if (!all.length) return [];
  const last = all.at(-1)!, inP = all.filter(p => p.date >= from);
  const stale = !lastVo2(I.state, I.weeks, I.today)!.fresh;
  const cls = vo2Class(last.vo2max, ageOf(I.profile, I.today), (I.profile as any).sex);
  const fl = inP.length >= 2 && inP[0].vo2max !== last.vo2max ? { first: inP[0].vo2max!, last: last.vo2max! } : null;
  const text = [cls ? cls.text : 'Wie gut Herz und Kreislauf Sauerstoff zu den Muskeln bringen. Höher ist besser.', stale ? `Letzter Wert vom ${dShort(last.date)}, älter als 4 Wochen.` : ''].filter(Boolean).join(' ');
  const b = cls && !cls.hint ? cls.bounds : null;
  return [{ id: 'cardiofit', group: 'fitness', title: 'Cardiofitness', value: de(last.vo2max!, 1), unit: 'VO2max', delta: fl ? `${fl.last >= fl.first ? '▲' : '▼'} ${change(fl.first, fl.last, '', 1)}` : stale ? `vom ${dShort(last.date)}` : undefined,
    text, tone: stale ? 'info' : cls ? (cls.level === 'low' ? 'warn' : cls.level === 'below' ? 'info' : 'good') : 'info',
    origin: cardioOrigin(last), originMore: 'Cardiofitness (VO2max): wie viel Sauerstoff dein Körper bei voller Anstrengung aufnehmen kann, in ml je kg und Minute. Die Uhr schätzt den Wert aus Puls und Tempo; Einstufung nach Alter und Geschlecht (FRIEND-Studie, wie Apple Health). Über dein Lauftempo sagt er nur wenig – dafür zählen Tests und harte Läufe.', spark: inP.map(p => p.vo2max!),
    chart: { pts: inP.map(p => ({ date: p.date, v: p.vo2max })), series: [{ key: 'v', name: 'Cardiofitness (VO2max)', color: 'var(--accent)' }], fmt: 'num', ...(b ? { band: { lo: b.p50, hi: null, label: 'über dem Durchschnitt' } } : {}) } }];
}
function cardioRecCard(I: TrendInput, from: string): TrendCard[] {
  const all = cardioPoints(I.state, I.weeks, I.today).filter(p => p.cardioRecovery != null);
  if (!all.length) return [];
  const last = all.at(-1)!, inP = all.filter(p => p.date >= from);
  const r = recoveryText(last.cardioRecovery!);
  const age = daysApart(last.date, I.today);
  const fl = inP.length >= 2 && inP[0].cardioRecovery !== last.cardioRecovery ? { first: inP[0].cardioRecovery!, last: last.cardioRecovery! } : null;
  return [{ id: 'cardiorec', group: 'recovery', title: 'Cardio-Erholung', value: String(last.cardioRecovery), unit: 'Schläge/min', delta: fl ? `${fl.last >= fl.first ? '▲' : '▼'} ${change(fl.first, fl.last, '', 0)}` : age > 14 ? `vom ${dShort(last.date)}` : undefined,
    text: r.text, tone: r.tone,
    origin: cardioOrigin(last), originMore: 'Cardio-Erholung: um wie viele Schläge dein Puls in der ersten Minute nach dem Training fällt. Höher ist besser; unter 13 gilt als niedrig.', spark: inP.map(p => p.cardioRecovery!),
    chart: { pts: inP.map(p => ({ date: p.date, v: p.cardioRecovery })), series: [{ key: 'v', name: 'Cardio-Erholung (Schläge/min)', color: 'var(--good)' }], fmt: 'num', band: { lo: 13, hi: null, label: 'normal' } } }];
}
function temperatureCard(I: TrendInput, from: string): TrendCard {
  const pts = sorted((I.trend || []).filter(p => p && p.date >= from && p.date <= I.today && num(p.bodyTemp) != null)).map(p => ({ date: p.date, v: num(p.bodyTemp) }));
  if (pts.length < 2) return lock('bodytemp', 'recovery', 'Temperaturabweichung', 2, pts.length, 'Tagen mit Messwerten');
  return { id: 'bodytemp', group: 'recovery', title: 'Temperaturabweichung', value: de(pts.at(-1)!.v!, 1), unit: '°C', tone: 'info',
    text: 'Abweichung von deiner persönlichen Basis laut Messquelle. Einzelne Messungen erlauben keine Diagnose.',
    chart: { pts, series: [{ key: 'v', name: 'Temperaturabweichung (°C)', color: 'var(--warn)' }], lines: [{ v: 0, label: 'Basis' }] } };
}
/** Auftrag 54 (2): Herkunft der Belastungszahlen – eigene Rechnung, intervals.icu oder von Hand */
const LOAD_ORIGIN: Record<string, string> = { 'eigene Einheiten': 'Aus deinen Einheiten berechnet', 'intervals.icu': 'Von intervals.icu übernommen', 'von Hand': 'Von dir eingetragen' };
const LOAD_MORE = 'Andere Apps rechnen die Belastung anders (z. B. HealthFit mit TRIMP aus dem Puls) und kommen deshalb auf andere Zahlen. Vergleiche nur Zahlen aus derselben Quelle – wichtig ist der Verlauf.';
/** Auftrag 54 (2): eine Karte, eine Rechnung – Müdigkeit (7 Tage) geteilt durch Fitness (6 Wochen), wie im Coach und in der Planung.
 *  Ersetzt die getrennte Karte „Belastungssteigerung (ACWR)“ (7 gegen 28 Tage), die dasselbe mit anderer Rechnung zeigte. */
function loadRatioCard(I: TrendInput, from: string): TrendCard {
  const all = loadSeries(I);
  const pts = all.filter(p => p.date >= from);
  const last = pts.at(-1);
  if (!last || last.loadRatio == null) return lock('loadratio', 'fitness', 'Belastung gegen gewohnt', 1, 0, 'Tag mit Training');
  const r = last.loadRatio;
  const text = last.inconsistent ? 'Separater Handwert widerspricht Fitness und Müdigkeit. Korrektur unter Mehr → Werte prüfen.'
    : r > 1.5 ? 'Diese Woche deutlich mehr als gewohnt. Die nächsten Tage lieber locker.'
    : r > 1.3 ? 'Etwas mehr als gewohnt: noch in Ordnung, aber nicht weiter steigern.'
    : r >= 0.8 ? 'Passt zu dem, was du gewohnt bist (gut ist 0,8 bis 1,3).'
    : 'Weniger als gewohnt: gut in Erholungswochen, sonst geht die Fitness langsam zurück.';
  const step = pts.length > 120 ? Math.ceil(pts.length / 120) : 1;
  return { id: 'loadratio', group: 'fitness', title: 'Belastung gegen gewohnt', value: de(r, 2), delta: 'letzte 7 Tage gegen 6 Wochen',
    tone: last.inconsistent || r > 1.5 ? 'warn' : r >= 0.8 && r <= 1.3 ? 'good' : 'info', text,
    origin: LOAD_ORIGIN[last.source] || LOAD_ORIGIN['eigene Einheiten'], originMore: LOAD_MORE + ' Der Wert sagt keine Verletzung voraus, er zeigt nur, ob es gerade schnell mehr wird.',
    spark: pts.map(p => p.loadRatio as number).filter(v => v != null),
    chart: { pts: pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map(p => ({ date: p.date, v: p.loadRatio })), series: [{ key: 'v', name: 'Belastung gegen gewohnt', color: 'var(--info)' }], lines: [{ v: 1.3, label: '1,3', color: 'var(--warn)' }, { v: 0.8, label: '0,8', color: 'var(--ink-3)' }], fmt: 'num' } };
}
function loadCard(I: TrendInput, from: string): TrendCard {
  const s = loadSeries(I);
  const inP = s.filter(p => p.date >= from);
  if (inP.length < 14 || !s.length || s[s.length - 1].ctl < 1) return lock('load', 'fitness', 'Fitness, Müdigkeit, Form', 14, inP.length, 'Tagen mit Training');
  const last = s[s.length - 1], first = inP[0];
  const tsb = last.tsb;
  const text = tsb > 10 ? `Form +${de(tsb, 0)}: du bist frisch, gut vor einem Wettkampf – auf Dauer geht so Fitness verloren.` : tsb >= -10 ? `Form ${de(tsb, 0)}: ausgeglichen, die Fitness wächst, ohne dich zu überlasten.` : tsb >= -25 ? `Form ${de(tsb, 0)}: du trainierst gerade hart, plane bald lockere Tage ein.` : `Form ${de(tsb, 0)}: sehr müde. Jetzt Erholung einplanen.`;
  const pts = inP.filter((_, i) => inP.length <= 120 || i % Math.ceil(inP.length / 120) === 0 || i === inP.length - 1);
  return { id: 'load', group: 'fitness', title: 'Fitness, Müdigkeit, Form', value: de(last.ctl, 0), unit: 'Fitness', origin: LOAD_ORIGIN[last.source] || LOAD_ORIGIN['eigene Einheiten'], originMore: LOAD_MORE, delta: `${last.ctl >= first.ctl ? '▲' : '▼'} ${change(first.ctl, last.ctl, '', 0)}`,
    text, tone: tsb < -25 ? 'warn' : tsb > 25 ? 'info' : 'good', spark: inP.map(p => p.ctl),
    chart: { pts: pts.map(p => ({ date: p.date, ctl: p.ctl, atl: p.atl, tsb: p.tsb })), series: [{ key: 'ctl', name: 'Fitness', color: 'var(--accent)' }, { key: 'atl', name: 'Müdigkeit', color: 'var(--warn)' }, { key: 'tsb', name: 'Form', color: 'var(--good)', dashed: true }] } };
}
const SPORT_DE: Record<string, string> = { run: 'Laufen', bike: 'Rad', swim: 'Schwimmen', strength: 'Kraft', football: 'Teamsport', walk: 'Gehen', multi: 'Multisport', other: 'Sonstiges' };
const SPORT_COL: Record<string, string> = { swim: 'var(--swim)', bike: 'var(--bike)', run: 'var(--run)', strength: 'var(--strength)', football: 'var(--football)' };
function volumeCard(I: TrendInput, from: string): TrendCard {
  const acts = I.activities.filter(a => a.date >= from && a.date <= I.today && a.min);
  const weeks: Record<string, Record<string, number>> = {};
  for (const a of acts) { const w = monday(a.date); const sp = a.sport === 'walk' ? 'run' : a.sport; (weeks[w] = weeks[w] || {})[sp] = ((weeks[w] || {})[sp] || 0) + (a.min || 0) / 60; }
  const keys = Object.keys(weeks).sort();
  if (keys.length < 3) return lock('volume', 'fitness', 'Wochenumfang je Sportart', 3, keys.length, 'Wochen mit Training');
  const sports = [...new Set(acts.map(a => a.sport === 'walk' ? 'run' : a.sport))].filter(s => SPORT_COL[s]);
  const tot = (w: string) => Object.values(weeks[w]).reduce((x, y) => x + y, 0);
  const done = keys.filter(k => k < monday(I.today));
  const lastFull = done.length ? done.slice(-4) : keys.slice(-1);
  const a4 = avg(lastFull.map(tot))!;
  const fl = firstLast(done.map(tot));
  const rows = sports.map(s => ({ label: SPORT_DE[s], value: `${de(avg(lastFull.map(w => weeks[w][s] || 0))!, 1)} h/Woche` }));
  const grow = fl ? (fl.last - fl.first) / Math.max(0.5, fl.first) * 100 : 0;
  return { id: 'volume', group: 'fitness', title: 'Wochenumfang je Sportart', value: de(a4, 1), unit: 'h/Woche', delta: fl ? pctTxt(grow) : undefined, rows,
    text: grow > 25 ? `Der Umfang steigt schnell. Mehr als etwa 10 % pro Woche ist viel auf einmal.` : grow >= -10 ? `Umfang ${grow >= 3 ? 'steigt gleichmäßig' : 'ist stabil'}: gute Grundlage für Fortschritt.` : `Weniger Umfang als zu Beginn des Zeitraums${I.illness.some((p: any) => p.start >= from) ? ' (Krankheit eingerechnet)' : ''}.`,
    tone: grow > 25 ? 'warn' : grow >= -10 ? 'good' : 'info', spark: keys.map(tot),
    chart: { pts: keys.map(k => ({ date: k, ...Object.fromEntries(sports.map(s => [s, Math.round((weeks[k][s] || 0) * 10) / 10])), total: Math.round(tot(k) * 10) / 10 })), series: [{ key: 'total', name: 'Gesamt', color: 'var(--ink-2)', dashed: true }, ...sports.map(s => ({ key: s, name: SPORT_DE[s], color: SPORT_COL[s] }))], fmt: 'h' } };
}
/* ---------- Effizienz ---------- */
/* Tempo bzw. Leistung auf einen Bezugspuls umrechnen (über die Herzfrequenz-Reserve, nur nahe am Bezugspuls) */
function atRef(val: number, hr: number, ref: number, rest: number): number | null {
  if (!(hr > rest + 10) || Math.abs(hr - ref) / ref > 0.12) return null;
  return val * (ref - rest) / (hr - rest);
}
function refHr(I: TrendInput, sport: 'run' | 'bike') { const t: any = I.profile.thresholds || {}; const l = sport === 'bike' ? t.lthrBike : t.lthrRun; return Math.round((l || (sport === 'bike' ? 160 : 168)) * 0.82); }
function restHr(I: TrendInput) { const v = (I.trend || []).filter(p => p && num(p.restingHR) != null).slice(-14).map(p => num(p.restingHR)!); return v.length ? median(v)! : 55; }
function runPaceCard(I: TrendInput, from: string): TrendCard {
  const ref = refHr(I, 'run'), rest = restHr(I);
  // Auftrag 35: Effizienz aus dem Hauptteil (ohne Aufwärmen/Ausklang), wenn erkannt
  const pts = sorted(runs(I, from).map(withMain).filter(a => a.avgHr && a.speedKmh && (a.min || 0) >= 15 && !isHardAct(a)).map(a => ({ date: a.date, sp: atRef(a.speedKmh!, a.avgHr!, ref, rest) })).filter(p => p.sp != null && p.sp > 4 && p.sp < 25)) as { date: string; sp: number }[];
  if (pts.length < 4) return lock('runpace', 'efficiency', `Laufen: Pace bei Puls ${ref}`, 4, pts.length, 'lockeren Läufen mit Puls');
  const fl = firstLast(pts.map(p => p.sp))!;
  const pace = (sp: number) => 3600 / sp;
  const rel = (fl.last - fl.first) / fl.first * 100;
  return { id: 'runpace', group: 'efficiency', title: `Laufen: Pace bei Puls ${ref}`, value: mmss(pace(fl.last)), unit: '/km', delta: `${rel >= 0 ? '▲' : '▼'} ${mmss(Math.abs(pace(fl.first) - pace(fl.last)))} ${rel >= 0 ? 'schneller' : 'langsamer'}`,
    text: rel >= 2 ? `Bei gleichem Puls läufst du schneller: deine Grundlagenausdauer wird besser.` : rel > -2 ? `Bei gleichem Puls etwa gleich schnell: stabil. Fortschritt zeigt sich hier über Wochen.` : `Bei gleichem Puls etwas langsamer. Mögliche Gründe prüfen: Schlaf, Hitze, beginnender Infekt.`,
    tone: rel >= 2 ? 'good' : rel > -2 ? 'info' : 'warn', spark: pts.map(p => -pace(p.sp)),
    chart: { pts: pts.map(p => ({ date: p.date, v: Math.round(pace(p.sp)) })), series: [{ key: 'v', name: `Pace bei Puls ${ref}`, color: 'var(--run)' }], invert: true, fmt: 'pace' } };
}
function bikeCard(I: TrendInput, from: string): TrendCard {
  const ref = refHr(I, 'bike'), rest = restHr(I);
  const all = rides(I, from).map(withMain).filter(a => a.avgHr && (a.min || 0) >= 20 && !isHardAct(a));
  const withW = all.filter(a => a.avgPower);
  const usePower = withW.length >= 4;
  const pts = sorted((usePower ? withW : all.filter(a => a.speedKmh && !a.indoor)).map(a => ({ date: a.date, v: atRef(usePower ? a.avgPower! : a.speedKmh!, a.avgHr!, ref, rest) })).filter(p => p.v != null && p.v > 0)) as { date: string; v: number }[];
  const title = usePower ? `Rad: Watt bei Puls ${ref}` : `Rad: km/h bei Puls ${ref}`;
  if (pts.length < 4) return lock('bikehr', 'efficiency', title, 4, pts.length, 'lockeren Fahrten mit Puls');
  const fl = firstLast(pts.map(p => p.v))!;
  const rel = (fl.last - fl.first) / fl.first * 100;
  return { id: 'bikehr', group: 'efficiency', title, value: de(fl.last, usePower ? 0 : 1), unit: usePower ? 'W' : 'km/h', delta: pctTxt(rel),
    text: (rel >= 2 ? `Mehr ${usePower ? 'Leistung' : 'Tempo'} bei gleichem Puls: deine Rad-Ausdauer wächst.` : rel > -2 ? `Etwa gleich viel ${usePower ? 'Leistung' : 'Tempo'} bei gleichem Puls: stabil.` : `Weniger ${usePower ? 'Leistung' : 'Tempo'} bei gleichem Puls. Oft Müdigkeit${usePower ? '' : ', Wind oder Strecke'}.`) + (usePower ? '' : ' Ohne Wattmessung beeinflussen Wind und Steigung den Wert.'),
    tone: rel >= 2 ? 'good' : rel > -2 ? 'info' : 'warn', spark: pts.map(p => p.v), chart: { pts: pts.map(p => ({ date: p.date, v: Math.round(p.v * 10) / 10 })), series: [{ key: 'v', name: title, color: 'var(--bike)' }], fmt: 'num' } };
}
function decouplingCard(I: TrendInput, from: string): TrendCard {
  const pts = sorted(I.activities.filter(a => (a.sport === 'run' || a.sport === 'bike') && a.date >= from && a.date <= I.today && a.decouplingPct != null && (a.min || 0) >= 45 && !isHardAct(a)).map(a => ({ date: a.date, v: a.decouplingPct!, sport: a.sport })));
  if (pts.length < 3) return lock('decoupling', 'efficiency', 'Puls-Anstieg (Entkopplung)', 3, pts.length, 'langen lockeren Einheiten (ab 45 min)');
  const last3 = avg(pts.slice(-3).map(p => p.v))!;
  return { id: 'decoupling', group: 'efficiency', title: 'Puls-Anstieg (Entkopplung)', value: de(last3, 1), unit: '%', delta: 'Schnitt der letzten 3',
    text: last3 <= 5 ? `Unter 5 %: der Puls bleibt in langen Einheiten stabil – deine Grundlage trägt.` : last3 <= 8 ? `Leicht über 5 %: in der zweiten Hälfte steigt der Puls. Lange Einheiten ruhiger beginnen.` : `Deutlich über 5 %: die Grundlage reicht für diese Dauer noch nicht. Mehr lange, lockere Einheiten helfen.`,
    tone: last3 <= 5 ? 'good' : last3 <= 8 ? 'info' : 'warn', spark: pts.map(p => -p.v),
    chart: { pts: pts.map(p => ({ date: p.date, [p.sport]: Math.round(p.v * 10) / 10 })), series: [{ key: 'run', name: 'Laufen', color: 'var(--run)' }, { key: 'bike', name: 'Rad', color: 'var(--bike)' }], lines: [{ v: 5, label: '5 %', color: 'var(--good)' }], invert: true, fmt: 'pct' } };
}
function efCard(I: TrendInput, from: string): TrendCard {
  const r = sorted(runs(I, from).map(withMain).filter(a => a.avgHr && a.speedKmh && (a.min || 0) >= 15 && !isHardAct(a)).map(a => ({ date: a.date, run: Math.round(a.speedKmh! * 1000 / 60 / a.avgHr! * 100) / 100 })));
  const b = sorted(rides(I, from).map(withMain).filter(a => a.avgHr && a.avgPower && (a.min || 0) >= 20 && !isHardAct(a)).map(a => ({ date: a.date, bike: Math.round(a.avgPower! / a.avgHr! * 100) / 100 })));
  const main = r.length >= b.length ? r.map(p => p.run) : b.map(p => p.bike);
  if (main.length < 4) return lock('ef', 'efficiency', 'Efficiency Factor', 4, Math.max(r.length, b.length), 'lockeren Einheiten mit Puls');
  const fl = firstLast(main)!; const rel = (fl.last - fl.first) / fl.first * 100;
  const isRun = r.length >= b.length;
  return { id: 'ef', group: 'efficiency', title: 'Efficiency Factor', value: de(fl.last, 2), unit: isRun ? 'm/min pro Schlag' : 'W pro Schlag', delta: pctTxt(rel),
    text: `${isRun ? 'Meter pro Minute' : 'Watt'} je Herzschlag in lockeren Einheiten. ${rel >= 2 ? 'Steigt: du wirst ökonomischer.' : rel > -2 ? 'Stabil.' : 'Sinkt etwas. Mögliche Gründe prüfen: Schlaf, Erholung.'}`,
    tone: rel >= 2 ? 'good' : rel > -2 ? 'info' : 'warn', spark: main,
    chart: { pts: sorted([...r, ...b] as any[]), series: [...(r.length ? [{ key: 'run', name: 'Laufen (m/min/Schlag)', color: 'var(--run)' }] : []), ...(b.length ? [{ key: 'bike', name: 'Rad (W/Schlag)', color: 'var(--bike)' }] : [])], fmt: 'num' } };
}

/* ---------- Intensitätsverteilung ---------- */
function intensityCard(I: TrendInput, from: string): TrendCard {
  const acts = I.activities.filter(a => a.date >= from && a.date <= I.today && ['run', 'bike', 'swim'].includes(a.sport) && (a.min || 0) > 0);
  let easy = 0, mid = 0, hard = 0, n = 0;
  for (const a of acts) {
    const min = a.min || 0;
    const t: any = I.profile.thresholds || {}; const l = a.sport === 'bike' ? t.lthrBike : a.sport === 'run' ? t.lthrRun : null;
    // Zeit in den Zonen aus dem Pulsverlauf, sonst (Auftrag 40, Vorschlag 3) aus den Runden bzw. eingetragenen Intervallen – vorher
    // zählte eine Intervall-Einheit ohne Verlauf ganz nach dem Ø Puls (bzw. pauschal 70/30)
    const zs = zoneSeconds(a, l);
    if (zs) { const z = zs; const s = z.reduce((x, y) => x + y, 0) || 1; easy += min * (z[0] + z[1]) / s; mid += min * z[2] / s; hard += min * (z[3] + z[4]) / s; n++; continue; }
    if (a.avgHr && l) { const f = a.avgHr / l; if (isHardAct(a)) { hard += min * 0.3; easy += min * 0.7; } else if (f < 0.87) easy += min; else if (f < 0.95) mid += min; else hard += min; n++; continue; }
    if (a.rpe != null || isHardAct(a)) { const r = a.rpe != null ? a.rpe : 7; if (isHardAct(a)) { hard += min * 0.3; easy += min * 0.7; } else if (r <= 4) easy += min; else if (r <= 6) mid += min; else hard += min; n++; }
  }
  if (n < 5) return lock('intensity', 'intensity', 'Locker / mittel / hart', 5, n, 'Einheiten mit Puls oder Anstrengung');
  const tot = easy + mid + hard;
  const pe = Math.round(easy / tot * 100), ph = Math.round(hard / tot * 100), pm = 100 - pe - ph;
  return { id: 'intensity', group: 'intensity', title: 'Locker / mittel / hart', value: `${pe}/${pm}/${ph}`, unit: '%', delta: 'Ziel etwa 80/0-10/20',
    rows: [{ label: 'locker (Zone 1-2)', value: `${pe} %` }, { label: 'mittel (Zone 3)', value: `${pm} %` }, { label: 'hart (Zone 4-5)', value: `${ph} %` }],
    text: pe >= 75 && pm <= 15 ? `Gut verteilt: viel locker, wenig hart – so wächst die Ausdauer am besten.` : pm > 15 ? `Viel Zeit im mittleren Bereich: zu hart für Erholung, zu locker für Fortschritt. Lockeres lockerer, Hartes härter.` : `Zu wenig locker: mehr ruhige Einheiten (Zone 2) schützen vor Übermüdung.`,
    tone: pe >= 75 && pm <= 15 ? 'good' : 'warn', spark: [pe, pm, ph] };
}

/* ---------- Schwimmen ---------- */
const STROKE_COL: Record<StrokeKey, string> = { crawl: 'var(--swim)', breast: 'var(--warn)', back: 'var(--good)', fly: 'var(--bad)', im: 'var(--ink-2)' };
/** Auftrag 56 (5): eine Linie je Lage im Pace-Verlauf (eingetragene Werte vor Uhr, jede Einheit einmal). Nur wenn mindestens
 *  zwei Lagen je zwei Werte haben – sonst bleibt die eine Linie. */
export function strokeSeries(I: TrendInput, from: string): { pts: Pt[]; series: TrendSeries[] } | null {
  const by: Record<string, Partial<Record<StrokeKey, number[]>>> = {}; const used = new Set<string>();
  const add = (date: string, p: Partial<Record<StrokeKey, number>>) => { for (const k of Object.keys(p) as StrokeKey[]) { const d = by[date] = by[date] || {}; (d[k] = d[k] || []).push(p[k]!); } };
  const acts = new Map(I.activities.map(a => [a.id, a]));
  const sess = (I.state && I.state.sessions) || {};
  for (const d of C.planDays(I.weeks || [])) {
    if (d.date < from || d.date > I.today) continue;
    for (const s of d.sessions || []) {
      if (!s || s.sport !== 'swim') continue; const st = sess[s.id]; if (!st || !st.completed) continue;
      const act = st.activityId ? acts.get(st.activityId) : undefined; if (act) used.add(act.id);
      add(d.date, strokePaces(st.metrics || {}, act));
    }
  }
  Object.entries(effectiveCustomBuckets(I.state || {}) || {}).forEach(([date, l]: [string, any]) => { if (date < from || date > I.today) return; (l || []).forEach((c: any) => {
    if (!c || c.sport !== 'swim' || c.completed === false) return; const act = c.activityId ? acts.get(c.activityId) : undefined; if (act) used.add(act.id); add(date, strokePaces(c.metrics || {}, act)); }); });
  for (const a of swims(I, from)) if (!used.has(a.id) && !(a as any).sessionId) add(a.date, strokePaces({}, a));
  const dates = Object.keys(by).sort();
  const keys = STROKES.map(x => x[0]).filter(k => dates.filter(dt => by[dt][k]).length >= 2);
  if (keys.length < 2) return null;
  const pts: Pt[] = dates.map(dt => ({ date: dt, ...Object.fromEntries(keys.map(k => { const v = by[dt][k]; return [k, v && v.length ? Math.round(v.reduce((a, x) => a + x, 0) / v.length) : null]; })) }));
  return { pts, series: keys.map(k => ({ key: k, name: STROKES.find(x => x[0] === k)![1], color: STROKE_COL[k] })) };
}
function strokeLines(I: TrendInput, from: string, card: TrendCard | undefined) {
  if (!card || !card.chart) return; const s = strokeSeries(I, from); if (!s) return;
  card.chart = { ...card.chart, pts: s.pts, series: s.series };
  card.rows = s.series.map(x => { const v = [...s.pts].reverse().find(p => p[x.key] != null); return { label: x.name, value: `${mmss(v![x.key] as number)}/100 m` }; });
}
function swimCards(I: TrendInput, from: string): TrendCard[] {
  const s = sorted(swims(I, from).filter(a => a.swim));
  const out: TrendCard[] = [];
  const mk = (id: string, title: string, key: (a: Activity) => number | null, unit: string, lowerBetter: boolean, fmt: (v: number) => string, good: string, bad: string, need = 3, chartFmt: any = 'num') => {
    const pts = s.map(a => ({ date: a.date, v: key(a) })).filter(p => p.v != null && p.v > 0) as { date: string; v: number }[];
    if (pts.length < need) { out.push(lock(id, 'swim', title, need, pts.length, 'Schwimmeinheiten mit Daten')); return; }
    const fl = firstLast(pts.map(p => p.v));
    const better = fl ? (lowerBetter ? fl.last < fl.first * 0.985 : fl.last > fl.first * 1.015) : false;
    const worse = fl ? (lowerBetter ? fl.last > fl.first * 1.03 : fl.last < fl.first * 0.97) : false;
    const lastV = fl ? fl.last : pts[pts.length - 1].v;
    out.push({ id, group: 'swim', title, value: fmt(lastV), unit, delta: fl ? `${better ? '▲ besser' : worse ? '▼ schlechter' : '± gleich'} (vorher ${fmt(fl.first)})` : undefined,
      text: better ? good : worse ? bad : 'Stabil. Technik-Fortschritt im Wasser braucht Geduld.', tone: better ? 'good' : worse ? 'warn' : 'info', spark: pts.map(p => lowerBetter ? -p.v : p.v),
      chart: { pts: pts.map(p => ({ date: p.date, v: Math.round(p.v * 100) / 100 })), series: [{ key: 'v', name: title, color: 'var(--swim)' }], invert: lowerBetter, fmt: chartFmt } });
  };
  mk('swimpace', 'Pace pro 100 m', a => a.swim!.pace100, '/100 m', true, v => mmss(v), 'Du schwimmst schneller pro 100 m.', 'Etwas langsamer pro 100 m, z. B. mehr Technik oder Müdigkeit.', 3, 'pace100');
  strokeLines(I, from, out.find(c => c.id === 'swimpace'));
  mk('dps', 'Meter pro Zug', a => a.swim!.metersPerStroke, 'm', false, v => de(v, 2), 'Mehr Meter pro Zug: dein Zug wird länger und effizienter.', 'Weniger Meter pro Zug: auf langes Gleiten achten.');
  mk('spl', 'Züge pro Bahn', a => a.swim!.strokesPerLength, '', true, v => de(v, 1), 'Weniger Züge pro Bahn: bessere Wasserlage und mehr Vortrieb.', 'Mehr Züge pro Bahn: ruhiger und länger ziehen.');
  // Same corrected, completed evidence as coach and progression; each activity counts once.
  const proofState = { ...I.state, activities: { ...Object.fromEntries(I.activities.map(a => [a.id, a])), ...(I.state.activities || {}) } };
  const proofs = C.swimProofs(proofState, I.weeks, I.today, I.days || PERIOD_DAYS[I.period]).filter(p => p.date >= from);
  for (const [id, key, title] of [['crawl', 'crawl', 'Längste Strecke Kraul am Stück'], ['pull', 'pull', 'Längste Strecke mit Pull Buoy am Stück']] as const) {
    const all = proofs.filter(p => p[key] != null).map(p => ({date:p.date,v:p[key] as number}));
    if (!all.length) { out.push(lock(id,'swim',title,1,0,'Schwimmeinheit mit diesem Wert')); continue; }
    const best=Math.max(...all.map(p=>p.v)), confirmed=C.confirmedOf(all.map(p=>p.v));
    const before=all.filter(p=>p.date<C.addDays(I.today,-14)).map(p=>p.v); const prev=before.length?Math.max(...before):null;
    out.push({id,group:'swim',title,value:String(Math.round(best)),unit:'m',delta:prev!=null&&best>prev?'Neu (vorher '+Math.round(prev)+' m)':undefined,
      text:'Bestwert '+best+' m; bestätigt in zwei Einheiten: '+(confirmed?confirmed+' m':'noch keine Strecke')+'. Längere Trainingsstücke erst nach Wiederholung.',
      tone:prev!=null&&best>prev?'good':'info',spark:all.map(p=>p.v),chart:{pts:all,series:[{key:'v',name:title,color:'var(--swim)'}],fmt:'num'}});
  }
  return out;
}

/* ---------- Bestwerte ---------- */
interface Best { label: string; v: number; date: string; show: string; lower: boolean }
function bestsOf(acts: Activity[]): Best[] {
  const out: Best[] = [];
  const pick = (label: string, list: { v: number; date: string }[], lower: boolean, show: (v: number) => string) => {
    const l = list.filter(x => x.v > 0 && isFinite(x.v)); if (!l.length) return;
    const b = l.reduce((a, x) => (lower ? x.v < a.v : x.v > a.v) || (x.v === a.v && x.date < a.date) ? x : a);
    out.push({ label, v: b.v, date: b.date, show: show(b.v), lower });
  };
  const R = acts.filter(a => a.sport === 'run' && a.km && a.min);
  // bester 1-km-Abschnitt aus Runden (automatische Runde je km)
  pick('1 km (schnellste Runde)', R.flatMap(a => (a.laps || []).filter(l => l.m && l.m >= 950 && l.m <= 1050 && l.sec).map(l => ({ v: l.sec * 1000 / l.m!, date: a.date }))), true, v => mmss(v));
  // Auftrag 40 (Vorschlag 4): 5 und 10 km auch aus dem schnellsten Abschnitt (km-Zeiten von Uhr oder Hand, sonst Runden mit Strecke) –
  // vorher nur der Schnitt ganzer Läufe (ein schneller Abschnitt in einem langen Lauf zählte nicht)
  for (const [km, lab] of [[5, '5 km'], [10, '10 km']] as [number, string][])
    pick(`${lab} (schnellster Abschnitt)`, R.flatMap(a => { const w = a.km! >= km * 0.98 ? [(a.min! * 60 / a.km!) * km] : []; const s = segmentBest(a, km); return [...w, ...(s ? [s] : [])].map(v => ({ v, date: a.date })); }), true, v => fmtTime(v));
  pick('Halbmarathon (schnellster Lauf ab Halbmarathon)', R.filter(a => a.km! >= 21.1 * 0.98).map(a => ({ v: (a.min! * 60 / a.km!) * 21.1, date: a.date })), true, v => fmtTime(v));
  const B = acts.filter(a => a.sport === 'bike' && a.min);
  pick('Rad: beste Ø-Leistung ab 20 min', B.filter(a => a.avgPower && a.min! >= 20).map(a => ({ v: a.avgPower!, date: a.date })), false, v => `${Math.round(v)} W`);
  pick('Rad: beste Ø-Leistung ab 60 min', B.filter(a => a.avgPower && a.min! >= 60).map(a => ({ v: a.avgPower!, date: a.date })), false, v => `${Math.round(v)} W`);
  pick('Rad: schnellste Fahrt ab 40 km (draußen)', B.filter(a => a.km && a.km >= 40 && a.speedKmh && !a.indoor).map(a => ({ v: a.speedKmh!, date: a.date })), false, v => `${de(v, 1)} km/h`);
  const S = acts.filter(a => a.sport === 'swim' && a.swim && a.swim.pace100);
  pick('Schwimmen: beste Pace ab 400 m', S.filter(a => (a.km || 0) >= 0.4).map(a => ({ v: a.swim!.pace100!, date: a.date })), true, v => `${mmss(v)}/100 m`);
  pick('Längster Lauf', R.map(a => ({ v: a.km!, date: a.date })), false, v => `${de(v, 1)} km`);
  pick('Längste Fahrt', B.filter(a => a.km).map(a => ({ v: a.km!, date: a.date })), false, v => `${de(v, 0)} km`);
  return out;
}
/** Auftrag 40 (Vorschlag 4): schnellste zusammenhängende Strecke von km Kilometern (Sekunden, auf genau km hochgerechnet) aus den
 *  km-Zeiten (je 1 km) bzw. den Runden mit Strecke; null, wenn die Einheit keine passenden Abschnitte hat */
export function segmentBest(a: Activity, km: number): number | null {
  const ps = (v: any) => { const m = /^(\d{1,2})[:.,](\d{2})$/.exec(String(v || '').trim()); return m ? +m[1] * 60 + +m[2] : null; };
  const fromSplits = (a.splits || []).map(s => ({ m: 1000, sec: ps(s.pace) || 0 }));
  const parts = fromSplits.length && fromSplits.every(p => p.sec > 0) ? fromSplits : (a.laps || []).filter(l => l.m && l.m > 0 && l.sec > 0).map(l => ({ m: l.m!, sec: l.sec }));
  const need = km * 1000 * 0.99;
  if (parts.length < 2 || parts.reduce((s, p) => s + p.m, 0) < need) return null;
  let best: number | null = null;
  for (let i = 0; i < parts.length; i++) {
    let m = 0, sec = 0;
    for (let j = i; j < parts.length; j++) {
      m += parts[j].m; sec += parts[j].sec;
      if (m >= need) { const v = sec * km * 1000 / m; if (v > 0 && (best == null || v < best)) best = v; break; }
    }
  }
  // Plausibel: nicht schneller als 2:30/km
  return best != null && best >= km * 150 ? best : null;
}
function fmtTime(sec: number) { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`; }
function bestsCard(I: TrendInput, from: string): TrendCard {
  const all = I.activities.filter(a => a.date <= I.today);
  const inP = bestsOf(all.filter(a => a.date >= from));
  if (!inP.length) return lock('bests', 'bests', 'Bestwerte', 1, 0, 'Einheit mit Zeit und Strecke');
  const ever = bestsOf(all);
  const before = bestsOf(all.filter(a => a.date < C.addDays(I.today, -13)));
  const rows = inP.map(b => {
    const e = ever.find(x => x.label === b.label); const old = before.find(x => x.label === b.label);
    const isEver = !!e && e.v === b.v && e.date === b.date;
    const isNew = isEver && b.date >= C.addDays(I.today, -13) && (!old || (b.lower ? b.v < old.v : b.v > old.v));
    return { label: b.label, value: b.show, date: b.date, badge: isNew ? 'neu' as const : isEver ? 'best' as const : undefined };
  });
  const nNew = rows.filter(r => r.badge === 'neu').length;
  return { id: 'bests', group: 'bests', title: 'Bestwerte', value: String(rows.length), unit: rows.length === 1 ? 'Wert' : 'Werte', delta: nNew ? `${nNew} neu in den letzten 2 Wochen` : undefined, rows,
    text: nNew ? `${nNew === 1 ? 'Ein neuer Bestwert' : nNew + ' neue Bestwerte'} – stark! Markiert mit „neu“.` : 'Beste Werte im Zeitraum. ★ = bester Wert überhaupt. 5 und 10 km: schnellster Abschnitt aus km-Zeiten oder Runden, sonst Schnitt ganzer Läufe.', tone: nNew ? 'good' : 'info' };
}

/* ---------- Lange Einheiten ---------- */
function longCard(I: TrendInput, from: string): TrendCard {
  const weeks: Record<string, { run: number; bike: number }> = {};
  for (const a of I.activities.filter(x => x.date >= from && x.date <= I.today && (x.sport === 'run' || x.sport === 'bike') && x.min)) {
    const w = monday(a.date); const o = (weeks[w] = weeks[w] || { run: 0, bike: 0 }); o[a.sport as 'run' | 'bike'] = Math.max(o[a.sport as 'run' | 'bike'], a.min!);
  }
  const keys = Object.keys(weeks).sort();
  if (keys.length < 3) return lock('long', 'long', 'Längster Lauf und längste Fahrt', 3, keys.length, 'Wochen mit Lauf oder Rad');
  const lr = Math.max(...keys.map(k => weeks[k].run)), lb = Math.max(...keys.map(k => weeks[k].bike));
  const recent = keys.slice(-4), early = keys.slice(0, Math.max(1, keys.length - 4));
  const grow = (sp: 'run' | 'bike') => Math.max(...recent.map(k => weeks[k][sp])) - Math.max(...early.map(k => weeks[k][sp]));
  const gr = grow('run'), gb = grow('bike');
  const h = (m0: number) => { const m = Math.round(m0); /* Auftrag 54: erst runden (sonst „1:60 h“) */ return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h` : `${m} min`; };
  return { id: 'long', group: 'long', title: 'Längster Lauf und längste Fahrt', value: lr ? h(lr) : h(lb), unit: lr ? 'Lauf' : 'Rad', rows: [...(lr ? [{ label: 'Längster Lauf', value: h(lr) }] : []), ...(lb ? [{ label: 'Längste Fahrt', value: h(lb) }] : [])],
    delta: gr > 0 || gb > 0 ? `▲ länger als zu Beginn` : undefined,
    text: gr > 0 || gb > 0 ? 'Die langen Einheiten werden länger: genau das baut Ausdauer für lange Wettkämpfe auf.' : 'Die langen Einheiten sind gleich lang geblieben. Für längere Wettkämpfe wachsen sie Schritt für Schritt (höchstens 10-15 min pro Woche).',
    tone: gr > 0 || gb > 0 ? 'good' : 'info', spark: keys.map(k => Math.max(weeks[k].run, weeks[k].bike)),
    chart: { pts: keys.map(k => ({ date: k, run: weeks[k].run || null, bike: weeks[k].bike || null })), series: [{ key: 'run', name: 'Längster Lauf (min)', color: 'var(--run)' }, { key: 'bike', name: 'Längste Fahrt (min)', color: 'var(--bike)' }], fmt: 'num' } };
}

/* ---------- Zusammenhänge ---------- */
function sleepQualityCard(I: TrendInput, from: string): TrendCard {
  const need = sleepNeed(I.profile, I.today)[0];
  const sleepOf = (d: string) => { const p = (I.trend || []).find(x => x && x.date === d); return p ? num(p.sleepHours) : null; };
  // Qualität: Effizienz (Tempo bzw. Leistung pro Herzschlag) im Vergleich zum eigenen Mittel derselben Sportart
  const base: Record<string, number[]> = {};
  const eff = (a: Activity) => a.avgHr ? (a.sport === 'bike' && a.avgPower ? a.avgPower : a.speedKmh || 0) / a.avgHr : null;
  const acts = I.activities.filter(a => a.date >= from && a.date <= I.today && (a.sport === 'run' || a.sport === 'bike') && !isHardAct(a) && eff(a) && (a.min || 0) >= 15);
  acts.forEach(a => { (base[a.sport] = base[a.sport] || []).push(eff(a)!); });
  const pairs = acts.map(a => ({ s: sleepOf(a.date), q: eff(a)! / median(base[a.sport])! })).filter(p => p.s != null) as { s: number; q: number }[];
  const good = pairs.filter(p => p.s >= need), short = pairs.filter(p => p.s < need);
  if (good.length < 5 || short.length < 5) return lock('sleepq', 'relations', 'Schlaf und Trainingsqualität', 10, pairs.length, 'Einheiten mit Schlafwert (je 5 nach kurzen und langen Nächten)');
  // Median statt Mittel: einzelne Ausreißer (Wind, Hitze) sollen den Vergleich nicht kippen
  const diff = (median(good.map(p => p.q))! - median(short.map(p => p.q))!) * 100;
  return { id: 'sleepq', group: 'relations', title: 'Schlaf und Trainingsqualität', value: `${diff >= 0 ? '+' : ''}${de(diff, 1)}`, unit: '%', delta: `${good.length} gegen ${short.length} Einheiten`,
    text: diff >= 2 ? `Nach Nächten ab ${de(need, 1)} h bist du ${de(diff, 1)} % effizienter unterwegs (mehr Tempo pro Herzschlag). Schlaf zahlt sich bei dir messbar aus.` : diff > -2 ? `Bisher kein klarer Unterschied zwischen kurzen und langen Nächten. Mit mehr Daten wird das genauer.` : `Nach langen Nächten bisher kein Vorteil zu sehen. Das ist bei wenigen Einheiten oft Zufall – Schlaf bleibt die beste Erholung.`,
    tone: diff >= 2 ? 'good' : 'info' };
}
function weightCard(I: TrendInput, from: string, minor: boolean): TrendCard {
  const nut = I.state.nutrition || {};
  const pts = sorted(Object.entries(nut).filter(([d, n]: any) => d >= from && d <= I.today && n && num(n.weight) != null).map(([d, n]: any) => ({ date: d, v: num(n.weight)! })));
  if (pts.length < 3) return lock('weight', 'relations', 'Gewicht', 3, pts.length, 'Tagen mit Gewicht');
  const fl = firstLast(pts.map(p => p.v));
  const d = fl ? fl.last - fl.first : 0;
  return { id: 'weight', group: 'relations', title: 'Gewicht', value: de(pts[pts.length - 1].v, 1), unit: 'kg', delta: fl ? `${d > 0 ? '▲ +' : d < 0 ? '▼ ' : '± '}${de(Math.abs(d), 1)} kg` : undefined,
    text: minor ? 'Im Wachstum verändert sich das Gewicht ganz normal. Wichtig ist, genug zu essen, damit du dich gut erholst.' : Math.abs(d) < 1 ? 'Stabil. Genug essen ist wichtiger für die Leistung als ein bestimmtes Gewicht.' : d > 0 ? 'Etwas mehr als zu Beginn. Bei viel Training oft Muskeln und Wasser, kein Grund zur Sorge.' : 'Etwas weniger als zu Beginn. Achte darauf, an Trainingstagen genug zu essen.',
    tone: 'info', spark: pts.map(p => p.v), chart: { pts: pts.map(p => ({ date: p.date, v: p.v })), series: [{ key: 'v', name: 'Gewicht (kg)', color: 'var(--ink-2)' }], fmt: 'num' } };
}

/* ---------- alle Trends ---------- */
export function trendCards(I: TrendInput): TrendCard[] {
  // Auftrag 34: Watt ohne Messgerät (einfache Rolle, Rad ohne Wattmesser) sind geschätzt: nie für Watt-Trends, Effizienz und Bestwerte
  I = { ...I, activities: (I.activities || []).map(a => a && a.sport === 'bike' && a.avgPower && I.profile && !wattsTrusted(a, I.profile) ? { ...a, avgPower: null, np: null } as Activity : a) };
  const from = C.addDays(I.today, -(I.days || PERIOD_DAYS[I.period]) + 1);
  const minor = (() => { const y = (I.profile as any).birthYear; return y ? +I.today.slice(0, 4) - y < 18 : false; })();
  const safe = (f: () => TrendCard | TrendCard[]): TrendCard[] => { try { const r = f(); return Array.isArray(r) ? r : [r]; } catch (e) { return []; } };
  const sports = (I.profile.sports || []) as string[];
  return [
    ...safe(() => progCards(I, from)),
    ...safe(() => adherenceCard(I, from)),
    ...safe(() => testValuesCard(I, from)),
    ...safe(() => rollingVsBase(I, 'hrv', 'hrv', 'Erholung (HFV)', 'ms', true, 0, from)),
    ...safe(() => rollingVsBase(I, 'restingHR', 'rhr', 'Ruhepuls', 'bpm', false, 0, from)),
    ...safe(() => sleepCard(I, from)),
      ...safe(() => temperatureCard(I, from)),
    ...safe(() => breathCard(I, from)),
    ...safe(() => readinessCard(I, from, I.days || PERIOD_DAYS[I.period])),
    ...safe(() => cardioRecCard(I, from)),
    ...safe(() => loadCard(I, from)),
      ...safe(() => loadRatioCard(I, from)),
    ...safe(() => volumeCard(I, from)),
    ...safe(() => cardioFitCard(I, from)),
    ...(sports.includes('run') || runs(I, from).length ? safe(() => runPaceCard(I, from)) : []),
    ...(sports.includes('bike') || rides(I, from).length ? safe(() => bikeCard(I, from)) : []),
    ...safe(() => decouplingCard(I, from)),
    ...safe(() => efCard(I, from)),
    ...safe(() => intensityCard(I, from)),
    ...(sports.includes('swim') || swims(I, from).length ? safe(() => swimCards(I, from)) : []),
    ...safe(() => bestsCard(I, from)),
    ...safe(() => longCard(I, from)),
    ...safe(() => sleepQualityCard(I, from)),
    ...safe(() => weightCard(I, from, minor))
  ];
}
