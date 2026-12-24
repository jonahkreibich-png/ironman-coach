/* Auftrag 51, Test-Prüfer (Mutationstests, Fehlerart M1): Grenzwerte, die die Mutationstests als ungeprüft gefunden haben.
   Je Regel genau der Wert auf der Grenze und knapp daneben – damit ein vertauschtes < / <=, + / - oder && / || auffällt. */
import { describe, it, expect } from 'vitest';
import { readTimeInput, checkField, crossCheck, parseNum, sessionInputSpec, parseInput as parseInputA56 } from '../../shared/validate';
import { wmedian, nextFor } from '../../shared/scores';
import { tripleRead, tripleConflict, tripleSet, IV_T, SEC_T } from '../../shared/triple';
import { lastVo2 } from '../../shared/cardio';
import { swimRaceAdd, wetsuitF, runSourceCheck, planFactsOf, prognosis, thrSpeedForVdot, correctionFromGoals } from '../../shared/prognosis';
import { repIst, doneSummary, buildAblauf, ivRowsFor, fillAsPlanned } from '../../shared/ablauf';
import * as W from '../../shared/workouts';
import { longRunTempoOk, longQWeeks, deficitOrder, phasePlan } from '../../shared/plangen';
import { base as gpBase, goal as gpGoal } from '../helpers/goal-people';

describe('Felder (validate.ts): Grenzen', () => {
  it('leer ist leer, nicht ungültig', () => {
    expect(parseNum('')).toBeNull(); expect(parseNum(null)).toBeNull(); expect(parseNum(' 7,5 ')).toBe(7.5);
    expect(Number.isNaN(parseNum('7a') as number)).toBe(true);
  });
  it('Zeit genau auf der Grenze gilt, eine Sekunde daneben nicht', () => {
    expect(readTimeInput('530', 'pace', [300, 330])).toEqual({ sec: 330 });
    expect(readTimeInput('530', 'pace', [330, 400])).toEqual({ sec: 330 });
    expect(readTimeInput('531', 'pace', [300, 330]).out).toBe(true);
    expect(readTimeInput('529', 'pace', [330, 400]).out).toBe(true);
  });
  it('Sekunden bis 59, 60 ist keine Uhrzeit', () => {
    expect(readTimeInput('5:59', 'pace').sec).toBe(359);
    expect(readTimeInput('5:60', 'pace').sec).toBeNull();
  });
  it('Dauer „a:bb“: unter 10 Stunden:Minuten, ab 10 Minuten:Sekunden', () => {
    expect(readTimeInput('9:30', 'min').sec).toBe(9 * 3600 + 30 * 60);
    expect(readTimeInput('10:30', 'min').sec).toBe(10 * 60 + 30);
  });
  it('Dauer: 1 Minute ist die kleinste erlaubte', () => {
    expect(checkField('run', 'min', '1').ok).toBe(true);
    expect(checkField('run', 'min', '0').ok).toBe(false);
  });
  it('Laufen: genau 25 km/h ist noch möglich, darüber Rückfrage mit Vorschlag', () => {
    expect(crossCheck('run', { km: '5', min: '12' })).toEqual([]);
    const d = crossCheck('run', { km: '50', min: '12' }); // 250 km/h → 5 km wären genau 25 km/h
    expect(d[0].key).toBe('speed'); expect(d[0].fix).toMatchObject({ key: 'km', value: '5' });
    const e = crossCheck('run', { km: '5', min: '1.2' }); // 0,5 km ist die kleinste vorgeschlagene Strecke
    expect(e[0].fix).toMatchObject({ key: 'km', value: '0.5' });
    const g = crossCheck('run', { km: '4', min: '1' }); // 0,4 km zu kurz → Dauer × 60 vorschlagen
    expect(g[0].fix).toMatchObject({ key: 'min', value: '60' });
  });
  it('Distanz fast null erst ab 60 min und unter 0,2 km', () => {
    expect(crossCheck('run', { km: '0.19', min: '60' }).map(x => x.key)).toContain('dist0');
    expect(crossCheck('run', { km: '0.2', min: '60' }).map(x => x.key)).not.toContain('dist0');
    expect(crossCheck('run', { km: '0.1', min: '59' }).map(x => x.key)).not.toContain('dist0');
  });
  it('langsamer als Gehen nur beim Laufen, ab 20 min und unter 2,5 km/h', () => {
    expect(crossCheck('run', { km: '0.9', min: '24' }).map(x => x.key)).toContain('slow');
    expect(crossCheck('run', { km: '1', min: '24' }).map(x => x.key)).not.toContain('slow'); // genau 2,5 km/h
    expect(crossCheck('run', { km: '0.5', min: '20' }).map(x => x.key)).toContain('slow');
    expect(crossCheck('run', { km: '0.5', min: '19' }).map(x => x.key)).not.toContain('slow');
    expect(crossCheck('bike', { km: '0.9', min: '24' }).map(x => x.key)).not.toContain('slow');
  });
  it('Schwimmen: 2 m/s ist die Grenze, Vorschlag ab 100 m', () => {
    expect(crossCheck('swim', { meters: '1200', min: '10' })).toEqual([]);
    expect(crossCheck('swim', { meters: '1201', min: '10' })[0].key).toBe('speed');
    expect(crossCheck('swim', { meters: '1200', min: '1' })[0].fix).toMatchObject({ key: 'meters', value: '120' });
    expect(crossCheck('swim', { meters: '100', min: '0.1' })[0].fix).toMatchObject({ key: 'meters', value: '10' });
    expect(crossCheck('swim', { meters: '1000' })).toEqual([]); // ohne Dauer keine Rückfrage
  });
});

