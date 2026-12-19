/* Auftrag 54 (2): Belastung
   - L1: ein übernommener Wert 0 (CTL 0/ATL 0) bei höheren Nachbarwerten ist kein Startwert
   - Belastung je Einheit aus der Zeit in den Zonen (Ablauf, Runden, Minuten-Verlauf) statt aus dem Ø Puls
   - Gegenprobe: eine eigene, unabhängige Rechnung (hier im Test geschrieben, ohne App-Funktionen) rechnet Einheiten-Last und CTL/ATL nach */
import { describe, it, expect } from 'vitest';
import { loadSeriesFromDaily, zeroGlitch } from '../../shared/load';
import * as C from '../../shared/core';
import { rng, truthOf, enter, type GenWay } from '../helpers/einheiten-gen';
import { refLoad as refLoadOf, refParts, refTotals, refSeries } from '../helpers/ref-load';

const day = (i: number) => new Date(Date.UTC(2026, 8, 1) + i * 86400000).toISOString().slice(0, 10);

describe('L1 Nullwert als Startwert', () => {
  it('8.10.: CTL 0/ATL 0 zwischen Werten um 50 setzt die Fitness nicht auf 0', () => {
    const trend = [{ date: '2026-10-07', ctl: 52, atl: 60 }, { date: '2026-10-08', ctl: 0, atl: 0 }, { date: '2026-10-09', ctl: 52.5, atl: 58 }];
    const s = loadSeriesFromDaily({ '2026-10-08': 40 }, trend, '2026-10-08');
    expect(s.at(-1)!.ctl).toBeGreaterThan(45);
    expect(s.at(-1)!.atl).toBeGreaterThan(45);
  });
  it('ohne Nachbarn: Wert 0 nach einer Pause bleibt nur, wenn die laufende Fitness klein ist', () => {
    expect(zeroGlitch({ date: '2026-10-08', ctl: 0, atl: 0 }, 2, '2026-10-08', [])).toBe(false);
    expect(zeroGlitch({ date: '2026-10-08', ctl: 0, atl: 0 }, 30, '2026-10-08', [])).toBe(true);
  });
  it('von Hand eingetragene 0 bleibt gültig', () => {
    const p = { date: '2026-10-08', ctl: 0, atl: 0, _manual: { ctl: true, atl: true } };
    expect(zeroGlitch(p, 40, p.date, [{ date: '2026-10-07', ctl: 50 }])).toBe(false);
    const s = loadSeriesFromDaily({}, [{ date: '2026-10-07', ctl: 50, atl: 50 }, p], '2026-10-08');
    expect(s.at(-1)!.ctl).toBe(0);
  });
  it('Prüfer über viele Reihen: kein einzelner Nullwert eines Imports drückt die Reihe auf 0', () => {
    const r = rng(54);
    for (let n = 0; n < 200; n++) {
      const trend: any[] = []; const loads: Record<string, number> = {};
      for (let i = 0; i < 60; i++) { loads[day(i)] = Math.round(r() * 120); if (i % 3 === 0) trend.push({ date: day(i), ctl: 30 + Math.round(r() * 40), atl: 30 + Math.round(r() * 60) }); }
      const z = 10 + Math.floor(r() * 45); trend.push({ date: day(z), ctl: 0, atl: 0 });
      const s = loadSeriesFromDaily(loads, trend, day(59));
      const p = s.find(x => x.date === day(z))!;
      expect(p.ctl, `Reihe ${n}, Tag ${z}`).toBeGreaterThan(10);
    }
  });
});

/* ---------- Gegenprobe: unabhängige Rechnung (tests/helpers/ref-load.ts, auch in der Langzeit-Simulation) ---------- */
const THR = { lthrRun: 170, lthrBike: 162 };
const refLoad = (sport: 'run' | 'bike', min: number, parts: { sec: number; hr: number }[] | null, avgHr: number) => refLoadOf(sport, min, parts, avgHr, sport === 'bike' ? THR.lthrBike : THR.lthrRun);

