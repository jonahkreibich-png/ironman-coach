/* Auftrag 56 (4): Prognose je Zieltyp gegen unabhängige Referenzen. Die Referenz rechnet NICHT mit dem Code der App, sondern mit
   - Laufen: Daniels-Tabelle (Daniels' Running Formula, 3. Aufl.: T-Tempo und Wettkampfzeiten je VDOT), kürzer als 5 km mit Riegel 1,06,
     Marathon bis 6 % langsamer (Vickers & Vertosick 2016: Freizeitläufer langsamer als aus kürzeren Strecken hochgerechnet);
   - Rad: eigene Physik (Martin et al. 1998: Luft- und Rollwiderstand, Antrieb 97,5 %, Luftdichte 1,225) mit Bereichen für CdA und Crr,
     Renn-Intensität (Anteil der FTP) nach üblichen Faustwerten für Altersklassen-Athleten (Friel, TrainingPeaks);
   - Schwimmen: Renntempo = CSS + Zuschlag je Strecke (Swim Smooth), Freiwasser 1–5 % langsamer;
   - Wechsel: übliche Zeiten von Altersklassen-Athleten mit 1–3 Jahren Erfahrung;
   - Laufen nach dem Rad: übliche Verluste gegenüber dem Lauf allein (gut vorbereitet).
   Jede Referenz hat einen Bereich (lo–hi); verglichen wird mit der Mitte. Gebraucht von tests/unit/auftrag56-prognose.test.ts und
   scripts/prognose-abgleich.ts (Tabelle in ERGEBNIS.md). */
import { prognosis } from '../../shared/prognosis';
import type { Estimates } from '../../shared/scores';

const hms = (s: string) => s.split(':').reduce((a, x) => a * 60 + +x, 0);
/** Daniels: T-Tempo (s/km) und Wettkampfzeiten je VDOT */
export const DANIELS_T: Record<number, number> = { 40: hms('5:06'), 45: hms('4:40'), 50: hms('4:15') };
export const DANIELS_RACE: Record<number, Record<number, number>> = {
  40: { 5: hms('24:08'), 10: hms('50:03'), 21.1: hms('1:50:59'), 42.2: hms('3:49:45') },
  45: { 5: hms('21:50'), 10: hms('45:16'), 21.1: hms('1:40:20'), 42.2: hms('3:28:26') },
  50: { 5: hms('19:57'), 10: hms('41:21'), 21.1: hms('1:31:35'), 42.2: hms('3:10:49') }
};
type R = [number, number];
const IF_REF: Record<string, R> = { tri_supersprint: [0.9, 0.97], tri_sprint: [0.88, 0.95], tri_olympic: [0.83, 0.9], tri_middle: [0.75, 0.82], tri_long: [0.67, 0.75], duathlon: [0.85, 0.92], bike_event: [0.7, 0.8] };
const OFFBIKE_REF: Record<string, R> = { tri_supersprint: [0.02, 0.06], tri_sprint: [0.03, 0.07], tri_olympic: [0.04, 0.09], tri_middle: [0.07, 0.13], tri_long: [0.12, 0.25], duathlon: [0.03, 0.08] };
const TRANS_REF: Record<string, R> = { tri_supersprint: [120, 210], tri_sprint: [150, 240], tri_olympic: [180, 300], tri_middle: [300, 480], tri_long: [480, 780], duathlon: [100, 180], aquathlon: [60, 150] };
const swimAddRef = (km: number): R => km <= 0.75 ? [0, 3] : km <= 1 ? [1, 4] : km <= 1.5 ? [2, 5] : km <= 2 ? [3, 7] : [5, 10];
const OPEN_REF: R = [1.01, 1.05];
const CDA_REF: R = [0.29, 0.34], CRR_REF: R = [0.004, 0.005];