describe('Zwei von drei (triple.ts): Grenzen', () => {
  it('null und leer zählen nicht, Kommazahlen schon', () => {
    expect(tripleRead({ km: '0', min: '', pace: '' }, SEC_T.run).d).toBeNull();
    expect(tripleRead({ km: '0,5', min: '', pace: '' }, SEC_T.run).d).toBe(500);
    expect(tripleRead({ km: '-1', min: '', pace: '' }, SEC_T.run).d).toBeNull();
    expect(tripleRead({ km: '', min: '30', pace: '' }, SEC_T.run).t).toBe(1800);
  });
  it('Widerspruch erst über 4 % und über 3 s', () => {
    const run = IV_T.run; // 1000 m in 5:00/km = 300 s
    expect(tripleConflict({ m: 1000, sec: 300, pace: '5:00' }, run)).toBeNull();
    expect(tripleConflict({ m: 1000, sec: 312, pace: '5:00' }, run)).toBeNull(); // genau 4 %
    expect(tripleConflict({ m: 1000, sec: 313, pace: '5:00' }, run)).toMatchObject({ sec: 313, expected: 300, longer: true });
    expect(tripleConflict({ m: 1000, sec: 280, pace: '5:00' }, run)).toMatchObject({ longer: false });
    expect(tripleConflict({ m: 100, sec: 33, pace: '5:00' }, run)).toBeNull(); // 3 s Unterschied
    expect(tripleConflict({ m: 100, sec: 34, pace: '5:00' }, run)).toMatchObject({ expected: 30 });
  });
  it('Schwimmen: Strecke wird auf die Bahnlänge gerundet, mindestens eine Bahn', () => {
    const sw = IV_T.swim;
    expect(tripleSet({ sec: 60, pace100: '2:00', by: { sec: 'u', pace100: 'u' } }, sw, 'pace100', 25).m).toBe(50);
    expect(tripleSet({ sec: 15, pace100: '2:00', by: { sec: 'u', pace100: 'u' } }, sw, 'pace100', 25).m).toBe(25); // 12,5 m → eine Bahn
    expect(tripleSet({ sec: 11, pace100: '2:00', by: { sec: 'u', pace100: 'u' } }, sw, 'pace100', 25).m).toBeUndefined(); // 9 m: unplausibel, nichts rechnen
  });
  // Auftrag 53 (Mutationstest): die Grenzen selbst gelten noch als plausibel, knapp dahinter nicht mehr
  const calc = (row: any, f: any, field: string, key: string) => tripleSet({ ...row, by: Object.fromEntries(Object.keys(row).map(k => [k, 'u'])) }, f, field)[key];
  it('Tempo-Grenzen: Rad 3–80 km/h, Laufen 2:30–20:00 /km, Schwimmen 0:45–10:00 /100 m', () => {
    expect(calc({ m: 1000, sec: 1200 }, IV_T.bike, 'sec', 'speed')).toBe(3);
    expect(calc({ m: 1000, sec: 1201 }, IV_T.bike, 'sec', 'speed')).toBeUndefined();
    expect(calc({ m: 2000, sec: 90 }, IV_T.bike, 'sec', 'speed')).toBe(80);
    expect(calc({ m: 2000, sec: 89 }, IV_T.bike, 'sec', 'speed')).toBeUndefined();
    expect(calc({ m: 1000, sec: 150 }, IV_T.run, 'sec', 'pace')).toBe('2:30');
    expect(calc({ m: 1000, sec: 149 }, IV_T.run, 'sec', 'pace')).toBeUndefined();
    expect(calc({ m: 1000, sec: 1200 }, IV_T.run, 'sec', 'pace')).toBe('20:00');
    expect(calc({ m: 1000, sec: 1201 }, IV_T.run, 'sec', 'pace')).toBeUndefined();
    expect(calc({ m: 100, sec: 45 }, IV_T.swim, 'sec', 'pace100')).toBe('0:45');
    expect(calc({ m: 100, sec: 44 }, IV_T.swim, 'sec', 'pace100')).toBeUndefined();
    expect(calc({ m: 100, sec: 600 }, IV_T.swim, 'sec', 'pace100')).toBe('10:00');
    expect(calc({ m: 100, sec: 601 }, IV_T.swim, 'sec', 'pace100')).toBeUndefined();
  });
  it('Zeit 5 s bis 4 h, Strecke 10 m bis 300 km; Laufstrecke in m auf 10 m gerundet', () => {
    expect(calc({ m: 50, speed: 36 }, IV_T.bike, 'speed', 'sec')).toBe(5);
    expect(calc({ m: 40, speed: 36 }, IV_T.bike, 'speed', 'sec')).toBeUndefined();
    expect(calc({ m: 144000, speed: 36 }, IV_T.bike, 'speed', 'sec')).toBe(14400);
    expect(calc({ m: 144010, speed: 36 }, IV_T.bike, 'speed', 'sec')).toBeUndefined();
    expect(calc({ sec: 1, speed: 36 }, IV_T.bike, 'speed', 'm')).toBe(10);
    expect(calc({ sec: 30000, speed: 36 }, IV_T.bike, 'speed', 'm')).toBe(300000);
    expect(calc({ sec: 30001, speed: 36 }, IV_T.bike, 'speed', 'm')).toBeUndefined();
    expect(calc({ sec: 300, pace: '5:00' }, IV_T.run, 'pace', 'm')).toBe(1000);
    expect(calc({ sec: 301, pace: '5:00' }, IV_T.run, 'pace', 'm')).toBe(1000);
  });
});

