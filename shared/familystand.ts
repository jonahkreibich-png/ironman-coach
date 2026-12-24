/* Auftrag 57, Punkt 1: Schlüsseleinheiten steigern sich nach Leistung (alle Sportarten).
   Vorher zählten die Leitern nur, die wievielte Qualitäts-Einheit der Phase es war (pickQuality n); nach jeder Neuberechnung des Plans
   begann die Leiter von vorn, und Extra-Einheiten zählten nie (Nutzer 1: 5 km am Stück in 5:36/km am 4.12., im Plan danach „2×8 min zügig“).
   Jetzt: Familien je Sportart (Lauf: zügig/Tempo, Schwelle, VO2max, Renntempo; Rad: Sweet Spot, Schwelle, VO2max, Renntempo;
   Schwimmen: CSS/Schwelle, schnelle Stücke). Der Stand je Familie kommt aus ALLEN erledigten Einheiten der letzten Wochen (geplant oder extra,
   Runden bzw. Abschnitte der Uhr oder eigene Einträge): Zeit (Schwimmen: Meter) im Zielbereich, längstes Stück, Tempo/Watt/Pace, Puls, Datum.
   Die nächste Einheit einer Familie: steigern (eine Stufe) nach geschaffter Einheit, wiederholen wenn knapp, zurück wenn nicht geschafft,
   krank, sehr müde oder nach langer Pause. Gesteigert wird zuerst die Zeit im Zielbereich; ist sie oben, steigt das Tempo über die Schwelle
   (Test oder harte Läufe, shared/refresh trendThresholds) – eine Größe auf einmal.
   Diese Datei hängt nicht von core.ts ab (core nutzt sie in libStatus und der Wochenanpassung, plangen bei jeder Neuberechnung). */
import { mmss } from './i18n';
import * as W from './workouts';
import { LIB } from './workoutlib';
import { actualRows, detectedSegments, rowsFromSegments, paceToSec } from './intervals';
import type { IvRow } from './intervals';

export type Fam = 'run.tempo' | 'run.thr' | 'run.vo2' | 'run.race' | 'bike.ss' | 'bike.thr' | 'bike.vo2' | 'bike.race' | 'swim.css' | 'swim.fast';
export const FAMILIES: Fam[] = ['run.tempo', 'run.thr', 'run.vo2', 'run.race', 'bike.ss', 'bike.thr', 'bike.vo2', 'bike.race', 'swim.css', 'swim.fast'];
/** Name der Familie für Texte */
export const FAM_NAME: Record<Fam, string> = { 'run.tempo': 'zügige Läufe', 'run.thr': 'Schwellenläufe', 'run.vo2': 'VO2max-Läufe', 'run.race': 'Wettkampftempo Laufen',
  'bike.ss': 'Sweet Spot', 'bike.thr': 'Schwelle Rad', 'bike.vo2': 'VO2max Rad', 'bike.race': 'Renntempo Rad', 'swim.css': 'Schwellen-Serien Schwimmen', 'swim.fast': 'schnelle Stücke Schwimmen' };