describe('Gegenprobe Belastung (eigene Rechnung gegen die App)', () => {
  it('Einheiten-Last je Eingabeweg und CTL/ATL über 120 Tage stimmen mit der unabhängigen Rechnung', () => {
    const r = rng(5402);
    const ways: GenWay[] = ['file', 'watch', 'totals', 'sections', 'intervals', 'sectionsAfterTotal']; // A54 L2: Uhr-Datei mit Minuten-Verlauf (letzte angefangene Minute)
    const customWorkouts: Record<string, any[]> = {}; const activities: Record<string, any> = {}; const expected: Record<string, number> = {};
    let n = 0;
    for (let i = 0; i < 120; i++) {
      if (r() < 0.35) continue;
      const sport = r() < 0.6 ? 'run' : 'bike';
      const t = truthOf(r, sport);
      const way = ways[Math.floor(r() * ways.length)];
      const id = 'ref' + i; const date = day(i);
      const { st, act } = enter(t, way, { custom: true, id, date });
      const w = { ...st, date };
      customWorkouts[date] = [w];
      if (act) activities[act.id] = { ...act, date };
      // eigene Rechnung aus der Wahrheit des Generators (nicht aus den gespeicherten Feldern der App)
      const parts = refParts(t, way);
      // Dauer: wie gespeichert (Summe der Teile bzw. getippte Gesamtdauer); Pausen ohne Puls zählen wie Zone 1
      const min = refTotals(t, way).min;
      // Ø Puls: bei Gesamtwerten der getippte Ø Puls
      expected[date] = refLoad(sport, min, parts, t.hr);
      n++;
    }
    const state: any = { customWorkouts, activities, sessions: {}, profile: { thresholds: THR }, trend: [] };
    const entries = C.dailyLoadEntries(state, []);
    const byDate: Record<string, number> = {}; entries.forEach((e: any) => { byDate[e.date] = (byDate[e.date] || 0) + e.load; });
    const diffs: string[] = [];
    for (const [d, v] of Object.entries(expected)) if (Math.abs((byDate[d] ?? -1) - v) > 1) diffs.push(`${d}: App ${byDate[d]} / Gegenprobe ${v}`);
    expect(diffs, diffs.slice(0, 8).join('\n')).toEqual([]);
    expect(n).toBeGreaterThan(60);
    const app = C.ownLoadSeries(state, [], day(119));
    const ref = refSeries(byDate, app[0].date, day(119));
    for (const p of app) {
      expect(Math.abs(p.ctl - ref[p.date].ctl), p.date).toBeLessThanOrEqual(0.06);
      expect(Math.abs(p.atl - ref[p.date].atl), p.date).toBeLessThanOrEqual(0.06);
    }
  });

  it('Intervalle: Zeit in den Zonen ergibt mehr Last als der Ø Puls (harte Minuten zählen im Quadrat)', () => {
    const base = { id: 'iv', sport: 'run', title: 'Intervalle', completed: true, source: 'manual', date: '2026-12-01' };
    const iv = [{ sec: 900, hr: 135 }, ...Array.from({ length: 6 }, (_, i) => ({ sec: 180, hr: 172, ...(i < 5 ? { restSec: 120, restHr: 125 } : {}) })), { sec: 600, hr: 130 }];
    const sec = iv.reduce((a: number, x: any) => a + x.sec + (x.restSec || 0), 0);
    const avgHr = Math.round(iv.reduce((a: number, x: any) => a + x.sec * x.hr + (x.restSec || 0) * (x.restHr || 0), 0) / sec);
    const zone = { ...base, metrics: { min: String(sec / 60), hr: String(avgHr), intervals: iv }, metricsSrc: { intervals: 'manual', min: 'sections', hr: 'sections' } };
    const flat = { ...base, id: 'flat', metrics: { min: String(sec / 60), hr: String(avgHr) }, metricsSrc: { min: 'manual', hr: 'manual' } };
    const load = (w: any) => C.dailyLoadEntries({ customWorkouts: { '2026-12-01': [w] }, sessions: {}, activities: {}, profile: { thresholds: THR } }, [])[0].load;
    expect(load(zone)).toBeGreaterThan(load(flat));
  });

  it('Schwimmen und Kraft bleiben bei der bisherigen Rechnung (Anstrengung), auch mit Puls je Abschnitt', () => {
    const w = (sport: string) => ({ id: sport, sport, title: 'x', completed: true, source: 'manual', rpe: 5, metrics: { min: '40', hr: '150', sections: [{ part: 'warm', min: '10', hr: '120' }, { part: 'main', min: '30', hr: '160' }] }, metricsSrc: { sections: 'manual', min: 'sections' } });
    for (const sport of ['swim', 'strength']) {
      const l = C.dailyLoadEntries({ customWorkouts: { '2026-12-01': [w(sport)] }, sessions: {}, activities: {}, profile: { thresholds: THR } }, [])[0].load;
      expect(l, sport).toBe(Math.round(40 / 60 * (5 / 9) ** 2 * 100));
    }
  });
});
