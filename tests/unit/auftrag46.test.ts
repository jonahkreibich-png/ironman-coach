/* Auftrag 46: Intervalle nach Inhalt zuordnen, eine Quelle für Zielwerte, Uhrzeit nie aus einer Pace, Trend-Werte bleiben. */
import { describe, it, expect } from 'vitest';
import * as C from '../../shared/core';
import * as W from '../../shared/workouts';
import { evaluateIntervals, plannedIntervals, ivThresholds } from '../../shared/intervals';
import { buildAblauf, doneSummary } from '../../shared/ablauf';
import { structureOf } from '../../shared/coach/explain';
import { mergeProfile, defaultProfile } from '../../shared/profile';

const TODAY = '2026-12-01';
/** wie Nutzer 1 (ohne persönliche Angaben): CSS nur grob geschätzt, eigenes Kraul-Tempo gemessen */
const profile = (): any => mergeProfile({ ...defaultProfile(), birthYear: 2000, sex: 'm', sports: ['swim', 'bike', 'run'], thresholds: { lthrRun: 170, lthrBike: 169, thresholdPaceRunSec: 339, thresholdSpeedBikeKmh: 28, maxHr: 197, cssSec: 170, estimated: ['cssSec'] },
  skills: { swimCrawl: 'some', swimCrawlM: 100, swimPullM: 150, swimBreast: true, swimGear: ['buoy', 'board'], swimPaceCrawl: 159, swimPaceBreast: 169 } }, defaultProfile(), TODAY);
const CTX: W.PaceCtx = { css: null, crawl100: 159, breast100: 169, pool: 25, gear: ['buoy', 'board'], runThrSec: 339, lthrRun: 170, lthrBike: 169 };
const swim = (): any => ({ id: 's', sport: 'swim', ...W.build({ sport: 'swim', kind: 'swimlearn', ctx: CTX, steps: [
  { part: 'warm', m: 200, zone: 1, mode: 'breast' }, { part: 'main', reps: 6, m: 25, zone: 1, mode: 'kick', restSec: 30, gear: ['board'] },
  { part: 'main', reps: 2, m: 100, zone: 2, mode: 'crawl', restSec: 25 }, { part: 'main', reps: 2, m: 150, zone: 2, mode: 'pull', restSec: 25, gear: ['buoy'] },
  { part: 'main', reps: 2, m: 100, zone: 2, mode: 'breast', restSec: 25 }, { part: 'cool', m: 100, zone: 1, mode: 'breast' }] } as any) });
const st = (intervals: any[], extra: any = {}) => ({ completed: true, rpe: '3', metrics: { hr: '124', intervals, ...extra }, metricsSrc: { hr: 'healthfit', intervals: 'manual' }, metricsManual: { intervals: true } });
const swapped = [{ ti: 0, set: 2, m: 150, sec: 234, stroke: 'crawl', gear: ['buoy'] }, { ti: 1, set: 2, m: 150, sec: 243, stroke: 'crawl', gear: ['buoy'] },
  { ti: 2, set: 3, m: 100, sec: 160, stroke: 'crawl', gear: [] }, { ti: 3, set: 3, m: 100, sec: 160, stroke: 'crawl', gear: [] }];