/** Familie je Form der Einheiten-Bibliothek (nur harte bzw. mittlere Formen; lockere Formen haben keine Familie) */
export const FAMILY_OF: Record<string, Fam> = {
  'run.cruise': 'run.tempo', 'run.fartlek': 'run.tempo', 'run.progression': 'run.tempo',
  'run.threshold': 'run.thr', 'run.tempo': 'run.thr', 'run.longhills': 'run.thr',
  'run.vo2': 'run.vo2', 'run.hillreps': 'run.vo2', 'run.3030': 'run.vo2', 'run.pyramid': 'run.vo2', 'run.speed': 'run.vo2',
  'run.racepace': 'run.race',
  'bike.sweetspot': 'bike.ss', 'bike.force': 'bike.ss',
  'bike.threshold': 'bike.thr', 'bike.overunder': 'bike.thr', 'bike.climb': 'bike.thr',
  'bike.vo2': 'bike.vo2', 'bike.3015': 'bike.vo2',
  'bike.racepaceblocks': 'bike.race', 'bike.tempolong': 'bike.race', 'bike.tt': 'bike.race',
  'swim.css': 'swim.css', 'swim.threshold': 'swim.css', 'swim.broken': 'swim.css', 'swim.descend': 'swim.css', 'swim.pyramid': 'swim.css',
  'swim.fast': 'swim.fast', 'swim.racestart': 'swim.fast'
};
export const famOf = (key: string | null | undefined): Fam | null => (key && FAMILY_OF[key]) || null;
const sportOf = (f: Fam): 'run' | 'bike' | 'swim' => f.split('.')[0] as any;
/** Zielbereich der Familie: ab dieser Zone zählt ein Stück (Lauf-Renntempo je nach Distanz Zone 3 oder 4) */
export function famZone(f: Fam, raceZone = 3): number {
  return ({ 'run.tempo': 3, 'run.thr': 4, 'run.vo2': 5, 'run.race': raceZone, 'bike.ss': 3, 'bike.thr': 4, 'bike.vo2': 5, 'bike.race': 3, 'swim.css': 4, 'swim.fast': 3 } as Record<Fam, number>)[f];
}
/** kürzestes Stück, das zählt (Minuten; Schwimmen Meter) – kurze Steigerungen sind keine Schwellen-Arbeit */
const MIN_PIECE: Record<Fam, number> = { 'run.tempo': 3, 'run.thr': 3, 'run.vo2': 1, 'run.race': 4, 'bike.ss': 5, 'bike.thr': 3, 'bike.vo2': 1, 'bike.race': 8, 'swim.css': 50, 'swim.fast': 25 };
/** Stufen je Familie: Zeit im Zielbereich je Einheit in Minuten (Schwimmen: Meter). Eine Stufe weiter = etwa +10–25 %.
 *  Grenzen: Schwelle Lauf 12–30 min (Daniels: etwa 20–30 min, höchstens etwa 10 % des Wochenumfangs), VO2max 10–20 min Arbeitszeit
 *  (Billat, Seiler), Rad Schwelle bis 40 min, Sweet Spot bis 60 min (Coggan/Allen), Schwimmen CSS bis 1.000 m (Swim Smooth). */
export const FAM_STEPS: Record<Fam, number[]> = {
  'run.tempo': [12, 16, 20, 24, 30, 36, 40], 'run.thr': [12, 16, 20, 24, 27, 30], 'run.vo2': [10, 12, 15, 18, 20], 'run.race': [16, 20, 25, 30, 40, 50, 60],
  'bike.ss': [20, 24, 30, 36, 40, 50, 60], 'bike.thr': [16, 20, 24, 30, 36, 40], 'bike.vo2': [12, 15, 16, 20], 'bike.race': [30, 40, 50, 60, 80, 100, 120],
  'swim.css': [200, 300, 400, 500, 600, 800, 1000], 'swim.fast': [100, 150, 200, 300, 400]
};
/** höchste Stufe je Ziel (Renntempo: kurze Distanzen kürzer) */
export function famCap(f: Fam, goal?: string | null, o: { weekRunMin?: number | null; proven?: number } = {}): number {
  const st = FAM_STEPS[f]; let top = st.length - 1;
  if (f === 'run.race') { const g = String(goal || ''); const max = /marathon|long/.test(g) && !/half/.test(g) ? 60 : /half|middle/.test(g) ? 50 : 30; top = st.filter(x => x <= max).length - 1; }
  if (f === 'bike.race') { const g = String(goal || ''); const max = /long/.test(g) ? 120 : /middle|bike/.test(g) ? 80 : 40; top = st.filter(x => x <= max).length - 1; }
  // Daniels: Schwellen-Tempo je Einheit höchstens etwa 10 % des Wochenumfangs Laufen, aber 20 min sind immer erlaubt (Auftrag 57)
  // … außer der Stand ist schon höher bewiesen (dann nicht zurück, nur nicht weiter)
  if (f === 'run.thr' && o.weekRunMin && o.weekRunMin > 0) { const max = Math.max(20, Math.min(30, o.weekRunMin * 0.1)); top = Math.min(top, Math.max(o.proven ?? 0, st.filter(x => x <= max + 0.5).length - 1)); }
  return top;
}
/** Stufe zu einer erreichten Zeit bzw. Strecke im Zielbereich (höchste Stufe, die erreicht ist; 5 % Spielraum) */
export function stepForWork(f: Fam, work: number): number { const st = FAM_STEPS[f]; let i = -1; st.forEach((x, k) => { if (work >= x * 0.95) i = k; }); return i; }

