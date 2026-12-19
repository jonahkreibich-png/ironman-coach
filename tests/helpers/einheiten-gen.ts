/* Auftrag 54: realistische, gültige Einheiten in mehreren Schreibweisen – für den Falscher-Alarm-Prüfer (Teil 1) und die Langzeit-Simulation
   (Teil 5: „gleiche Einheit auf 3 Wegen“). Jede Einheit hat eine Wahrheit (was wirklich gemacht wurde) und wird so eingetragen, wie die App es
   tut: Uhr-Datei (Aufzeichnung), Gesamtwerte von Hand (Strecke + Dauer bzw. Strecke + Pace), Abschnitte (Strecke + Pace je Abschnitt, Dauer
   rechnet die App), Wiederholungen von Hand. Gespeichert wird immer über die Funktionen der App (applySections, applyTotals, tripleTotals). */
import { applySections, applyTotals, type SecRow } from '../../shared/sections';
import { tripleSet, tripleTotals, SEC_T } from '../../shared/triple';
import { setSessionMetricManual, applyToSession, metricsFromActivity } from '../../shared/activity/merge';
import { parseTcx } from '../../shared/activity/xml';
import { analyze } from '../../shared/activity/analyze';

export type GenSport = 'run' | 'bike' | 'swim';
/** file = echte Uhr-Datei (TCX) über das Einlesen der App (parseTcx → analyze → applyToSession); nur Lauf und Rad */
export type GenWay = 'file' | 'watch' | 'totals' | 'totalsPace' | 'sections' | 'intervals' | 'sectionsAfterTotal';
export type GenPart = 'warm' | 'tech' | 'main' | 'cool';
export interface Truth { sport: GenSport; min: number; dist: number; /** km bzw. m beim Schwimmen */ hr: number; maxHr: number; parts: { part: GenPart; min: number; dist: number; hr: number; /** Pace s/km bzw. s/100 m, Rad km/h */ v: number }[] }