describe('Prognose: Zuschläge an den Grenzen', () => {
  it('Schwimm-Zuschlag je Strecke', () => {
    expect([0.75, 0.76, 1.5, 1.51, 2, 2.01].map(swimRaceAdd)).toEqual([3, 5, 5, 7, 7, 10]);
  });
  it('Neopren: schnelle Schwimmer unter 1:50/100 m profitieren weniger', () => {
    expect(wetsuitF(109)).toBe(0.96); expect(wetsuitF(110)).toBe(0.94); expect(wetsuitF(null)).toBe(0.94); expect(wetsuitF(0)).toBe(0.94);
  });
  // Auftrag 53 (Mutationstest)
  it('VO2max der Uhr: nur 10–95 gilt, Komma geht (Auftrag 56: eine Stelle, cardioPoints)', () => {
    const at = (v: any) => lastVo2({ trend: [{ date: '2026-12-01', vo2max: v }] }, [], '2026-12-15');
    expect(at(10)!.v).toBe(10); expect(at(95)!.v).toBe(95); expect(at('52,5')!.v).toBe(52.5);
    expect(at(9.9)).toBeNull(); expect(at(95.1)).toBeNull(); expect(at('')).toBeNull();
    expect(lastVo2({ trend: [] }, [], '2026-12-15')).toBeNull();
  });
  it('Lauf-Quelle: ohne Schwelle (0 oder leer) keine Prüfung', () => {
    expect(runSourceCheck({ thresholds: { thresholdPaceRunSec: 0 } } as any, { runThrSpeed: null } as any, null)).toBeNull();
    expect(runSourceCheck({ thresholds: {} } as any, { runThrSpeed: null } as any, null)).toBeNull();
    expect(runSourceCheck({ thresholds: { thresholdPaceRunSec: 300 } } as any, { runThrSpeed: null } as any, null)!.thrSec).toBe(300);
  });
  it('Plan-Fakten: Koppeltraining nur gezählt, wenn erledigt und in den letzten 12 Wochen', () => {
    const T = '2026-12-15'; const g: any = { date: '2027-03-01' };
    const S = [{ id: 'a', date: '2026-12-10', sport: 'bike', title: 'Koppeltraining', plannedMinutes: 90 }, { id: 'b', date: '2026-12-12', sport: 'run', title: 'Lauf', plannedMinutes: 50 },
      { id: 'c', date: '2026-09-01', sport: 'bike', title: 'Koppeltraining' }, { id: 'd', date: '2027-01-10', sport: 'bike', title: 'Koppeltraining', plannedMinutes: 120 }];
    const f1 = planFactsOf(S, s => s.id !== 'x', {}, g, T, () => false);
    expect(f1.bricksDone).toBe(1); expect(f1.bricksPlanned).toBe(1);
    expect(planFactsOf(S, s => s.id === 'c', {}, g, T, () => false).bricksDone).toBe(0);
    expect(planFactsOf(S, () => true, {}, g, T, () => false).longRidePlanned).toBe(120);
  });
});

describe('Ablauf (ablauf.ts): Ist einer Wiederholung', () => {
  it('Strecke nur, wenn anders als geplant; Pace aus Strecke und Zeit', () => {
    expect(repIst({ m: 100, sec: 100 } as any, { m: 100 } as any, 'swim')).toBe('1:40 · 1:40/100 m');
    expect(repIst({ m: 50, sec: 50 } as any, { m: 100 } as any, 'swim')).toBe('50 m · 0:50 · 1:40/100 m');
    expect(repIst({ m: '100', sec: 90 } as any, null, 'swim')).toBe('100 m · 1:30 · 1:30/100 m');
    expect(repIst({ sec: 90 } as any, { m: 100 } as any, 'swim')).toBe('1:30 · 1:30/100 m');
  });
  it('Laufen nach Strecke: „600 m in 3:06 min“ nur mit dist', () => {
    expect(repIst({ m: 600, sec: 186 } as any, null, 'run', true)).toBe('600 m in 3:06 min · 5:10/km');
    expect(repIst({ sec: 186 } as any, null, 'run')).toBe('3:06 min');
  });
});