/* ---------- Zone eines gemachten Stücks ---------- */
export interface FamThr { runThrSec?: number | null; lthrRun?: number | null; lthrBike?: number | null; ftp?: number | null; css?: number | null }
const zPace = (r: number) => r <= 0.98 ? 5 : r <= 1.05 ? 4 : r <= 1.13 ? 3 : r <= 1.27 ? 2 : 1;
const zHr = (h: number) => h > 1.02 ? 5 : h >= 0.94 ? 4 : h >= 0.9 ? 3 : h >= 0.81 ? 2 : 1;
const zPow = (p: number) => p >= 1.06 ? 5 : p >= 0.95 ? 4 : p >= 0.84 ? 3 : p >= 0.7 ? 2 : 1;
const num = (v: any): number | null => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
export interface Piece { sec: number | null; m: number | null; zone: number; paceSec: number | null; hr: number | null; power: number | null; pace100: number | null }
/** Zone eines Stücks aus Tempo (Lauf), Watt (Rad), Pace (Schwimmen) und Puls. Puls zählt erst ab 8 min (er steigt verzögert) und hebt
 *  die Zone dann höchstens auf seine eigene (Hitze, Hügel: gleiche Anstrengung zählt). */
export function pieceZone(sport: string, r: IvRow, thr: FamThr): number {
  const sec = num(r.sec);
  const hr = num(r.hr);
  let z = 0;
  if (sport === 'run') {
    const p = paceToSec(r.pace) ?? (num(r.m) && sec ? sec / (num(r.m)! / 1000) : null);
    if (p && thr.runThrSec) z = zPace(p / thr.runThrSec);
    // Puls hebt höchstens um eine Zone und nur ab zügigem Tempo (Zone 3): im langen lockeren Lauf steigt er von selbst (Drift)
    if (hr && thr.lthrRun && (!z || (z >= 3 && (sec || 0) >= 480))) z = !z ? zHr(hr / thr.lthrRun) : Math.min(z + 1, Math.max(z, zHr(hr / thr.lthrRun)));
  } else if (sport === 'bike') {
    const w = num(r.power);
    if (w && thr.ftp) z = zPow(w / thr.ftp);
    if (hr && thr.lthrBike && (!z || (z >= 3 && (sec || 0) >= 480))) z = !z ? zHr(hr / thr.lthrBike) : Math.min(z + 1, Math.max(z, zHr(hr / thr.lthrBike)));
  } else if (sport === 'swim') {
    const p = paceToSec(r.pace100) ?? (num(r.m) && sec ? sec / (num(r.m)! / 100) : null);
    if (p && thr.css) { const d = p - thr.css; z = d <= -3 ? 5 : d <= 3 ? 4 : d <= 8 ? 3 : d <= 15 ? 2 : 1; }
  }
  if (!z) { const rpe = num((r as any).rpe); if (rpe != null) z = rpe >= 9 ? 5 : rpe >= 7 ? 4 : rpe >= 5 ? 3 : 2; }
  return z;
}
/** gemachte Stücke einer Einheit: eigene Einträge bzw. Uhr (Runden, Abschnitte); bei Läufen ohne harte Runden gleich schnelle Runden
 *  am Stück (z. B. 5 Kilometer-Runden im Tempo) als ein Stück */