/** kleiner fester Zufall (gleiche Fälle bei jedem Lauf) */
export function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const pick = <T>(r: () => number, a: T[]): T => a[Math.floor(r() * a.length)];
const between = (r: () => number, lo: number, hi: number) => lo + r() * (hi - lo);
const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`.replace(/:60$/, ':59');

/** Wahrheit: realistische Tempi (Laufen 4:00–7:30/km, Rad 22–36 km/h, Schwimmen 1:45–3:00/100 m) und Dauern */
/** parts: Teile in der Reihenfolge (Auftrag 54, Simulation: wie die geplante Einheit, z. B. mit Technik-Teil beim Schwimmen) */
export function truthOf(r: () => number, sport: GenSport = pick(r, ['run', 'bike', 'swim'] as GenSport[]), partList: GenPart[] = ['warm', 'main', 'cool'],
  /** Leistung des Nutzers (Simulation): Schwellen-Tempo; ohne = freie Spanne. hard: harte Einheit (Hauptteil nahe der Schwelle) */
  level?: { runPaceSec?: number; bikeKmh?: number; css100?: number; hard?: boolean }): Truth {
  const main = sport === 'run' ? between(r, 15, 80) : sport === 'bike' ? between(r, 30, 180) : between(r, 15, 50);
  const warm = sport === 'swim' ? between(r, 4, 10) : between(r, 5, 15), cool = sport === 'swim' ? between(r, 3, 6) : between(r, 4, 10);
  const lv = level && (sport === 'run' ? level.runPaceSec && 3600 / level.runPaceSec : sport === 'bike' ? level.bikeKmh : level.css100 && 6000 / level.css100 / 1000 * 60);
  const speed = (easy: boolean) => lv ? lv * (easy ? between(r, 0.72, 0.84) : level!.hard ? between(r, 0.95, 1.02) : between(r, 0.8, 0.9)) : sport === 'run' ? 60 / between(r, easy ? 6.2 : 4.0, easy ? 7.5 : 6.2) /* km/h */ : sport === 'bike' ? between(r, easy ? 20 : 25, easy ? 26 : 36) : 6000 / between(r, easy ? 140 : 105, easy ? 180 : 150) / 1000 * 60; // swim km/h
  // so gewählt, dass man die Werte genau eintippen kann: Pace in ganzen Sekunden (Rad: Tempo mit einer Stelle), Strecke mit 2 Stellen (Schwimmen: 25 m)
  const part = (p: GenPart, m: number) => {
    const kmh = speed(p !== 'main'); const hr = Math.round(p === 'main' ? between(r, 140, 172) : between(r, 115, 145));
    if (sport === 'swim') { const meters = Math.max(50, Math.round(kmh * m / 60 * 1000 / 25) * 25); const p100 = Math.round(6000 / (kmh * 1000 / 60) / 1) ; return { part: p, min: meters / 100 * p100 / 60, dist: meters, hr, v: p100 }; }
    if (sport === 'run') { const km = Math.round(kmh * m / 60 * 100) / 100; const pace = Math.round(3600 / kmh); return { part: p, min: km * pace / 60, dist: km, hr, v: pace }; }
    const km = Math.round(kmh * m / 60 * 100) / 100; const sp = Math.round(kmh * 10) / 10; return { part: p, min: km / sp * 60, dist: km, hr, v: sp };
  };
  const tech = sport === 'swim' ? between(r, 4, 10) : between(r, 5, 12);
  const parts = partList.map(p => part(p, p === 'warm' ? warm : p === 'cool' ? cool : p === 'tech' ? tech : main));
  const min = parts.reduce((a, p) => a + p.min, 0); const dist = sport === 'swim' ? parts.reduce((a, p) => a + p.dist, 0) : Math.round(parts.reduce((a, p) => a + p.dist, 0) * 100) / 100;
  const hr = Math.round(parts.reduce((a, p) => a + p.hr * p.min, 0) / min);
  return { sport, min, dist, hr, maxHr: Math.max(...parts.map(p => p.hr)) + Math.round(between(r, 4, 12)), parts };
}

/** TCX-Datei wie von der Uhr: eine Runde je Teil, Messpunkt alle 5 s mit Puls und Strecke (Start 17:00 Uhr) */
export function tcxOf(t: Truth, date: string): string {
  const t0 = Date.parse(date + 'T16:00:00Z'); let sec = 0, dist = 0; const laps: string[] = [];
  for (const p of t.parts) {
    const ps = Math.round(p.min * 60), pm = t.sport === 'swim' ? p.dist : p.dist * 1000; const start = new Date(t0 + sec * 1000).toISOString();
    const tps: string[] = [];
    for (const x of [...Array.from({ length: Math.floor(ps / 5) + 1 }, (_, i) => i * 5), ...(ps % 5 ? [ps] : [])]) tps.push(`<Trackpoint><Time>${new Date(t0 + (sec + x) * 1000).toISOString()}</Time><DistanceMeters>${(dist + pm * x / ps).toFixed(1)}</DistanceMeters><HeartRateBpm><Value>${p.hr}</Value></HeartRateBpm></Trackpoint>`);
    laps.push(`<Lap StartTime="${start}"><TotalTimeSeconds>${ps}</TotalTimeSeconds><DistanceMeters>${pm.toFixed(1)}</DistanceMeters><AverageHeartRateBpm><Value>${p.hr}</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>${p.hr}</Value></MaximumHeartRateBpm><Intensity>Active</Intensity><Track>${tps.join('')}</Track></Lap>`);
    sec += ps; dist += pm;
  }
  return `<?xml version="1.0"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="${t.sport === 'run' ? 'Running' : 'Biking'}"><Id>${new Date(t0).toISOString()}</Id>${laps.join('')}</Activity></Activities></TrainingCenterDatabase>`;
}
const distKey = (s: GenSport) => (s === 'swim' ? 'meters' : 'km');
const distStr = (t: Truth, d: number) => (t.sport === 'swim' ? String(Math.round(d)) : String(d));

/** eine Einheit in einer Schreibweise eintragen; liefert Zustand (st) und ggf. Aufzeichnung (act) */
/** planned/targets: wie das Fenster einer geplanten Einheit (Vorgaben der Einheit; nicht eingetragene geplante Teile zählen wie geplant) */
export function enter(t: Truth, way: GenWay, o: { custom?: boolean; id?: string; date?: string; planned?: any; targets?: any[] | null } = {}): { st: any; act: any } {
  const date = o.date || '2026-12-15';
  let st: any = o.custom ? { id: o.id || 'custom-gen', sport: t.sport, title: 'Extra', completed: true, source: 'manual', date, metrics: {}, metricsSrc: {}, metricsManual: {} } : { completed: true, notes: '', metrics: {}, metricsSrc: {}, metricsManual: {} };
  const put = (next: any) => { st = next; if (o.custom) { const n = (v: any) => (v == null || v === '' ? null : Number(String(v).replace(',', '.'))); st = { ...st, plannedMinutes: n(st.metrics.min), ...(t.sport !== 'swim' ? { plannedKm: n(st.metrics.km) } : {}) }; } };
  const type = (k: string, v: string) => put(tripleTotals(setSessionMetricManual(st, k, v), t.sport, k, 25));
  if (way === 'file' && t.sport !== 'swim') {
    const act = analyze(parseTcx(tcxOf(t, date)), { source: 'file' as any, tz: 'Europe/Berlin', id: 'gen-act-' + (o.id || 'x') });
    st = applyToSession({ ...st, metrics: {}, metricsSrc: {} }, act as any, metricsFromActivity(act as any));
    // Extra aus einer Datei: wie applyToCustom der App – Dauer und Strecke der Aufzeichnung als Plan-Wert
    if (o.custom) st = { ...st, plannedMinutes: st.plannedMinutes ?? act.min, ...(act.km != null ? { plannedKm: st.plannedKm ?? act.km } : {}) };
    return { st, act };
  }
  if (way === 'watch' || way === 'file') {
    const act = { id: 'gen-act-' + (o.id || 'x'), sport: t.sport, date, min: t.min, km: t.sport === 'swim' ? t.dist / 1000 : t.dist, avgHr: t.hr, maxHr: t.maxHr, paceSecKm: t.sport === 'run' ? t.min * 60 / t.dist : null, speedKmh: t.sport === 'bike' ? t.dist / (t.min / 60) : null, swim: t.sport === 'swim' ? { pace100: t.min * 60 / (t.dist / 100) } : undefined };
    const auto = { min: String(Math.round(t.min * 100) / 100), [distKey(t.sport)]: distStr(t, t.dist), hr: String(t.hr), maxHr: String(t.maxHr) };
    st = { ...st, activityId: act.id, source: 'healthfit', metrics: { ...auto }, metricsAuto: { ...auto }, metricsSrc: Object.fromEntries(Object.keys(auto).map(k => [k, 'healthfit'])) };
    return { st, act };
  }
  if (way === 'totals') { type(distKey(t.sport), distStr(t, t.dist)); type('min', String(Math.round(t.min * 10000) / 10000)); type('hr', String(t.hr)); return { st, act: null }; }
  if (way === 'totalsPace') {
    type(distKey(t.sport), distStr(t, t.dist));
    const f = SEC_T[t.sport]; const v = t.sport === 'run' ? mmss(t.min * 60 / t.dist) : t.sport === 'bike' ? String(Math.round(t.dist / (t.min / 60) * 10) / 10) : mmss(t.min * 60 / (t.dist / 100));
    type(f.v, v); type('hr', String(t.hr)); return { st, act: null };
  }
  if (way === 'sections' || way === 'sectionsAfterTotal') {
    if (way === 'sectionsAfterTotal') type(distKey(t.sport), distStr(t, t.dist)); // Gesamtstrecke zuerst getippt (wie Nutzer 1 am 15.12.)
    const rows: SecRow[] = [];
    for (const p of t.parts) {
      // wie im Fenster: Strecke tippen, dann Pace bzw. Tempo – die Dauer rechnet die App (tripleSet)
      let row: any = { part: p.part };
      row = tripleSet({ ...row, [distKey(t.sport)]: distStr(t, p.dist), by: { [distKey(t.sport)]: 'u' } }, SEC_T[t.sport], distKey(t.sport), 25);
      const f = SEC_T[t.sport]; const v = t.sport === 'bike' ? String(p.v) : mmss(p.v);
      row = tripleSet({ ...row, [f.v]: v, by: { ...(row.by || {}), [f.v]: 'u' } }, f, f.v, 25);
      row.hr = String(p.hr);
      rows.push(row);
      put(applySections(st, rows.map(x => ({ ...x })), t.sport, undefined, 'manual', o.targets || null, o.planned || null));
    }
    return { st, act: null };
  }
  // Wiederholungen von Hand: der Hauptteil als 4 gleiche Stücke mit Pause. Ohne Plan (Extra) kommen Aufwärmen und Ausklang als eigene Zeilen
  // dazu; bei einer geplanten Einheit trägt man die übrigen Teile wie im Fenster als Abschnitte ein.
  const main = t.parts.find(p => p.part === 'main')!; const reps = 4; const restSec = 60;
  const work = (main.min * 60 - (reps - 1) * restSec) / reps; const mPer = t.sport === 'swim' ? Math.round(main.dist / reps / 25) * 25 : Math.round(main.dist * 1000 / reps);
  const others = t.parts.filter(p => p.part !== 'main');
  // Pausen ohne Strecke (Traben, Rollen): die App rechnet dann keine Gesamtstrecke – der Mensch trägt sie selbst ein (Feld ist frei)
  const typeDist = () => { const dk = distKey(t.sport); if (st.metrics[dk] != null && st.metrics[dk] !== '') return;
    const otherM = others.reduce((a, p) => a + (t.sport === 'swim' ? p.dist : p.dist * 1000), 0); const m = otherM + reps * mPer;
    put(setSessionMetricManual(st, dk, t.sport === 'swim' ? String(Math.round(m)) : String(Math.round(m) / 1000))); };
  const repRows = Array.from({ length: reps }, (_, i) => ({ sec: Math.round(work), m: mPer, hr: main.hr, ...(i < reps - 1 ? { restSec } : {}) }));
  if (o.planned) {
    const rows: SecRow[] = others.map(p => { let row: any = tripleSet({ part: p.part, [distKey(t.sport)]: distStr(t, p.dist), by: { [distKey(t.sport)]: 'u' } }, SEC_T[t.sport], distKey(t.sport), 25); const f = SEC_T[t.sport]; row = tripleSet({ ...row, [f.v]: t.sport === 'bike' ? String(p.v) : mmss(p.v), by: { ...(row.by || {}), [f.v]: 'u' } }, f, f.v, 25); row.hr = String(p.hr); return row; });
    const withIv = setSessionMetricManual(st, 'intervals', repRows);
    put(applySections(withIv, rows, t.sport, repRows, 'manual', o.targets || null, o.planned));
    typeDist();
    return { st, act: null };
  }
  const iv = [...others.filter(p => p.part !== 'cool').map(p => ({ sec: Math.round(p.min * 60), m: t.sport === 'swim' ? p.dist : Math.round(p.dist * 1000), hr: p.hr })), ...repRows,
    ...others.filter(p => p.part === 'cool').map(p => ({ sec: Math.round(p.min * 60), m: t.sport === 'swim' ? p.dist : Math.round(p.dist * 1000), hr: p.hr }))];
  put(applyTotals(setSessionMetricManual(st, 'intervals', iv), t.sport, iv, null, null));
  typeDist();
  return { st, act: null };
}
export const WAYS: GenWay[] = ['file', 'watch', 'totals', 'totalsPace', 'sections', 'intervals', 'sectionsAfterTotal'];
