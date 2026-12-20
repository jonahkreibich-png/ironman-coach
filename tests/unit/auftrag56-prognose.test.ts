/* Auftrag 56 (4): Prognosen je Zieltyp gegen unabhängige Referenzen (tests/helpers/prog-ref.ts) und Prüfer der einheitlichen Anzeige
   (shared/progview.ts: Zahlen endlich und im Bereich, Basis je Sportart, keine Widersprüche, Texte sauber). Tabelle: scripts/prognose-abgleich.ts */
import { describe, test, expect } from 'vitest';
import { allRefRows, CASES } from '../helpers/prog-ref';
import { prognosis, thrSpeedForVdot } from '../../shared/prognosis';
import { progView, progIssues } from '../../shared/progview';
import type { Estimates } from '../../shared/scores';

const est = (o: Partial<Estimates> = {}): Estimates => ({ runThrSpeed: null, runEff: null, bikeThrKmh: null, ftp: null, swimCss: null, nRun: 20, nBike: 20, nSwim: 20, runManual: 0, bikeManual: 0, swimManual: 0, ...o });
const TODAY = '2026-12-20';
const add = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

describe('Auftrag 56: Prognose gegen unabhängige Referenzen', () => {
  const rows = allRefRows();
  test(`alle ${CASES.length} Fälle: Gesamtzeit im Referenzbereich und höchstens 3 % von der Mitte`, () => {
    const tot = rows.filter(r => r.leg === 'Gesamt');
    expect(tot).toHaveLength(CASES.length);
    for (const r of tot) { expect(r.inRange, `${r.id}: ${Math.round(r.app)} nicht in ${Math.round(r.lo)}–${Math.round(r.hi)}`).toBe(true); expect(Math.abs(r.dev), r.id).toBeLessThanOrEqual(0.03); }
  });
  test('jeder Teil (Schwimmen, Rad, Laufen, Wechsel) im Referenzbereich', () => {
    for (const r of rows.filter(x => x.leg !== 'Gesamt')) expect(r.inRange, `${r.id} ${r.leg}: ${Math.round(r.app)} nicht in ${Math.round(r.lo)}–${Math.round(r.hi)}`).toBe(true);
  });
});