export function piecesOf(sport: string, st: any, act: any, thr: FamThr): Piece[] {
  let rows: IvRow[] = [];
  try { rows = st ? actualRows(st, act, sport).rows : act ? rowsFromSegments(detectedSegments(act).segs, sport) : []; } catch (e) { rows = []; }
  const out: Piece[] = rows.map(r => ({ sec: num(r.sec), m: num(r.m), zone: pieceZone(sport, r, thr), paceSec: paceToSec(r.pace), hr: num(r.hr), power: num(r.power), pace100: paceToSec(r.pace100) }));
  if (!out.length && act && Array.isArray(act.laps) && act.laps.length >= 2 && sport !== 'swim') {
    // Auto-Runden (z. B. jeder Kilometer): zusammenhängende Runden ab Zone 3 zu einem Stück
    let cur: Piece | null = null; const blocks: Piece[] = [];
    for (const l of act.laps) {
      const r: IvRow = { sec: l.sec, m: l.m, hr: l.avgHr, ...(sport === 'run' && l.speed ? { pace: `${Math.floor(1000 / l.speed / 60)}:${String(Math.round(1000 / l.speed % 60)).padStart(2, '0')}` } : {}), ...(l.power ? { power: l.power } : {}) } as any;
      const z = pieceZone(sport, r, thr);
      if (z >= 3 && l.sec >= 60) {
        if (cur) { const s = (cur.sec || 0) + l.sec; cur = { ...cur, zone: Math.min(cur.zone, z), hr: cur.hr && l.avgHr ? Math.round((cur.hr * (cur.sec || 0) + l.avgHr * l.sec) / s) : cur.hr, m: (cur.m || 0) + (l.m || 0), sec: s, paceSec: sport === 'run' && cur.m != null && l.m ? Math.round(s / (((cur.m || 0) + l.m) / 1000)) : null }; }
        else cur = { sec: l.sec, m: l.m ?? null, zone: z, hr: l.avgHr ?? null, power: l.power ?? null, paceSec: sport === 'run' && l.m ? Math.round(l.sec / (l.m / 1000)) : null, pace100: null };
      } else if (cur) { blocks.push(cur); cur = null; }
    }
    if (cur) blocks.push(cur);
    return blocks.filter(b => (b.sec || 0) >= 180);
  }
  return out;
}

/* ---------- Bewertung einer Einheit für eine Familie ---------- */
export interface FamEffort { fam: Fam; date: string; work: number; reps: number; longest: number; paceSec: number | null; hr: number | null; power: number | null;
  /** geschafft (steigern), knapp (wiederholen), nicht geschafft (zurück) */ verdict: 'up' | 'stay' | 'fail'; why: string;
  /** geplant als Einheit dieser Familie (sonst Extra-Einheit oder anders gelaufen) */ planned: boolean; title: string; step: number;
  /** geplante Stufe (nur bei geplanten Einheiten der Familie) */ tried: number | null }