describe('Zuordnung nach Inhalt', () => {
  it('getauschte Sätze gelten als gemacht wie geplant, höchstens „Reihenfolge anders“', () => {
    const rows = [...swapped, { ti: 4, set: 4, m: 100, sec: 169, stroke: 'breast', gear: [] }, { ti: 5, set: 4, m: 100, sec: 169, stroke: 'breast', gear: [] }];
    const p = swim(); const e = evaluateIntervals(p, st(rows), null, ivThresholds(profile(), TODAY), 'swim')!;
    expect([e.done, e.planned, e.extra, e.missing, e.short]).toEqual([6, 6, 0, 0, 0]);
    const d = doneSummary(p, st(rows), null, ivThresholds(profile(), TODAY), 'swim')!;
    expect(d.short).not.toMatch(/statt|zusätzlich|ohne/);
    expect(d.changed).toBe(false); expect(d.order).toBe(true);
  });
  it('1 × Brust als eigener Satz eingetragen: „1 × statt 2 ×“, nicht „zusätzlich“', () => {
    const rows = [...swapped, { ti: null, set: 1000, m: 100, sec: 179, stroke: 'breast', gear: [], zone: 2 }];
    const d = doneSummary(swim(), st(rows), null, ivThresholds(profile(), TODAY), 'swim')!;
    expect(d.short).toMatch(/1 × .*statt 2 ×/); expect(d.short).not.toMatch(/zusätzlich/);
  });
  it('unlesbare Werte in einer Zeile (Text, Objekt, NaN): kein Einfrieren, die übrigen Zeilen werden zugeordnet', () => {
    for (const bad of ['12,5', '<script>', {}, NaN, Infinity, -5]) {
      const junk: any = { ti: null, set: 1000, m: bad, sec: 150, zone: NaN };
      const p = swim(); const th = ivThresholds(profile(), TODAY);
      const a = evaluateIntervals(p, st([...swapped, junk, junk]), null, th, 'swim')!; expect(a.done, String(bad)).toBeGreaterThanOrEqual(4);
      // von der Uhr: ohne feste Zuordnung
      const uhr = { completed: true, metrics: { intervals: [...swapped.map(({ ti: _t, set: _s, ...r }) => r), junk, junk] }, metricsSrc: { intervals: 'intervals' } };
      expect(evaluateIntervals(p, uhr as any, null, th, 'swim'), String(bad)).toBeTruthy();
    }
  }, 5000);
  it('nicht eingetragen ist nicht „ohne“; ausdrücklich ausgelassen schon', () => {
    const d = doneSummary(swim(), st([...swapped, { ti: 4, set: 4 }, { ti: 5, set: 4 }]), null, ivThresholds(profile(), TODAY), 'swim')!;
    expect(d.short).not.toMatch(/ohne/);
    const ab = buildAblauf(swim(), st([...swapped, { ti: 4, set: 4 }, { ti: 5, set: 4 }]), null, ivThresholds(profile(), TODAY), 'swim', { done: true });
    const breast = ab.items.filter(x => x.kind === 'set').find((x: any) => /Brust/.test(x.label)) as any;
    expect(breast.reps.map((r: any) => r.verdict.word)).toEqual(['nicht eingetragen', 'nicht eingetragen']);
    expect((ab.items.find(x => x.key === 'sec:tech') as any).verdict.word).toBe('nicht eingetragen');
    const o = doneSummary(swim(), st([...swapped, { ti: 4, set: 4, skip: true }, { ti: 5, set: 4, skip: true }]), null, ivThresholds(profile(), TODAY), 'swim')!;
    expect(o.short).toMatch(/ohne 2 × 100 m Brust/);
  });
  it('Laufen und Rad: kurze und lange Sätze getauscht', () => {
    const mk = (sport: 'run' | 'bike') => ({ id: 'x', sport, ...W.build({ sport, kind: 'intervals', ctx: { ...CTX, bikeKmh: 30, ftp: 250 }, steps: [{ part: 'warm', min: 10, zone: 1 }, { part: 'main', reps: 2, min: 8, zone: 3, restMin: 3 }, { part: 'main', reps: 4, min: 2, zone: 5, restMin: 2 }, { part: 'cool', min: 10, zone: 1 }] } as any) });
    for (const sport of ['run', 'bike'] as const) {
      const rows = [120, 120, 120, 120, 480, 480].map((sec, i) => ({ ti: i, set: i < 2 ? 1 : 2, sec }));
      const e = evaluateIntervals(mk(sport), st(rows), null, {}, sport)!;
      expect([sport, e.done, e.short, e.extra, e.missing]).toEqual([sport, 6, 0, 0, 0]);
      expect(doneSummary(mk(sport), st(rows), null, {}, sport)!.changed).toBe(false);
    }
  });
});