describe('Ablauf (ablauf.ts): Grenzen der Zusammenfassung (Auftrag 53)', () => {
  const CTX: any = { css: null, crawl100: 159, breast100: 169, pool: 25, gear: [], runThrSec: 320, lthrRun: 170, lthrBike: 169, bikeKmh: 30, ftp: 250 };
  const THR: any = { runThrSec: 320, lthrRun: 170, lthrBike: 169, ftp: 250 };
  const run = (reps: number, min: number): any => ({ id: 'x', sport: 'run', title: 'Lauf', plannedMinutes: 40, ...W.build({ sport: 'run', kind: 'intervals', ctx: CTX, steps: [{ part: 'warm', min: 15, zone: 1 }, { part: 'main', reps, min, zone: 4, restMin: 2 }, { part: 'cool', min: 10, zone: 1 }] } as any) });
  const st = (intervals: any[], extra: any = {}) => ({ completed: true, metrics: { min: '40', intervals, ...extra }, metricsSrc: { intervals: 'manual', sections: 'manual' }, metricsManual: { intervals: true } });
  const rows = (secs: number[]) => secs.map((sec, i) => ({ ti: i, set: 1, full: true, sec }));
  it('Laufen nach Zeit mit gemessener Strecke: keine „… in …“-Schreibweise ohne dist', () => {
    expect(repIst({ m: 577, sec: 180 } as any, { sec: 180 } as any, 'run')).toBe('577 m · 5:12/km');
  });
  it('mehr/weniger erst ab 2 % (genau 98 % ist noch „wie geplant“)', () => {
    const at = (secs: number[]) => doneSummary(run(3, 5), st(rows(secs)), null, THR, 'run')!.more;
    expect(at([300, 300, 300])).toBeNull();
    expect(at([294, 294, 294])).toBeNull();   // 882 von 900 = 98 %
    expect(at([294, 294, 293])).toBe('less');
    expect(at([306, 306, 306])).toBeNull();   // 918 = 102 %
    expect(at([306, 306, 307])).toBe('more');
  });
  it('zusätzlicher Satz heißt nach der häufigsten Dauer', () => {
    const extra = [60, 120, 120].map(sec => ({ set: 1000, ti: null, full: true, sec, zone: 4 }));
    expect(doneSummary(run(3, 3), st([...rows([180, 180, 180]), ...extra]), null, THR, 'run')!.changes).toEqual(['zusätzlich 3 × 2 min Schwelle']);
  });
  it('Schwimmen: schon 1 m anders zählt (nach Bahnen)', () => {
    const p: any = { id: 's', sport: 'swim', title: 'S', ...W.build({ sport: 'swim', kind: 'endurance', ctx: CTX, steps: [{ part: 'warm', m: 200, zone: 1, mode: 'easy' }, { part: 'main', reps: 4, m: 100, zone: 2, mode: 'breast', restSec: 20 }, { part: 'cool', m: 100, zone: 1, mode: 'easy' }] } as any) };
    const ch = (m: number) => doneSummary(p, st([0, 1, 2, 3].map(i => ({ ti: i, set: 1, full: true, m, sec: 110 }))), null, THR, 'swim')!.changes;
    expect(ch(100)).toEqual([]);
    expect(ch(101)).toEqual(['4 × 101 m Brust statt 4 × 100 m Brust']);
  });
  it('alte Liste ohne lockere Teile: der lockere Teil kommt an seine Stelle (zwischen die Sätze), als „locker“ markiert', () => {
    const p: any = { id: 'x', sport: 'run', title: 'Lauf', plannedMinutes: 60, ...W.build({ sport: 'run', kind: 'tempo', ctx: CTX, steps: [{ part: 'warm', min: 10, zone: 1 }, { part: 'main', reps: 2, min: 5, zone: 4, restMin: 2 }, { part: 'main', min: 10, zone: 2 }, { part: 'main', reps: 2, min: 5, zone: 4, restMin: 2 }, { part: 'cool', min: 5, zone: 1 }] } as any) };
    const s0 = st([{ ti: 0, set: 1, sec: 300 }, { ti: 1, set: 1, sec: 300 }, { ti: 2, set: 3, sec: 300 }, { ti: 3, set: 3, sec: 300 }]);
    expect(ivRowsFor(p, s0, null, THR, 'run').rows.map((x: any) => [x.ti, !!x.steady])).toEqual([[0, false], [1, false], [4, true], [2, false], [3, false]]);
    // lockerer Teil in Zone 3 gelaufen: zählt ab Zone 3 als Belastung („mehr“), in Zone 2 nicht
    const z = (zone: number) => doneSummary(p, st([0, 1].map(i => ({ ti: i, set: 1, sec: 300, full: true })).concat([{ ti: 4, set: 2, sec: 600, zone, full: true } as any], [2, 3].map(i => ({ ti: i, set: 3, sec: 300, full: true })))), null, THR, 'run')!;
    expect([z(2).workDone, z(2).more]).toEqual([1200, null]);
    expect([z(3).workDone, z(3).more]).toEqual([1800, 'more']); expect(z(3).changes).toEqual(['10 min in Zone 3 statt 2']);
  });
  it('Uhr-Zeile ohne Soll wie das Aufwärmen (15 min): bis 5 % bzw. 15 s Abstand nur dort, sonst eigene Zeile', () => {
    const labels = (sec: number) => buildAblauf(run(3, 3), st([...rows([180, 180, 180]), { set: 1000, ti: null, full: true, sec }], { sections: [{ part: 'warm', min: '15' }, { part: 'cool', min: '10' }] }), null, THR, 'run', { done: true })
      .items.filter((x: any) => x.kind === 'set').length;
    expect(labels(884)).toBe(1); expect(labels(855)).toBe(1); // 45 s = 5 % von 900 s
    expect(labels(854)).toBe(2);
  });
});