const sizeOf = (p: Piece, swim: boolean) => swim ? (p.m || 0) : (p.sec || 0) / 60;
/** Zeit bzw. Strecke einer Familie in einem Bauplan (Hauptteil ab der Zone der Familie) */
export function workOfSpec(spec: W.Spec | null | undefined, f: Fam, raceZone = 3): number {
  if (!spec || !Array.isArray(spec.steps)) return 0;
  const z = famZone(f, raceZone), swim = sportOf(f) === 'swim';
  return spec.steps.filter(s => s.part === 'main' && (s.zone || 0) >= z).reduce((a, s) => a + (s.reps || 1) * (swim ? (s.m || 0) : (s.min || 0)), 0);
}
export function effortOf(f: Fam, date: string, pieces: Piece[], o: { plannedWork?: number | null; rpe?: number | null; title?: string; raceZone?: number } = {}): FamEffort | null {
  const swim = sportOf(f) === 'swim';
  const z = famZone(f, o.raceZone ?? 3);
  // Stücke der Familie: ab ihrer Zone; härtere Stücke zählen mit (wer an der Schwelle läuft, schafft auch „zügig“), VO2max-Stücke unter 3 min nicht als Schwelle
  const ps = pieces.filter(p => p.zone >= z && sizeOf(p, swim) >= MIN_PIECE[f] && !(f !== 'run.vo2' && f !== 'bike.vo2' && f !== 'swim.fast' && p.zone === 5 && !swim && sizeOf(p, swim) < 3));
  if (!ps.length) return null;
  const work = Math.round(ps.reduce((a, p) => a + sizeOf(p, swim), 0) * 10) / 10;
  const longest = Math.round(Math.max(...ps.map(p => sizeOf(p, swim))) * 10) / 10;
  const wsum = ps.reduce((a, p) => a + (p.sec || 0), 0) || 1;
  const avg = (k: 'paceSec' | 'hr' | 'power' | 'pace100') => { const xs = ps.filter(p => p[k] != null); if (!xs.length) return null; const s = xs.reduce((a, p) => a + (p.sec || 1), 0); return Math.round(xs.reduce((a, p) => a + (p[k] as number) * (p.sec || 1), 0) / s); };
  void wsum;
  // Leistungsabfall erstes → letztes Stück (Tempo bzw. Watt) in %
  const perf = (p: Piece) => p.paceSec ? 1000 / p.paceSec : p.pace100 ? 100 / p.pace100 : p.power || null;
  const a = perf(ps[0]), b = perf(ps[ps.length - 1]);
  // Abfall nur bei Stücken, deren Tempo aussagekräftig ist (Schwimmen ab 100 m; 25-m-Stücke schwanken mit Start und Wende)
  const fade = ps.length >= 2 && a && b && (!swim || Math.min(...ps.map(p => p.m || 0)) >= 100) ? (a - b) / a * 100 : null;
  const rpe = o.rpe ?? null;
  const pw = o.plannedWork ?? null;
  let verdict: FamEffort['verdict'] = 'up', why = '';
  if (pw && work < pw * 0.75) { verdict = 'fail'; why = `nur ${fmtWork(f, work)} von ${fmtWork(f, pw)} im Zielbereich`; }
  else if (fade != null && fade >= 8) { verdict = 'fail'; why = `im letzten Stück ${Math.round(fade)} % langsamer als im ersten`; }
  else if (rpe != null && rpe >= 9) { verdict = 'fail'; why = `Anstrengung ${rpe} von 10`; }
  else if (pw && work < pw * 0.9) { verdict = 'stay'; why = `${fmtWork(f, work)} von ${fmtWork(f, pw)} im Zielbereich`; }
  else if (fade != null && fade >= 5) { verdict = 'stay'; why = `Abfall vom ersten zum letzten Stück ${Math.round(fade)} %`; }
  else if (rpe != null && rpe > 7) { verdict = 'stay'; why = `Anstrengung ${rpe} von 10`; }
  else why = `${fmtWork(f, work)} im Zielbereich${ps.length > 1 ? ` in ${ps.length} Stücken` : ' am Stück'}`;
  return { fam: f, date, work, reps: ps.length, longest, paceSec: avg('paceSec') ?? avg('pace100'), hr: avg('hr'), power: avg('power'), verdict, why, planned: pw != null, title: o.title || '', step: stepForWork(f, work), tried: pw ? Math.max(0, stepForWork(f, pw)) : null };
}
export const fmtWork = (f: Fam, w: number) => sportOf(f) === 'swim' ? `${Math.round(w)} m` : `${Math.round(w)} min`;

