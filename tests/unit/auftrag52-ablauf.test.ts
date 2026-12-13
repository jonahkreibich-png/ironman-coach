/* Auftrag 52, Teil 3: Fehlerart P3 „Teil des Ablaufs doppelt“ – Nutzer 1, Lauf 13.12.: unter 3 × 1 km stand noch „Hauptteil 22,4 min“.
   Prüfer: kein Teil des Ablaufs ist doppelt angezeigt oder gezählt – über viele Einheiten und Datenquellen (Uhr-Runden, Auto-Runden,
   von Hand eingetragene Intervalle, gespeicherter Hauptteil). */
import { describe, test, expect } from 'vitest';
import * as W from '../../shared/workouts';
import { buildAblauf, mainDuplicate } from '../../shared/ablauf';
import { applyDoubtFix } from '../../shared/validate';
import { totalsFromSections } from '../../shared/sections';

const thr = { lthrRun: 170, lthrBike: 160, thresholdPaceRunSec: 330 } as any;
const ctx = { runThrSec: 330, lthrRun: 170, lthrBike: 160, css: 120, crawl100: 130, breast100: 150, pool: 25, bikeKmh: 28 } as any;
const unit = (spec: any) => { const b = W.build(spec); return { id: 'u', date: '2026-12-13', sport: spec.sport, title: b.title, plannedMinutes: b.plannedMinutes, spec: b.spec }; };
const num = (x: string) => parseFloat(x.replace(',', '.'));
/** angezeigte Dauer einer Zeile in Sekunden („22,4 min“, „5:20 min“, „1 km in 5:20 min“) */
function shownSec(ist: string): number {
  const m = /(\d+):(\d{2}) min/.exec(ist); if (m) return +m[1] * 60 + +m[2];
  const n = /([\d,]+) min/.exec(ist); return n ? num(n[1]) * 60 : 0;
}
/** Prüfer: nichts doppelt angezeigt, Summe der Zeilen nicht über der Dauer der Aufzeichnung */
function noDuplicates(ab: any, actSec: number | null, label: string) {
  const ist = ab.items.flatMap((i: any) => (i.kind === 'set' ? i.reps.map((r: any) => r.ist) : [i.ist])).filter(Boolean);
  const hasSet = ab.items.some((i: any) => i.kind === 'set' && i.reps.some((r: any) => r.ist));
  expect(hasSet && ab.items.some((i: any) => i.kind === 'sec' && i.part === 'main' && i.ist), `${label}: Hauptteil neben Intervallen`).toBe(false);
  // gleiche Werte zweimal: Aufwärmen bzw. Ausklang zusätzlich als Satz (gleiche Dauer ±5 %, gleiche Pace und gleicher Puls)
  const key = (x: string) => ({ sec: shownSec(x), pace: (/(\d+:\d{2})\/km/.exec(x) || [])[1] || '', hr: (/Puls (\d+)/.exec(x) || [])[1] || '' });
  const secs = ab.items.filter((i: any) => i.kind === 'sec' && i.ist).map((i: any) => key(i.ist));
  for (const i of ab.items.filter((x: any) => x.kind === 'set')) for (const r of i.reps) if (r.ist) {
    const k = key(r.ist);
    expect(secs.some((s: any) => s.sec && Math.abs(s.sec - k.sec) <= s.sec * 0.05 && s.pace === k.pace && s.hr === k.hr), `${label}: ${r.ist} doppelt`).toBe(false);
  }
  if (actSec) expect(ist.reduce((a: number, x: string) => a + shownSec(x), 0), `${label}: Summe der Zeilen`).toBeLessThanOrEqual(actSec + 60);
}
// Aufzeichnung mit Uhr-Runden: Einlaufen, Wiederholungen mit Pausen, Auslaufen (so wie die Uhr von Nutzer 1 am 13.12.)
function watchRun(reps: number, workSec: number, restSec: number, auto = false) {
  const laps: any[] = [{ n: 1, sec: 406, m: 1000, avgHr: 138, kind: auto ? 'steady' : 'warmup' }];
  for (let i = 0; i < reps; i++) { laps.push({ sec: workSec, m: Math.round(workSec / 320 * 1000), avgHr: 162, kind: auto ? 'steady' : 'work' }); if (restSec) laps.push({ sec: restSec, m: 300, avgHr: 150, kind: auto ? 'steady' : 'rest' }); }
  laps.push({ sec: 383, m: 999, avgHr: 156, kind: auto ? 'steady' : 'cooldown' });
  const sec = laps.reduce((a, l) => a + l.sec, 0);
  return { id: 'a', sport: 'run', date: '2026-12-13', min: sec / 60, km: laps.reduce((a, l) => a + l.m, 0) / 1000, avgHr: 157, laps, pattern: { type: 'intervals', from: 'watch', reps } };
}