/* Auftrag 53, Punkt 5: weitere Grenzen aus den überlebenden Mutanten (Ziel ≥ 80 % je Bereich) */
describe('Felder (validate.ts): Beschriftung und Rückfragen an den Grenzen (Auftrag 53)', () => {
  it('Beschriftung: eigenes Feld-Wort vor dem allgemeinen, sonst das allgemeine', () => {
    expect(sessionInputSpec('run', 'km')!.label).toBe('Distanz');
    expect(sessionInputSpec('run', 'decoupling')!.label).toBe('Puls-Anstieg (Entkopplung)');
  });
  it('„Meintest du …?“: Distanz durch 10, genau auf der Höchstgeschwindigkeit noch vorgeschlagen', () => {
    expect(crossCheck('run', { km: 150, min: 120 }).find(d => d.key === 'speed')!.fix).toMatchObject({ key: 'km', value: '15' });
    expect(crossCheck('run', { km: 250, min: 60 }).find(d => d.key === 'speed')!.fix).toMatchObject({ key: 'km', value: '25' });
  });
  it('0 km: nur „Distanz leeren“, nicht zusätzlich „langsamer als Gehen“', () => {
    const d = crossCheck('run', { km: 0, min: 30 });
    expect(d.map(x => x.key)).toEqual(['dist0']);
  });
});

describe('Plan (plangen.ts): Grenzen (Auftrag 53)', () => {
  it('Lauf-Qualität im langen Lauf: in den letzten 10 (Marathon) bzw. 7 Wochen vor dem Laufziel, nie ohne Ziel', () => {
    expect(longQWeeks('run_marathon')).toBe(10); expect(longQWeeks('run_half')).toBe(7);
    const m: any = { id: 'm', type: 'run_marathon', name: 'M', date: '2027-03-01', priority: 'A' };
    expect(longRunTempoOk([m], '2026-12-21')).toBe(true);    // 70 Tage = 10 Wochen vorher
    expect(longRunTempoOk([m], '2026-12-14')).toBe(false);   // 11 Wochen
    expect(longRunTempoOk([m], '2027-02-23')).toBe(false);   // Rennwoche (0 Wochen)
    expect(longRunTempoOk([], '2026-12-21')).toBe(false);
    expect(longRunTempoOk([{ ...m, type: 'swim_goal' }], '2026-12-21')).toBe(false);
  });
  it('Erholungswoche alle 4 Wochen, aber nie direkt vor dem Tapering', () => {
    const p = phasePlan(10, 'run_10k', 4);
    expect(p[3].recovery).toBe(true);
    expect(p[7]).toEqual({ phase: 'specific', recovery: false });   // letzte Woche vor dem Tapering
    expect(p[8].phase).toBe('taper'); expect(p[9].phase).toBe('race');
  });
  it('Schwerpunkte: Lauf-Schwelle 0 zählt wie „nicht bekannt“', () => {
    const g = gpGoal('tri_olympic', 16, 'A');
    const without = deficitOrder({ ...gpBase, sports: ['swim', 'bike', 'run'], thresholds: { ...gpBase.thresholds, thresholdSpeedBikeKmh: 45, thresholdPaceRunSec: undefined } }, g, false);
    expect(deficitOrder({ ...gpBase, sports: ['swim', 'bike', 'run'], thresholds: { ...gpBase.thresholds, thresholdSpeedBikeKmh: 45, thresholdPaceRunSec: 0 } }, g, false)).toEqual(without);
    expect(without.indexOf('run')).toBeLessThan(without.indexOf('bike'));   // schnelles Rad: Rad zuletzt
  });
});