/* ---------- Stand je Familie ---------- */
export interface FamStand { fam: Fam;
  /** bewiesene Stufe (beste geschaffte der letzten 6 Wochen) und letzte Einheit */ best: number; last: FamEffort; bestEffort: FamEffort;
  /** Stufe der nächsten Einheit und Grund */ next: number; nextWhy: string; action: 'up' | 'stay' | 'down' | 'top';
  /** Zeit (Schwimmen Meter) der nächsten Einheit im Zielbereich */ nextWork: number; /** höchste Stufe (Grenzen je Familie und Ziel) */ cap: number }
export interface StandInput {
  /** erledigte Einheiten: Datum, Sportart, Plan-Einheit (spec mit lib), Eintrag (st) und Aufzeichnung */
  done: { date: string; sport: string; spec?: W.Spec | null; st?: any; act?: any; title?: string }[];
  thr: FamThr; today: string;
  /** krank in den letzten 14 Tagen, Ampel rot, Pause in der Sportart (Tage) */ ill?: boolean; red?: boolean; gapDays?: Partial<Record<'run' | 'bike' | 'swim', number | null>>;
  goal?: string | null; weekRunMin?: number | null; raceZone?: number;
}
const addDays = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
/** alle Bewertungen je Familie (älteste zuerst), aus geplanten und Extra-Einheiten */
export function familyEfforts(inp: StandInput): Record<string, FamEffort[]> {
  const out: Record<string, FamEffort[]> = {};
  const from = addDays(inp.today, -42);
  for (const d of [...inp.done].sort((x, y) => x.date.localeCompare(y.date))) {
    if (d.date < from || d.date > inp.today || !['run', 'bike', 'swim'].includes(d.sport)) continue;
    // Tests und Wettkämpfe sind Messungen bis zum Anschlag, keine Serien einer Familie (die Schwelle nimmt sie auf)
    if (d.spec && ((d.spec as any).kind === 'test' || (d.spec as any).kind === 'race')) continue;
    if (/test\b|wettkampf|\brennen\b/i.test(d.title || '')) continue;
    const pieces = piecesOf(d.sport, d.st || null, d.act || null, inp.thr);
    if (!pieces.length) continue;
    const plannedFam = famOf(d.spec && (d.spec as any).lib && (d.spec as any).lib.key);
    const rpe = num(d.st && d.st.rpe);
    for (const f of FAMILIES.filter(x => sportOf(x) === d.sport)) {
      const own = plannedFam === f;
      const e = effortOf(f, d.date, pieces, { plannedWork: own ? workOfSpec(d.spec, f, inp.raceZone) || null : null, rpe, title: d.title, raceZone: inp.raceZone });
      if (e) (out[f] = out[f] || []).push(e);
    }
  }
  return out;
}
/** Stand und nächste Stufe je Familie */
export function familyStands(inp: StandInput): Partial<Record<Fam, FamStand>> {
  const all = familyEfforts(inp);
  const res: Partial<Record<Fam, FamStand>> = {};
  for (const f of Object.keys(all) as Fam[]) {
    const list = all[f]; const last = list[list.length - 1];
    const ok = list.filter(e => e.verdict !== 'fail');
    const bestEffort = ok.length ? ok.reduce((a, e) => e.step > a.step || (e.step === a.step && e.date > a.date) ? e : a) : last;
    const best = Math.max(0, bestEffort.step);
    const cap = famCap(f, inp.goal, { weekRunMin: inp.weekRunMin, proven: best });
    let next: number, action: FamStand['action'], why: string;
    const gap = (inp.gapDays || {})[sportOf(f)] ?? null;
    if (gap != null && gap >= 21) { const down = gap >= 42 ? 2 : 1; next = Math.max(0, best - down); action = 'down'; why = `${Math.floor(gap / 7)} Wochen Pause: ${down === 2 ? 'zwei Stufen' : 'eine Stufe'} zurück`; }
    else if (inp.ill) { next = Math.max(0, best - 1); action = 'down'; why = 'nach Krankheit eine Stufe zurück'; }
    else if (inp.red) { next = Math.max(0, best - 1); action = 'down'; why = 'sehr müde (Ampel rot): eine Stufe leichter'; }
    // Auftrag 57 (Simulation, Fehlerart S8): über Steigern und Wiederholen entscheiden nur Einheiten auf Höhe des Stands (versucht oder geschafft
    // ≥ bewiesene Stufe). Eine leichtere Einheit (Erholungswoche, wegen der Wochengrenze gekürzt, Einheit einer anderen Familie, Extra) mit
    // Anstrengung 8 zog den Stand sonst auf ihre Stufe herunter (6 → 2 „wiederholen“); nicht geschafft heißt höchstens eine Stufe unter den Stand
    else if (last.verdict === 'fail') { const t = last.tried ?? Math.max(0, last.step); next = Math.max(0, Math.max(t, best) - 1); action = 'down'; why = `letzte Einheit nicht geschafft (${last.why}): eine Stufe zurück`; }
    else {
      // „geschafft“ zählt nur mit erreichter Stufe ≥ Stand (90 % einer leichteren Vorgabe sind kein Beweis); „knapp“ zählt, wenn auf Höhe des Stands versucht
      const rel = [...list].reverse().find(e => (e.verdict === 'up' && e.step >= best) || (e.verdict === 'stay' && (e.tried ?? e.step) >= best)) || bestEffort;
      if (rel.verdict === 'stay') { next = Math.max(best, rel.tried ?? Math.max(rel.step, 0)); action = 'stay'; why = `knapp (${rel.why}): wiederholen`; }
      else if (rel.step >= best) { next = best + 1; action = 'up'; why = `geschafft (${rel.why}): eine Stufe weiter`; }
      else { next = best; action = 'stay'; why = `Stand aus ${dmy(bestEffort.date)} (${fmtWork(f, bestEffort.work)} im Zielbereich)`; }
    }
    if (next > cap) { next = cap; action = action === 'up' ? 'top' : action; if (action === 'top') why = `Zeit im Zielbereich ist oben (${fmtWork(f, FAM_STEPS[f][cap])}): als Nächstes steigt das Tempo, sobald die Schwelle schneller wird`; }
    next = Math.max(0, Math.min(next, FAM_STEPS[f].length - 1));
    res[f] = { fam: f, best, last, bestEffort, next, nextWhy: why, action, nextWork: FAM_STEPS[f][next], cap: Math.max(cap, next) };
  }
  return res;
}
const dmy = (d: string) => `${+d.slice(8, 10)}.${+d.slice(5, 7)}.`;