describe('Auftrag 56: einheitliche Anzeige und Prüfer', () => {
  const LV = [{ v: 32, kmh: 25, css: 160, ftp: null }, { v: 45, kmh: 31, css: 115, ftp: 220 }, { v: 60, kmh: 37, css: 85, ftp: 300 }];
  const TYPES = ['run_5k', 'run_10k', 'run_half', 'run_marathon', 'tri_supersprint', 'tri_sprint', 'tri_olympic', 'tri_middle', 'tri_long', 'duathlon', 'aquathlon', 'bike_event', 'swim_goal'];
  const all: { g: any; p: any }[] = [];
  for (const type of TYPES) for (const lv of LV) for (const days of [null, 60, 200, 600]) for (const wish of [null, 0.9, 1.1]) for (const basis of ['test', 'hard', 'easy'] as const) {
    const g: any = { id: 'g', type, name: type, date: days == null ? null : add(TODAY, days), priority: 'A' };
    const rb = basis === 'test' ? { testLast: { date: add(TODAY, -20), title: 'Lauftest' }, hardN: 2, hardLast: null } : basis === 'hard' ? { testLast: null, hardN: 3, hardLast: { date: add(TODAY, -5), title: 'Tempolauf', kind: 'effort' } } : { testLast: null, hardN: 0, hardLast: null };
    const p = prognosis(g, est({ runThrSpeed: thrSpeedForVdot(lv.v), bikeThrKmh: lv.kmh, ftp: lv.ftp, swimCss: lv.css, runLongMin: 120, bikeLongMin: 200, swimContM: 1500, swimCanCrawl: true, runBasis: rb as any, bikeMainKind: lv.ftp ? 'road' : 'gravel' /* A56 E7: Gravel ohne Watt */, nRun: basis === 'easy' ? 4 : 12 }),
      { today: TODAY, profile: { sports: ['swim', 'bike', 'run'], weightKg: 72, experienceYears: 2, skills: { swimCrawl: 'yes', swimCrawlM: 1500 } } as any });
    if (wish && p.total) g.targetTimeSec = Math.round((p.race ? p.race.total : p.total).best * wish);
    all.push({ g, p });
  }
  test(`Prüfer: ${TYPES.length} Zieltypen × 3 Niveaus × 4 Abstände × 3 Wunschzeiten × 3 Grundlagen ohne Befund`, () => {
    expect(all.length).toBe(TYPES.length * 3 * 4 * 3 * 3);
    const bad = all.map(({ g, p }) => ({ k: `${g.type} ${g.date} ${g.targetTimeSec || ''}`, i: progIssues(g, p) })).filter(x => x.i.length);
    expect(bad.slice(0, 5)).toEqual([]);
  });
  test('Anzeige: „2:00 · 1:57–2:04“, „Ziel 1:50 · noch 10 min“, 1–2 Punkte „Was bringt am meisten“, Sicherheit mit Grund', () => {
    const { g, p } = all.find(x => x.g.type === 'run_half' && x.g.date && x.g.targetTimeSec && x.g.targetTimeSec < (x.p.race || x.p).total.best - 120)!;
    const v = progView(g, p)!;
    expect(v.main).toMatch(/^\d:\d\d$/); expect(v.range).toMatch(/^\d:\d\d–\d:\d\d$/);
    expect(v.goalLine).toMatch(/^Ziel \d:\d\d · noch \d+ min$/);
    expect(v.gains.length).toBeGreaterThanOrEqual(1); expect(v.gains.length).toBeLessThanOrEqual(2);
    expect(['hoch', 'mittel', 'gering']).toContain(v.conf); expect(v.confWhy.length).toBeGreaterThan(5);
    const far = all.find(x => x.g.type === 'tri_long' && x.g.date === add(TODAY, 600))!;
    const fv = progView(far.g, far.p)!;
    expect(fv.main).toMatch(/^≈ \d+:\d\d$/); expect(fv.range).toMatch(/^ca\. /); expect(fv.conf).toBe('gering');
    for (const { g: gg, p: pp } of all.filter(x => x.g.type.startsWith('tri_'))) expect(progView(gg, pp)!.basis.map(b => b.split(':')[0])).toEqual(['Schwimmen', 'Rad', 'Laufen']);
  });
  test('Schwimmer ohne Kraul-Strecke bekommen trotzdem einen Hebel (vorher leer)', () => {
    const p = prognosis({ id: 's', type: 'swim_goal', name: 'Schwimmen', date: add(TODAY, 200), priority: 'A' } as any, est({ swimCss: 194, swimContM: 400, swimCanCrawl: true, nSwim: 5 }), { today: TODAY, profile: { sports: ['swim'], skills: { swimCrawl: 'yes', swimCrawlM: 400 } } as any });
    expect(p.gains!.length).toBeGreaterThanOrEqual(1);
  });
  test('Gegenprobe: kaputte Prognosen findet der Prüfer', () => {
    const { g, p } = all.find(x => x.g.type === 'tri_olympic' && x.g.date && x.g.targetTimeSec)!;
    const c = (f: (q: any) => void) => { const q = JSON.parse(JSON.stringify(p)); f(q); return progIssues(g, q); };
    expect(c(q => { q.race.total.best = NaN; })).not.toEqual([]);
    expect(c(q => { q.race.total.best = q.race.total.high + 600; })).not.toEqual([]);
    expect(c(q => { q.basis = q.basis.filter((b: string) => !b.startsWith('Rad')); })).toContain('Basis-Zeile fehlt: Rad');
    expect(c(q => { q.race.confidence = 'hoch'; q.basis[2] = 'Laufen: Schwelle 5:24/km, aus lockeren Läufen hochgerechnet (nicht gemessen).'; })).toContain('Sicherheit „hoch“, aber Basis nur geschätzt');
    expect(c(q => { q.gains = ['a.', 'b.', 'c.']; })).toContain('mehr als 2 Punkte unter „Was bringt am meisten“');
    // E7: gleicher Name, zwei Werte (Basis Rennrad-Tempo, Annahmen Gravel-Tempo – echter Fund in der Referenz v01)
    expect(c(q => { q.basis = q.basis.map((b: string) => b.startsWith('Rad') ? 'Rad: Schwellen-Tempo 22,5 km/h, aus 13 Ausfahrten der letzten 6 Wochen.' : b); q.assumptions = ['Rad ohne Watt: Schwellen-Tempo 20,2 km/h (Gravel, flach).']; }))
      .toContain('Widerspruch: Schwellen-Tempo 22,5 und 20,2 km/h');
    const v = progView(g, p)!; const bad = { ...v, goalLine: v.goalLine!.replace(/noch .*|.* Luft|fast genau getroffen/, 'noch 5 min') };
    const fast = { ...bad, best: v.target! - 600 };
    expect(progIssues(g, p, fast as any).some(x => /„noch“/.test(x))).toBe(true);
    expect(progIssues(g, p, { ...v, basis: [...v.basis, 'Laufen: Die Stufe 5 Reiz.'] }).some(x => /^Text/.test(x))).toBe(true);
  });
});