/* Auftrag 54 (Mutationstest, Fehlerart M1): Stellen, die durch neuen Code ins Los kamen und kein Test prüfte. */
describe('Auftrag 54: Grenzen, die der Mutationstest fand', () => {
  const CTX: any = { css: null, crawl100: 159, breast100: 169, pool: 25, gear: [], runThrSec: 320, lthrRun: 170, lthrBike: 169, bikeKmh: 30, ftp: 250 };
  const THR: any = { runThrSec: 320, lthrRun: 170, lthrBike: 169, ftp: 250 };
  it('Felder: Vorschlag „Dauer × 60“ nur bis 24 h und nur, wenn das Tempo dann passt', () => {
    expect(crossCheck('run', { km: '200', min: '24' })[0].fix).toMatchObject({ key: 'min', value: '1440' });   // genau 24 h, 8,3 km/h
    expect(crossCheck('run', { km: '4', min: '0.1' })[0].fix).toBeNull();                                      // 6 min für 4 km: immer noch 40 km/h
  });
  it('Felder: Schwimm-Prüfung nur beim Schwimmen und nur mit Dauer über 0', () => {
    expect(crossCheck('swim', { meters: '100', min: '0' })).toEqual([]);
    expect(crossCheck('run', { meters: '10000', min: '30' })).toEqual([]);
  });
  it('Prognose: „erst n Einheiten“ nur unter 3', () => {
    const e = (n: number): any => ({ runThrSpeed: thrSpeedForVdot(45), runEff: null, bikeThrKmh: null, ftp: null, swimCss: null, nRun: n, nBike: 20, nSwim: 20, runManual: 0, bikeManual: 0, swimManual: 0, runLatest: '2026-11-16' });
    const P: any = { today: '2026-11-16', profile: { sports: ['run'] } };
    const G: any = { id: 'g', type: 'run_10k', name: '10 km', date: null, priority: 'A' };
    expect(prognosis(G, e(2), P).confReasons).toEqual(['Laufen: erst 2 Einheiten in 6 Wochen']);
    expect(prognosis(G, e(3), P).confReasons).toEqual([]);
  });
  it('Prognose: Streuung genau 5 % ist noch „hoch“', () => {
    const e = (cv: number): any => ({ runThrSpeed: thrSpeedForVdot(45), runEff: null, bikeThrKmh: null, ftp: null, swimCss: null, nRun: 12, nBike: 20, nSwim: 20, runManual: 0, bikeManual: 0, swimManual: 0, runLatest: '2026-11-16', runSpread: cv, // Auftrag 57: Streuung zählt als Unsicherheit des Mittelwerts (× √(3/n)), bei 12 Einheiten halb
      // Auftrag 56 (E5): Grundlage aus harten Läufen – sonst ist die Schwelle nur geschätzt und die Sicherheit höchstens „mittel“
      runBasis: { hardN: 3, hardLast: { date: '2026-11-10', title: 'Tempolauf', kind: 'effort' }, testLast: null } });
    const P: any = { today: '2026-11-16', profile: { sports: ['run'] } };
    const G: any = { id: 'g', type: 'run_10k', name: '10 km', date: null, priority: 'A' };
    expect(prognosis(G, e(0.05), P).confidence).toBe('hoch');    // 2,5 % Grund + 5 % Streuung × 0,5 = 5 %
    expect(prognosis(G, e(0.0502), P).confidence).toBe('mittel');
    expect(prognosis(G, { ...e(0.05), runBasis: undefined }, P).confidence).toBe('mittel'); // nur geschätzte Schwelle: nie „hoch“ (E5)
  });
  it('Prognose: ab 40 km langer Lauf bis 150 min', () => {
    const e: any = { runThrSpeed: thrSpeedForVdot(45), runEff: null, bikeThrKmh: null, ftp: null, swimCss: null, nRun: 20, nBike: 20, nSwim: 20, runManual: 0, bikeManual: 0, swimManual: 0, runLatest: '2026-11-16', runLongMin: 40, runDec: 9 };
    const P: any = { today: '2026-11-16', profile: { sports: ['run'] } };
    const at = (km: number) => String(prognosis({ id: 'g', type: 'run_marathon', name: 'M', date: null, priority: 'A', legs: [{ sport: 'run', km }] } as any, e, P).improve || '');
    expect(at(40)).toContain('bis 150 min');
    expect(at(39)).toContain('bis 100 min');
    // auch gerechnet mit 150 min: gleiche Ersparnis wie knapp über 40 km
    const gain = (km: number) => /etwa (\d+) min/.exec(at(km))![1];
    expect(gain(40)).toBe(gain(40.01));
  });
  it('Ablauf: Uhr mit einer Wiederholung mehr – die zusätzliche wird trotzdem bewertet', () => {
    const run: any = { sport: 'run', ...W.build(W.runIntervals(CTX, 4, 3, 2, 4)) };
    const act = { id: 'a', sport: 'run', laps: [{ n: 1, sec: 900, m: 2500, avgHr: 130, kind: 'warmup' }, ...[0, 1, 2, 3, 4].flatMap(i => [{ n: 2 + i * 2, sec: 180, m: 750, avgHr: 165, kind: 'work' }, { n: 3 + i * 2, sec: 120, m: 250, avgHr: 140, kind: 'rest' }]), { n: 20, sec: 600, m: 1500, avgHr: 125, kind: 'cooldown' }] };
    const a = buildAblauf(run, { completed: true, activityId: 'a' }, act, THR, 'run', { done: true });
    const reps = a.items.filter((x: any) => x.kind === 'set').flatMap((x: any) => x.reps);
    expect(reps).toHaveLength(5);
    expect(reps[4].line).toMatchObject({ extra: true });
  });
  it('Ablauf: einzelner Block mit anderer Dauer (über 7 %) zählt als Änderung', () => {
    const p: any = { id: 't', sport: 'run', title: 'Tempo', plannedMinutes: 45, ...W.build({ sport: 'run', kind: 'tempo', ctx: CTX, steps: [{ part: 'warm', min: 15, zone: 1 }, { part: 'main', min: 20, zone: 3 }, { part: 'cool', min: 10, zone: 1 }] } as any) };
    const s = (sec: number) => ({ completed: true, metrics: { min: '45', intervals: [{ ti: 0, set: 1, full: true, sec, zone: 3 }] }, metricsSrc: { intervals: 'manual', sections: 'manual' }, metricsManual: { intervals: true } });
    expect(doneSummary(p, s(1200), null, THR, 'run')!.changes).toEqual([]);
    expect(doneSummary(p, s(1260), null, THR, 'run')!.changes).toEqual([]);   // 5 % anders: noch dieselbe Dauer
    expect(doneSummary(p, s(1320), null, THR, 'run')!.changes).toEqual(['22 min statt 20 min']);
  });
  it('„Wie geplant“: Abschnitte gelten als „wie geplant“, eigene bleiben „von Hand“', () => {
    const easy: any = { sport: 'run', title: 'Lockerer Lauf', spec: { sport: 'run', kind: 'easy', ctx: CTX, steps: [{ part: 'warm', min: 10, zone: 1 }, { part: 'main', min: 40, zone: 2 }, { part: 'cool', min: 5, zone: 1 }] } };
    expect(fillAsPlanned(easy, { completed: true }, null, THR, 'run').metricsSrc.sections).toBe('plan');
    const own = { completed: true, metrics: { sections: [{ part: 'cool', min: '5' }, { part: 'main', min: '40' }, { part: 'warm', min: '10' }] }, metricsSrc: { sections: 'manual' }, metricsManual: { sections: true } };
    const f = fillAsPlanned(easy, own, null, THR, 'run');
    expect(f.metricsSrc.sections).toBe('manual');
    expect(f.metrics.sections.map((r: any) => r.part)).toEqual(['warm', 'main', 'cool']);
  });
});

