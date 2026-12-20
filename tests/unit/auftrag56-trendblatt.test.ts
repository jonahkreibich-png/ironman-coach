/* Auftrag 56 (2): Rechnung des Detail-Blatts (shared/trendsheet.ts) – Zeitraum, Kennzahlen, 7-Tage-Schnitt, Markierungen, „Was hilft“ */
import { describe, it, expect } from 'vitest';
import { periodFrom, periodDays, prevLabel, sheetStats, isDaily, withAvg7, chartMarks, helpsFor, HELPS, fmtValue } from '../../shared/trendsheet';
import { textIssues } from '../../shared/texttidy';
import * as C from '../../shared/core';

const T = '2026-12-20';
const daily = (n: number, f: (i: number) => number, key = 'v') => Array.from({ length: n }, (_, i) => ({ date: C.addDays(T, -(n - 1 - i)), [key]: f(i) }));

describe('Auftrag 56: Trend-Blatt-Rechnung', () => {
  it('Zeitraum: 4 W = 28 Tage, Alles ab den ersten Daten, höchstens 3 Jahre', () => {
    expect(periodFrom(T, '4w')).toBe(C.addDays(T, -27));
    expect(periodDays(T, '4w')).toBe(28);
    expect(periodDays(T, '3m')).toBe(91);
    expect(periodDays(T, '1y')).toBe(365);
    expect(periodFrom(T, 'all', '2026-06-01')).toBe('2026-06-01');
    expect(periodFrom(T, 'all', '2001-01-01')).toBe(C.addDays(T, -1094));
    expect(periodFrom(T, 'all')).toBe(C.addDays(T, -1094));
  });
  it('Änderung nennt den Monat davor (4 W) bzw. den Zeitraum davor', () => {
    expect(prevLabel(T, '4w')).toBe('gegenüber Nov.');
    expect(prevLabel('2026-03-10', '4w')).toBe('gegenüber Jan.');
    expect(prevLabel(T, '3m')).toBe('gegenüber den 3 Monaten davor');
    expect(prevLabel(T, 'all')).toBeNull();
  });
  it('Kennzahlen: aktuell, Ø, min, max und Änderung gegenüber dem Zeitraum davor', () => {
    // Ruhepuls: 56 Tage, die ersten 28 bei 52, die letzten 28 zwischen 48 und 50
    const pts = daily(56, i => (i < 28 ? 52 : 48 + (i % 3)), 'rhr');
    const s = sheetStats(pts, 'rhr', T, '4w', { unit: 'bpm' });
    expect(s.n).toBe(28);
    expect(s.min).toBe(48);
    expect(s.max).toBe(50);
    expect(s.cur).toBe(pts[55].rhr);
    expect(s.avg!).toBeCloseTo(49, 0);
    expect(s.change!).toBeLessThan(-2);
    expect(s.changeT).toBe('−3 bpm gegenüber Nov.');
    expect(s.minT).toBe('48 bpm');
  });
  it('Änderung: ohne Werte davor keine, bei gleicher Lage „gleich wie davor“', () => {
    expect(sheetStats(daily(20, () => 50), 'v', T, '4w').changeT).toBeNull();
    expect(sheetStats(daily(56, () => 50), 'v', T, '4w').changeT).toBe('gleich wie davor');
    const e = sheetStats([], 'v', T, '3m');
    expect([e.curT, e.avgT, e.minT, e.maxT]).toEqual(['–', '–', '–', '–']);
  });
  it('Kennzahlen bleiben endlich bei Lücken und falschen Werten', () => {
    const pts = daily(40, i => (i % 5 === 0 ? NaN : 60 + i)).map((p, i) => (i % 7 === 0 ? { date: p.date, v: 'x' } : p));
    const s = sheetStats(pts as any, 'v', T, '4w');
    for (const v of [s.cur, s.avg, s.min, s.max, s.change]) expect(v == null || Number.isFinite(v)).toBe(true);
    expect(s.min!).toBeLessThanOrEqual(s.avg!);
    expect(s.avg!).toBeLessThanOrEqual(s.max!);
  });
  it('Zahlen im Format der Werte (Pace mm:ss, Komma)', () => {
    expect(fmtValue(5.4, undefined, [5.4, 6])).toBe('5,4');
    expect(fmtValue(52.4, undefined, [52, 53])).toBe('52');
  });
  it('7-Tage-Schnitt nur bei (fast) täglichen Werten, mit mindestens 3 Werten im Fenster', () => {
    expect(isDaily(daily(14, i => i), 'v')).toBe(true);
    expect(isDaily(daily(9, i => i), 'v')).toBe(false);
    const weekly = Array.from({ length: 12 }, (_, i) => ({ date: C.addDays(T, -7 * i), v: i }));
    expect(isDaily(weekly, 'v')).toBe(false);
    const a = withAvg7(daily(10, i => i * 2), 'v');
    expect(a[0].v_avg7).toBeNull();
    expect(a[1].v_avg7).toBeNull();
    expect(a[2].v_avg7).toBe(2);
    expect(a[9].v_avg7).toBe(12); // Werte 6..18 der letzten 7 Tage
  });
  it('Markierungen: Test, Wettkampf, krank, Pause – nur im Zeitraum', () => {
    const weeks = [{ days: [
      { date: '2026-12-05', sessions: [{ id: 's1', sport: 'run', title: 'Lauftest 30 min', test: true }] },
      { date: '2026-12-06', sessions: [{ id: 's2', sport: 'run', title: 'Lauftest 30 min', test: true }] },
      { date: '2026-10-01', sessions: [{ id: 's3', sport: 'run', title: 'Lauftest 30 min', test: true }] }
    ] }];
    const state = { sessions: { s1: { completed: true }, s3: { completed: true } } };
    const acts = [{ date: '2026-11-01' }, { date: '2026-11-20' }, { date: '2026-12-05' }];
    const m = chartMarks({ weeks, state, activities: acts, illness: [{ start: '2026-12-10', end: '2026-12-14' }], goals: [{ date: '2026-12-12', name: '10 km Lauf', result: '45:00' }] }, '2026-11-23', T);
    const kinds = m.map(x => `${x.date}:${x.kind}`);
    expect(kinds).toContain('2026-12-05:test');
    expect(kinds).not.toContain('2026-12-06:test'); // nicht erledigt
    expect(kinds).not.toContain('2026-10-01:test'); // außerhalb
    expect(kinds).toContain('2026-12-10:ill');
    expect(kinds).toContain('2026-12-12:race');
    expect(kinds.some(k => k.endsWith(':pause'))).toBe(false); // Pause 02.–19.11. beginnt vor dem Zeitraum
    const m2 = chartMarks({ activities: acts }, '2026-11-01', T);
    expect(m2.find(x => x.kind === 'pause')).toEqual({ date: '2026-11-02', kind: 'pause', label: 'Pause 18 Tage' });
    expect(m.map(x => x.date)).toEqual([...m.map(x => x.date)].sort());
  });
  it('Fehlerart M2: Reihenfolge der Werte ändert nichts (gemischt = sortiert)', () => {
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pts = daily(120, i => 50 + Math.round(5 * Math.sin(i / 6)) + (i % 4));
    const weekly = Array.from({ length: 12 }, (_, i) => ({ date: C.addDays(T, -7 * (11 - i)), v: i }));
    const acts = [{ date: '2026-09-01' }, { date: '2026-10-01' }, { date: '2026-10-03' }, { date: '2026-11-20' }];
    for (let k = 0; k < 20; k++) {
      const mix = <X>(l: X[]) => l.map(x => [rnd(), x] as [number, X]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
      expect(isDaily(mix(pts), 'v')).toBe(isDaily(pts, 'v'));
      expect(isDaily(mix(weekly), 'v')).toBe(false);
      for (const p of ['4w', '3m', '1y', 'all'] as const) expect(sheetStats(mix(pts), 'v', T, p)).toEqual(sheetStats(pts, 'v', T, p));
      expect(withAvg7(mix(pts), 'v')).toEqual(withAvg7(pts, 'v'));
      expect(chartMarks({ activities: mix(acts) }, '2026-08-01', T)).toEqual(chartMarks({ activities: acts }, '2026-08-01', T));
    }
  });
  it('„Was hilft“: 1–2 Punkte je Verlauf, über den Anfang der Kennung, Texte sauber', () => {
    expect(helpsFor('rhr')).toHaveLength(2);
    expect(helpsFor('prog-run-half')).toEqual(HELPS['prog-']);
    expect(helpsFor('crawl-pace')).toEqual(HELPS.crawl);
    expect(helpsFor('unbekannt')).toEqual([]);
    for (const [k, l] of Object.entries(HELPS)) {
      expect(l.length, k).toBeGreaterThanOrEqual(1);
      expect(l.length, k).toBeLessThanOrEqual(2);
      for (const t of l) expect(textIssues(t), `${k}: ${t}`).toEqual([]);
    }
  });
});