/** Rad-Physik (eigene Rechnung): Geschwindigkeit (m/s) für Leistung P auf flacher Strecke */
function vAt(P: number, mass: number, cda: number, crr: number): number {
  let v = 10;
  for (let i = 0; i < 60; i++) { const f = crr * mass * 9.81 * v + 0.5 * 1.225 * cda * v ** 3 - P * 0.975; const d = crr * mass * 9.81 + 1.5 * 1.225 * cda * v * v; v -= f / d; }
  return v;
}
const runRef = (vd: number, km: number): number => { const t = DANIELS_RACE[vd]; return t[km] ?? (km < 5 ? t[5] * Math.pow(km / 5, 1.06) : t[10] * Math.pow(km / 10, 1.06)); };

export interface Athlete { vdot: 40 | 45 | 50; ftp: number | null; kmh?: number; css: number; kg: number }
export interface RefRow { id: string; label: string; leg: string; app: number; ref: number; lo: number; hi: number; dev: number; inRange: boolean }
export const ATHLETES: Record<string, Athlete> = { A: { vdot: 40, ftp: 180, css: 125, kg: 78 }, B: { vdot: 45, ftp: 220, css: 110, kg: 72 }, C: { vdot: 50, ftp: 260, css: 95, kg: 70 }, N: { vdot: 45, ftp: null, kmh: 30, css: 110, kg: 72 } };
const NAME: Record<string, string> = { run_5k: '5 km', run_10k: '10 km', run_half: 'Halbmarathon', run_marathon: 'Marathon', tri_supersprint: 'Supersprint', tri_sprint: 'Sprint', tri_olympic: 'Olympisch', tri_middle: 'Mitteldistanz', tri_long: 'Langdistanz', duathlon: 'Duathlon', aquathlon: 'Aquathlon', bike_event: 'Radrennen 100 km', swim_goal: 'Schwimmen 1,5 km' };
export const CASES: [string, keyof typeof ATHLETES][] = [
  ['run_5k', 'A'], ['run_10k', 'A'], ['run_half', 'A'], ['run_marathon', 'A'], ['run_5k', 'C'], ['run_10k', 'C'], ['run_half', 'C'], ['run_marathon', 'C'],
  ['tri_supersprint', 'B'], ['tri_sprint', 'B'], ['tri_olympic', 'B'], ['tri_middle', 'B'], ['tri_long', 'B'], ['tri_olympic', 'N'], ['tri_middle', 'C'],
  ['duathlon', 'B'], ['aquathlon', 'B'], ['bike_event', 'B'], ['swim_goal', 'B']
];
const TODAY = '2026-12-20';