/* Auftrag 56: Stellen, die der Mutationstest (scratch/mutation-2026-12-20…) nicht fand – je ein Grenz-Test */
describe('Auftrag 56: Grenzen, die der Mutationstest fand', () => {
  it('Scores: gewichteter Median nimmt bei genau der Hälfte den unteren Wert', () => {
    expect(wmedian([{ v: 2, w: 1, date: '' }, { v: 1, w: 1, date: '' }])).toBe(1);
    expect(wmedian([{ v: 1, w: 1, date: '' }, { v: 2, w: 3, date: '' }])).toBe(2);
  });
  it('Scores: nächste Marke „am Stück“ – nach 3800 m kommen 5000 m, danach +20 %', () => {
    expect(nextFor('swim', { key: 'cont', raw: 3800 } as any, 0)).toBe(5000);
    expect(nextFor('swim', { key: 'cont', raw: 4999 } as any, 0)).toBe(5000);
    expect(nextFor('swim', { key: 'cont', raw: 5000 } as any, 0)).toBe(6000);
  });
  it('Prognose: ab genau 3 Jahren Erfahrung fährt man auf dem Rad etwas härter', () => {
    const e: any = { runThrSpeed: thrSpeedForVdot(45), runEff: null, bikeThrKmh: 30, ftp: null, swimCss: 110, nRun: 20, nBike: 20, nSwim: 20, runManual: 0, bikeManual: 0, swimManual: 0, swimCanCrawl: true, swimContM: 1500, bikeLongMin: 120, runLongMin: 90 };
    const G: any = { id: 'g', type: 'tri_olympic', name: 'O', date: null, priority: 'A' };
    const bike = (y: number) => prognosis(G, e, { today: '2026-11-16', profile: { sports: ['swim', 'bike', 'run'], experienceYears: y, skills: { swimCrawl: 'yes', swimCrawlM: 1500 } } as any }).parts!.find(p => p.label === 'Rad')!.best;
    expect(bike(3)).toBeLessThan(bike(2.9));
    expect(bike(3)).toBe(bike(5));
  });
  it('Prognose: ohne Koppeleinheiten steht „0 Koppeleinheiten“ (nicht 1)', () => {
    const e: any = { runThrSpeed: thrSpeedForVdot(45), runEff: null, bikeThrKmh: 30, ftp: null, swimCss: 110, nRun: 20, nBike: 20, nSwim: 20, runManual: 0, bikeManual: 0, swimManual: 0, swimCanCrawl: true, swimContM: 1500, bikeLongMin: 120, runLongMin: 90 };
    const G: any = { id: 'g', type: 'tri_sprint', name: 'S', date: '2026-11-30', priority: 'A' };
    const p = prognosis(G, e, { today: '2026-11-16', profile: { sports: ['swim', 'bike', 'run'], skills: { swimCrawl: 'yes', swimCrawlM: 1500 } } as any, plan: { longRunPlanned: null, longRidePlanned: null, bricksDone: 0, bricksPlanned: 0 } });
    const txt = [...(p.assumptions || []), ...((p.race as any)?.assumptions || [])].join(' ');
    expect(txt).toMatch(/\(0 Koppeleinheiten/);
    // am Wettkampftag (in 2 Wochen, keine weiteren Koppeleinheiten geplant): 0 erledigte Koppeleinheiten heißt langsamer laufen als 1
    const raceRun = (done: number) => (prognosis(G, e, { today: '2026-11-16', profile: { sports: ['swim', 'bike', 'run'], skills: { swimCrawl: 'yes', swimCrawlM: 1500 } } as any, plan: { longRunPlanned: null, longRidePlanned: null, bricksDone: done, bricksPlanned: 0 } }).race as any).parts.find((x: any) => x.label === 'Laufen').best;
    expect(raceRun(0)).toBeGreaterThan(raceRun(1));
  });
  it('Prognose: Plan-Fakten zählen abgesagte Einheiten, Ruhetage und Wettkämpfe nicht', () => {
    const S = (o: any) => ({ id: Math.random().toString(36), sport: 'run', title: 'Lauf', plannedMinutes: 60, ...o });
    const f = planFactsOf([
      S({ date: '2026-12-01', title: 'Langer Lauf', plannedMinutes: 150, cancelled: true }),
      S({ date: '2026-12-02', sport: 'rest', title: 'Koppel-Ruhetag' }),
      S({ date: '2026-12-03', sport: 'bike', title: 'Koppel-Rennen', race: true }),
      S({ date: '2026-12-04', title: 'Langer Lauf', plannedMinutes: 90 })
    ], () => false, {}, { id: 'g', type: 'tri_olympic', name: 'O', date: '2027-03-01', priority: 'A' } as any, '2026-11-16', () => false);
    expect(f.longRunPlanned).toBe(90);
    expect(f.bricksPlanned).toBe(0);
  });
  it('Felder: bestehende Kraul-Felder behalten ihre Grenzen (gespeicherte Werte bleiben gültig)', () => {
    expect(checkField('swim', 'dps', '4,5').ok).toBe(true);     // alte Grenze 0,3–5 m (Kraul-Block neu wäre 0,4–4)
    expect(checkField('swim', 'paceBreast', '0:50').ok).toBe(true); // alte Grenze ab 0:45 (Brust neu wäre ab 0:55)
    expect(checkField('swim', 'rate', '7').ok).toBe(true);      // alte Grenze ab 5
    expect(checkField('swim', 'breastDps', '4,5').ok).toBe(false); // neues Feld: Grenze je Lage
  });
  it('Felder: „100:30“ ist keine Stunden-Angabe (höchstens zwei Ziffern vor dem Doppelpunkt)', () => {
    const r = parseInputA56({ label: 'Schlaf', unit: 'h', min: 0, max: 16, hm: 'h' }, '100:30');
    expect(r.ok).toBe(false); expect(r.msg).toMatch(/bitte in h/);
  });
});

/* Auftrag 57: Stellen, die der Mutationstest (scratch/mutation-2026-12-24…) nicht fand – je ein Grenz-Test */
describe('Auftrag 57: Grenzen, die der Mutationstest fand', () => {
  it('Scores: nächste Marke Regelmäßigkeit – halbe Schritte, höchstens 3 pro Woche', () => {
    expect(nextFor('run', { key: 'reg', raw: 1 } as any, 0)).toBe(1.5);
    expect(nextFor('run', { key: 'reg', raw: 2.8 } as any, 0)).toBe(3);
    expect(nextFor('run', { key: 'reg', raw: 3 } as any, 0)).toBe(3);
  });
  it('Prognose lernt aus Rennen: bei einer Sportart zählt die eingetragene Teilzeit vor der Gesamtzeit', () => {
    const g = (o: any): any => [{ id: 'r', type: 'run_10k', name: '10', date: '2026-09-01', priority: 'B', result: { predicted: { total: 3000, run: 3000 }, ...o } }];
    expect(correctionFromGoals(g({ timeSec: 3100, splits: { run: 3000 } }))!.run).toBe(1);
    expect(correctionFromGoals(g({ timeSec: 3100 }))!.run).toBeGreaterThan(1);
  });
});