describe('Zielwerte aus einer Quelle', () => {
  it('Anleitung und Ablauf nennen dieselbe Kraul-Pace; Pull Buoy nicht langsamer als ohne', () => {
    const p = profile(); const s = swim(); const t = plannedIntervals(s, ivThresholds(p, TODAY));
    const text = structureOf(s, p, TODAY)!.parts.flatMap(x => x.lines).join('\n');
    const at = (re: RegExp) => { const m = re.exec(text)!; return +m[1] * 60 + +m[2]; };
    const mid = (x: any) => (x.pace100[0] + x.pace100[1]) / 2;
    expect(mid(t[0])).toBe(at(/2×100 m Kraul \(Z2: etwa (\d):(\d\d)/)); expect(mid(t[2])).toBe(at(/Pull Buoy[^\n]*?etwa (\d):(\d\d)/));
    expect(mid(t[2])).toBeLessThanOrEqual(mid(t[0]));
  });
  it('schneller als das Ziel bei niedrigem Puls und leichter Anstrengung ist nicht „zu hart“', () => {
    const fast = swapped.map(r => ({ ...r, sec: Math.round(r.m * 1.4) }));
    const e = evaluateIntervals(swim(), st(fast), null, ivThresholds(profile(), TODAY), 'swim')!;
    expect(e.tooHard).toBe(0); expect(e.zoneFaster).toBe(4);
    const hard = evaluateIntervals(swim(), { ...st(fast), rpe: '9', metrics: { hr: '172', intervals: fast } }, null, ivThresholds(profile(), TODAY), 'swim')!;
    expect(hard.tooHard).toBe(4);
  });
  it('aus dem Trend übernommene CSS bleibt (wurde vorher wieder mit der Schätzung überschrieben)', () => {
    const p = profile(); p.thresholds = { ...p.thresholds, cssSec: 159, trendAt: '2026-11-25', estimated: ['cssSec'], origin: { cssSec: { src: 'Trend aus deinen Einheiten', at: '2026-11-25' } } };
    expect(mergeProfile(p, defaultProfile(), TODAY).thresholds.cssSec).toBe(159);
  });
});

describe('Uhrzeit einer Einheit', () => {
  it('eine Pace bzw. ein Pace-Bereich ist nie eine Uhrzeit', () => {
    for (const description of ['10 min ganz locker (Z1: 7:21–7:55/km, Puls unter 138)', '5:39 - 6:02 /km', 'etwa 2:39/100 m', 'Pause 2:30 min']) expect(C.sessionTime({ title: 'Lockerer Lauf 40 min', description }, null)).toBeNull();
    expect(C.sessionTime({ title: 'Lauf', description: 'Treffpunkt 17:30 Uhr, 5:40–6:10/km' }, null)).toBe('17:30');
  });
});

import { IV_T, SEC_T, tripleSet, tripleConflict, tripleResolve } from '../../shared/triple';
describe('Strecke, Zeit, Tempo: zwei eingeben, das dritte rechnet die App', () => {
  const put = (row: any, f: any, k: string, v: any, pool = 25) => { const r = { ...row }; if (v == null) delete r[k]; else r[k] = v; return tripleSet(r, f, k, pool); };
  it('Schwimmen: geplante Strecke + Zeit → Pace; + Pace → Zeit; Strecke aus Zeit und Pace passt zur Bahn (25 bzw. 50 m)', () => {
    const f = IV_T.swim;
    expect(put({ m: 100, by: { m: 'p' } }, f, 'sec', 165)).toMatchObject({ m: 100, sec: 165, pace100: '2:45', by: { pace100: 'c' } });
    expect(put({ m: 100, by: { m: 'p' } }, f, 'pace100', '2:40')).toMatchObject({ sec: 160, by: { sec: 'c' } });
    const r = put({ sec: 200 }, f, 'pace100', '2:40'); expect(r.m).toBe(125);
    expect(put({ sec: 200 }, f, 'pace100', '2:40', 50).m % 50).toBe(0);
  });
  it('Laufen (m, km) und Rad (km/h)', () => {
    expect(put({ sec: 480 }, IV_T.run, 'm', 1600)).toMatchObject({ pace: '5:00' });
    expect(put({ km: '10' }, SEC_T.run, 'min', '50')).toMatchObject({ pace: '5:00' });
    expect(put({ min: '60' }, SEC_T.bike, 'km', '30')).toMatchObject({ speed: '30' });
    expect(put({ speed: '30' }, SEC_T.bike, 'km', '15')).toMatchObject({ min: '30' });
    // Dauer des Solls ist nicht getippt: selbst eingetragene Strecke und Pace gewinnen
    let r = put({ sec: 480, by: { sec: 'p' } }, IV_T.run, 'm', 1500); r = put(r, IV_T.run, 'pace', '5:00'); expect(r).toMatchObject({ m: 1500, pace: '5:00', sec: 450 });
  });
  it('ändern und leeren: Getipptes bleibt, Berechnetes rechnet mit, Leeren geht immer', () => {
    const f = IV_T.swim; let r = put({ m: 100, by: { m: 'p' } }, f, 'sec', 165);
    r = put(r, f, 'sec', 160); expect(r.pace100).toBe('2:40');
    const noPace = put(r, f, 'pace100', null); expect(noPace.pace100).toBeUndefined(); expect(noPace.sec).toBe(160);
    const noSec = put(r, f, 'sec', null); expect(noSec.sec).toBeUndefined(); expect(noSec.pace100).toBeUndefined(); expect(noSec.m).toBe(100);
  });
  it('Uhrwerte bleiben unangetastet; Widerspruch wird gefragt statt still gespeichert (100 m in 3:12 bei 2:46)', () => {
    const f = IV_T.swim; const watch = { m: 100, sec: 192, hr: 133 };
    const r = put(watch, f, 'pace100', '2:46'); expect([r.m, r.sec, r.pace100]).toEqual([100, 192, '2:46']);
    expect(tripleConflict(r, f)).toMatchObject({ sec: 192, expected: 166, longer: true });
    expect(tripleResolve(r, f, 'rest')).toMatchObject({ sec: 166, restSec: 26 });
    expect(tripleResolve(r, f, 'time')).toMatchObject({ sec: 192, pace100: '3:12' });
    expect(tripleResolve(r, f, 'pace')).toMatchObject({ sec: 166 });
    expect(tripleConflict(tripleResolve(r, f, 'keep'), f)).toBeNull();
    // Getipptes wird auch beim Ändern des Berechneten nie überschrieben
    let t = put({ m: 100, by: { m: 'p' } }, f, 'sec', 192); t = put(t, f, 'pace100', '2:46'); expect([t.sec, t.pace100]).toEqual([192, '2:46']); expect(tripleConflict(t, f)).not.toBeNull();
  });
});

it('Kraft: andere Reihenfolge und Schreibweise sind dieselbe Übung; weniger Sätze = „2 × statt 3 ×“', () => {
  const planned = { sport: 'strength', spec: { exercises: [{ name: 'Kniebeuge', sets: 3, reps: '10' }, { name: 'Unterarmstütz (Plank)', sets: 3, reps: '45 s' }] } };
  const stx = { completed: true, metrics: { exercises: [{ name: 'unterarmstütz', sets: 3, reps: '45 s' }, { name: 'Kniebeuge', sets: 2, reps: '10' }] }, metricsSrc: { exercises: 'manual' } };
  const a = buildAblauf(planned, stx, null, {}, 'strength', { done: true }).items as any[];
  expect(a.map(x => x.verdict.word)).toEqual(['✓', '2 × statt 3 ×']);
});

import { paceSuggest, hrZoneSuggest, applyHrSuggestion, suggestVal } from '../../shared/hrzones';
describe('Zonen-Vorschlag statt immer wieder „zu hart“', () => {
  const day = (date: string, id: string, s: any) => ({ date, sessions: [{ ...s, id }] });
  const sw = () => { const s = swim(); s.spec = { ...s.spec, ctx: { ...s.spec.ctx, css: 160, crawl100: null } }; return s; };
  const p0 = () => { const p = profile(); p.thresholds = { ...p.thresholds, cssSec: 160, estimated: [] }; p.skills = { ...p.skills, swimCrawlM: 400 }; return p; };
  const fast = swapped.map(r => ({ ...r, sec: Math.round(r.m * 1.5) }));
  it('zwei Einheiten schneller und locker → CSS-Vorschlag mit „Übernehmen“; eine reicht nicht; danach Ruhe', () => {
    const weeks = [{ days: [day('2026-11-17', 'a', sw()), day('2026-11-24', 'b', sw())] }]; const state: any = { sessions: { a: st(fast), b: st(fast) }, activities: {}, adjustments: {} };
    const c = paceSuggest(state, weeks, p0(), TODAY); expect(c).toHaveLength(1); expect(c[0].key).toBe('cssSec'); expect(c[0].to).toBeLessThan(158); expect(c[0].to).toBeGreaterThanOrEqual(Math.round(160 * 0.94)); expect(suggestVal('cssSec', 160)).toBe('2:40/100 m');
    expect(paceSuggest({ ...state, sessions: { a: st(fast) } }, weeks, p0(), TODAY)).toEqual([]);
    const s = hrZoneSuggest(state, weeks, p0(), TODAY)!; const p = applyHrSuggestion(p0(), s, TODAY); expect(p.thresholds.cssSec).toBe(c[0].to); expect(paceSuggest(state, weeks, p, TODAY)).toEqual([]);
  });
  it('Laufen: schneller als das Ziel bei niedrigem Puls → Schwellen-Pace', () => {
    const r = { sport: 'run', ...W.build(W.runIntervals({ ...CTX }, 4, 4, 2, 4)) }; const rows = Array.from({ length: 4 }, (_, i) => ({ ti: i, set: 1, sec: 240, pace: '5:05', hr: 140 }));
    const state: any = { sessions: { a: { completed: true, metrics: { intervals: rows }, metricsSrc: { intervals: 'manual' } }, b: { completed: true, metrics: { intervals: rows }, metricsSrc: { intervals: 'manual' } } }, activities: {}, adjustments: {} };
    const c = paceSuggest(state, [{ days: [day('2026-11-17', 'a', r), day('2026-11-24', 'b', r)] }], profile(), TODAY); expect(c.map(x => x.key)).toEqual(['thresholdPaceRunSec']); expect(c[0].to).toBeLessThan(339);
  });
});

/* Auftrag 48: dieselbe Regel für die Gesamtwerte der Einheit (Strecke → Pace bzw. Tempo → Dauer) */
import { tripleTotals } from '../../shared/triple';
import { setSessionMetricManual } from '../../shared/activity/merge';
describe('Gesamtwerte: zwei von drei, in alle Richtungen', () => {
  const type = (st: any, sport: string, k: string, v: any) => tripleTotals(setSessionMetricManual(st, k, v), sport, k);
  it('Laufen: Strecke + Pace → Dauer berechnet; Strecke ändern → Dauer neu; Pace bleibt', () => {
    let st: any = { completed: true, metrics: {} };
    st = type(st, 'run', 'km', '10'); st = type(st, 'run', 'pace', '5:00');
    expect(st.metrics.min).toBe('50'); expect(st.metricsSrc.min).toBe('calc');
    st = type(st, 'run', 'km', '12');
    expect(st.metrics.min).toBe('60'); expect(st.metrics.pace).toBe('5:00');
    // Dauer selbst getippt → nichts Getipptes wird überschrieben
    st = type(st, 'run', 'min', '62'); expect(st.metrics.min).toBe('62'); expect(st.metricsSrc.min).toBe('manual');
  });
  it('Rad: Dauer + Tempo → Strecke; Schwimmen: Strecke + Dauer → Pace', () => {
    let b: any = { metrics: {} }; b = type(b, 'bike', 'min', '90'); b = type(b, 'bike', 'speed', '30');
    expect(b.metrics.km).toBe('45'); expect(b.metricsSrc.km).toBe('calc');
    let s: any = { metrics: {} }; s = type(s, 'swim', 'meters', '1500'); s = type(s, 'swim', 'min', '30');
    expect(s.metrics.pace100).toBe('2:00');
  });
  it('Werte der Uhr bzw. aus dem Ablauf werden nie überschrieben, Leeren nimmt Berechnetes mit', () => {
    let st: any = { metrics: { min: '45', km: '9' }, metricsSrc: { min: 'file', km: 'file' }, metricsAuto: { min: '45', km: '9' } };
    st = type(st, 'run', 'pace', '4:00');
    expect(st.metrics.min).toBe('45'); expect(st.metrics.km).toBe('9');
    let x: any = { metrics: {} }; x = type(x, 'run', 'km', '10'); x = type(x, 'run', 'pace', '5:00'); expect(x.metrics.min).toBe('50');
    x = type(x, 'run', 'pace', ''); expect(x.metrics.min).toBeUndefined();
  });
});