export function refRows(type: string, who: keyof typeof ATHLETES): RefRow[] {
  const a = ATHLETES[who];
  const est: Estimates = { runThrSpeed: 1000 / DANIELS_T[a.vdot], runEff: null, bikeThrKmh: a.kmh ?? null, ftp: a.ftp, swimCss: a.css, nRun: 20, nBike: 20, nSwim: 20, runManual: 0, bikeManual: 0, swimManual: 0,
    runLongMin: 160, runDec: 3, bikeLongMin: 330, swimContM: 4000, swimCanCrawl: true } as any;
  const profile: any = { sports: ['swim', 'bike', 'run'], weightKg: a.kg, experienceYears: 2, bikes: ['road'], skills: { swimCrawl: 'yes', swimCrawlM: 4000 } };
  const p = prognosis({ id: 'g', type, name: NAME[type], date: null, priority: 'A' } as any, est, { today: TODAY, profile, plan: { bricksDone: 4 } });
  const id = `${NAME[type]} (${who})`;
  const legs: { sport: string; km: number }[] = (({ run_5k: [['run', 5]], run_10k: [['run', 10]], run_half: [['run', 21.1]], run_marathon: [['run', 42.2]], tri_supersprint: [['swim', 0.4], ['bike', 10], ['run', 2.5]], tri_sprint: [['swim', 0.75], ['bike', 20], ['run', 5]], tri_olympic: [['swim', 1.5], ['bike', 40], ['run', 10]], tri_middle: [['swim', 1.9], ['bike', 90], ['run', 21.1]], tri_long: [['swim', 3.8], ['bike', 180], ['run', 42.2]], duathlon: [['run', 5], ['bike', 20], ['run', 2.5]], aquathlon: [['swim', 1], ['run', 5]], bike_event: [['bike', 100]], swim_goal: [['swim', 1.5]] } as any)[type] as [string, number][]).map(([sport, km]) => ({ sport, km }));
  const tri = type.startsWith('tri_') || type === 'duathlon' || type === 'aquathlon';
  const mass = a.kg + 8.5;
  const rows: RefRow[] = [];
  const appParts = (p.parts || []).filter(x => x.sport !== 'trans');
  let bikeSeen = false;
  legs.forEach((l, i) => {
    let lo = 0, hi = 0;
    if (l.sport === 'run') {
      const open = runRef(a.vdot, l.km);
      const off = bikeSeen ? OFFBIKE_REF[type] || [0, 0] : type === 'duathlon' ? [0, 0.03] as R : type === 'aquathlon' ? [0, 0.03] as R : [0, 0] as R;
      lo = open * (1 + off[0]) * (l.km > 10 && !bikeSeen ? 0.99 : 1); hi = open * (1 + off[1]) * (l.km > 10 && !bikeSeen ? 1.02 : 1);
      // allein: Daniels ±2 %; Marathon bis +6 % (Freizeitläufer verlieren auf den letzten 10 km mehr als die Tabelle annimmt, Vickers & Vertosick 2016)
      if (!bikeSeen && !tri) { lo = open * 0.98; hi = open * (l.km >= 40 ? 1.06 : 1.02); }
    } else if (l.sport === 'bike') {
      bikeSeen = true;
      const f = IF_REF[type] || [0.7, 0.8];
      if (a.ftp) { lo = l.km * 1000 / vAt(a.ftp * f[1], mass, CDA_REF[0], CRR_REF[0]); hi = l.km * 1000 / vAt(a.ftp * f[0], mass, CDA_REF[1], CRR_REF[1]); }
      else { const v = a.kmh! / 3.6; lo = l.km * 1000 / (v * Math.cbrt(f[1]) * 1.05); hi = l.km * 1000 / (v * Math.cbrt(f[0]) * 1.0); }
    } else {
      const add = swimAddRef(l.km); const open = tri ? OPEN_REF : [1, 1] as R;
      lo = (a.css + add[0]) * l.km * 10 * open[0]; hi = (a.css + add[1]) * l.km * 10 * open[1];
    }
    const app = appParts[i] ? appParts[i].best : NaN; const ref = (lo + hi) / 2;
    rows.push({ id, label: NAME[type], leg: ({ run: 'Laufen', bike: 'Rad', swim: 'Schwimmen' } as any)[l.sport] + (legs.filter(x => x.sport === l.sport).length > 1 ? ` ${String(l.km).replace('.', ',')} km` : ''), app, ref, lo, hi, dev: app / ref - 1, inRange: app >= lo && app <= hi });
  });
  const tr = TRANS_REF[type];
  if (tr) { const app = (p.parts || []).find(x => x.sport === 'trans'); rows.push({ id, label: NAME[type], leg: 'Wechsel', app: app ? app.best : NaN, ref: (tr[0] + tr[1]) / 2, lo: tr[0], hi: tr[1], dev: (app ? app.best : NaN) / ((tr[0] + tr[1]) / 2) - 1, inRange: !!app && app.best >= tr[0] && app.best <= tr[1] }); }
  const lo = rows.reduce((s, r) => s + r.lo, 0), hi = rows.reduce((s, r) => s + r.hi, 0), ref = rows.reduce((s, r) => s + r.ref, 0);
  const app = p.total ? p.total.best : NaN;
  rows.push({ id, label: NAME[type], leg: 'Gesamt', app, ref, lo, hi, dev: app / ref - 1, inRange: app >= lo && app <= hi });
  return rows;
}
export const allRefRows = (): RefRow[] => CASES.flatMap(([t, w]) => refRows(t, w));
export const fmtT = (s: number) => { if (!Number.isFinite(s)) return '–'; s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