describe('P3: Hauptteil bzw. Teil des Ablaufs nicht doppelt', () => {
  test('Nutzer 1, Lauf 13.12. (Extra-Einheit, 3 × 1 km von der Uhr): kein „Hauptteil“ unter den Intervallen', () => {
    const act = watchRun(3, 320, 128); const st = { completed: true, activityId: 'a', metrics: { min: '36', km: '6.02' } };
    const ab = buildAblauf({ sport: 'run' }, st, act, thr, 'run', { done: true });
    expect(ab.items.filter(i => i.kind === 'sec').map((i: any) => i.part)).toEqual(['warm', 'cool']);
    noDuplicates(ab, act.min * 60, '13.12.');
  });
  const plans: [string, any][] = [['Intervalle 5×3 min', W.runIntervals(ctx, 5, 3, 2)], ['Schwelle 3×8 min', W.runIntervals(ctx, 3, 8, 2, 4)], ['Tempo 20 min', W.runTempo(ctx, 20)], ['Lockerer Lauf', W.runEasy(ctx, 40)], ['Langer Lauf', W.runLong(ctx, 80)]];
  test.each(plans)('geplant %s mit Uhr-Runden, Auto-Runden und von Hand: nichts doppelt', (name, spec) => {
    const s = unit(spec);
    for (const [k, act] of [['Runden', watchRun(5, 180, 120)], ['Auto-Runden', watchRun(5, 320, 0, true)], ['3×1 km', watchRun(3, 320, 128)]] as [string, any][]) {
      const st = { completed: true, activityId: 'a', metrics: {} };
      noDuplicates(buildAblauf(s, st, act, thr, 'run', { done: true }), act.min * 60, `${name} ${k}`);
    }
  });
  test('gespeicherter Hauptteil neben Intervallen der Uhr (Nutzer 1, Tempolauf 4.12.): nicht angezeigt, nicht gezählt, Bereinigen mit Vorschau', () => {
    const act = { id: 'a', sport: 'run', min: 35, km: 6, laps: [{ kind: 'warmup', sec: 410, m: 1000, avgHr: 135 }, { kind: 'work', sec: 1681, m: 4999, avgHr: 166 }], pattern: { type: 'tempo', from: 'watch', reps: 1 } };
    const st: any = { completed: true, activityId: 'a', metrics: { sections: [{ part: 'warm', km: '1', min: '6.8333', pace: '6:50', hr: '135' }, { part: 'main', km: '5', min: '28', pace: '5:36', hr: '166' }] }, metricsSrc: { sections: 'manual' } };
    const ab = buildAblauf({ sport: 'run' }, st, act, thr, 'run', { done: true });
    noDuplicates(ab, 35 * 60, '4.12.');
    const dup = mainDuplicate({ sport: 'run' }, st, act, thr, 'run'); expect(dup).toBe('28 min · 5 km · 5:36/km · Puls 166');
    const fixed = applyDoubtFix(st.metrics, 'dropMain', '');
    expect(fixed.sections.find((r: any) => r.part === 'main')).toEqual({ part: 'main', off: true });
    expect(mainDuplicate({ sport: 'run' }, { ...st, metrics: fixed }, act, thr, 'run')).toBeNull();
  });
  test('Summe: Hauptteil wird neben Intervallen nicht mitgezählt', () => {
    const rows = [{ part: 'warm', min: '10' }, { part: 'main', min: '30' }, { part: 'cool', min: '5' }] as any;
    const iv = [{ sec: 300 }, { sec: 300 }, { sec: 300 }];
    const t = totalsFromSections(rows, 'run', iv as any);
    expect(num(String(t.min))).toBeLessThan(10 + 30 + 5);
  });
  test('Soll des Hauptteils gerundet (kein „19.833333333333336 min“)', () => {
    const s = unit({ ...W.runEasy(ctx, 35), steps: [{ part: 'warm', min: 10, zone: 1 }, { part: 'main', min: 15, zone: 2 }, { part: 'main', reps: 5, min: 1 / 6, zone: 3, restMin: 1 }, { part: 'cool', min: 5, zone: 1 }] });
    const ab = buildAblauf(s, { completed: false }, null, thr, 'run');
    for (const i of ab.items) if (i.kind === 'sec') expect((i as any).soll).not.toMatch(/\d\.\d{3}/);
  });
});