/* ---------- Stufe einer Form zu einer Zeit im Zielbereich ---------- */
/** Bauplan einer Form und Stufe – die Aufrufer geben den Baumeister (workoutbuild), damit diese Datei ohne Kreis-Import bleibt */
export type SpecAt = (key: string, stage: number) => W.Spec | null;
/** Stufe einer Form, deren Zeit im Zielbereich am besten zur Ziel-Zeit passt (nicht mehr als 5 % darüber); bei gleicher Zeit die
 *  längeren Stücke (Form variiert: 3×8 → 3×10 → 2×15 → 20 am Stück). avoid: diese Stufe nur, wenn keine andere passt (Abwechslung). */
export function stageForWork(key: string, target: number, at: SpecAt, o: { raceZone?: number; avoid?: number | null } = {}): number | null {
  const f = famOf(key); const d = LIB[key]; if (!f || !d) return null;
  let best: { st: number; w: number } | null = null; const fits: { st: number; w: number }[] = [];
  for (let st = 0; st < d.stages.length; st++) {
    const sp = at(key, st); if (!sp) continue;
    const w = workOfSpec(sp, f, o.raceZone);
    if (!w || w > target * 1.05 + 0.01) continue;
    fits.push({ st, w });
    if (!best || w > best.w + 0.01 || (Math.abs(w - best.w) <= 0.01 && st !== o.avoid && (best.st === o.avoid || st > best.st))) best = { st, w };
  }
  // Abwechslung mit Maß: dieselbe Stufe wie beim letzten Mal nur, wenn keine andere Form mit fast gleicher Zeit (ab 90 %) passt
  if (best && best.st === o.avoid) { const alt = fits.filter(x => x.st !== o.avoid && x.w >= best!.w * 0.9).sort((a, b) => b.w - a.w)[0]; if (alt) best = alt; }
  if (!best) { // auch die kleinste Stufe ist größer als das Ziel: die kleinste
    for (let st = 0; st < d.stages.length; st++) { const sp = at(key, st); if (sp && workOfSpec(sp, f, o.raceZone)) return st; }
    return null;
  }
  return best.st;
}

/* ---------- Texte in der Einheit ---------- */
/** „Letztes Mal: 5 km am Stück in 5:36/km.“ */
export function lastLine(e: FamEffort): string {
  const f = e.fam, sp = sportOf(f);
  const size = sp === 'swim' ? `${Math.round(e.work)} m` : e.reps > 1 ? `${e.reps} Stücke, zusammen ${Math.round(e.work)} min` : `${Math.round(e.work)} min am Stück`;
  const pace = sp === 'run' && e.paceSec ? ` in ${mmss(e.paceSec)}/km` : sp === 'bike' && e.power ? ` mit ${e.power} W` : sp === 'swim' && e.paceSec ? ` in ${mmss(e.paceSec)}/100 m` : '';
  return `Letztes Mal (${dmy(e.date)}): ${size}${pace}${e.hr ? `, Puls ${e.hr}` : ''}.`;
}

/* Auftrag 57 (Punkt 2): Wurde der Hauptteil einer geplanten Schlüsseleinheit wirklich gemacht? Aus Runden, Abschnitten und eigenen Einträgen
   (dieselben Stücke wie der Stand). Nicht gemacht = keine Stücke im Zielbereich oder weniger als die Hälfte der geplanten Zeit (Meter):
   die Einheit gilt als „erledigt, aber locker“, die Familie steigt nicht. Ohne Messwerte (kein Eintrag, keine Runden) gibt es kein Urteil. */
export interface KeyCheck { fam: Fam; planned: number; effort: FamEffort | null; easy: boolean; measured: boolean; next: string | null }
export function keyCheck(d: { date: string; sport: string; spec?: W.Spec | null; st?: any; act?: any; title?: string }, thr: FamThr, o: { raceZone?: number; key?: string | null } = {}): KeyCheck | null {
  const f = famOf(o.key ?? (d.spec && (d.spec as any).lib && (d.spec as any).lib.key));
  if (!f || sportOf(f) !== d.sport || !d.spec) return null;
  if ((d.spec as any).kind === 'test' || (d.spec as any).kind === 'race') return null;
  const pw = workOfSpec(d.spec, f, o.raceZone) || 0;
  if (!pw) return null;
  const pieces = piecesOf(d.sport, d.st || null, d.act || null, thr);
  const measured = pieces.length > 0 || !!(d.act && (d.act.min || d.act.km));
  const e = pieces.length ? effortOf(f, d.date, pieces, { plannedWork: pw, rpe: num(d.st && d.st.rpe), title: d.title, raceZone: o.raceZone }) : null;
  const easy = measured && (!e || e.work < pw * 0.5);
  let next: string | null = null;
  if (easy) next = null;
  else if (e && e.verdict === 'up') { const st = FAM_STEPS[f]; const i = Math.max(e.step, e.tried ?? -1); next = i + 1 < st.length ? `Nächstes Mal etwas mehr: rund ${fmtWork(f, st[i + 1])} im Zielbereich (${e.why}).` : `Nächstes Mal gleich lang, die Zeit im Zielbereich ist oben (${e.why}).`; }
  else if (e && e.verdict === 'stay') next = `Nächstes Mal wiederholen (${e.why}).`;
  else if (e && e.verdict === 'fail') next = `Nächstes Mal etwas weniger (${e.why}).`;
  return { fam: f, planned: pw, effort: e, easy, measured, next };
}
