/* Auftrag 52, Teil 1a: Fehlerart E1 „Pace statt Zeit bzw. Einheit verwechselt“.
   Nutzer 1 (Kraul-Check 8.12.): „Zeit 200 m Brust“ = 2:31 (Pace pro 100 m, Uhr 5:02) → Brust-Tempo 1:16/100 m;
   „Ø Zeit pro 25 m“ = 1:54 (Pace pro 100 m statt etwa 0:29). Prüfer über ALLE Zeit- und Pace-Felder aller Tests. */
import { describe, test, expect } from 'vitest';
import * as W from '../../shared/workouts';
import { testGuide } from '../../shared/testguide';
import { testUpdateFor, testValueDoubts, testFixOffers, applyTestFix, applyTestUpdate, testResult, TEST_TIME_FIELDS, TEST_LIMITS } from '../../shared/fields';
import { timeSpecOf } from '../../shared/validate';
import { textIssues } from '../../shared/texttidy';

const ctx = { runThrSec: 330, lthrRun: 170, lthrBike: 160, css: 120, crawl100: 130, breast100: 150, pool: 25, bikeKmh: 28 } as any;
const unit = (id: string, spec: any, date = '2026-12-08') => { const b = W.build(spec); return { id, date, sport: spec.sport, title: b.title, plannedMinutes: b.plannedMinutes, spec: b.spec }; };
const ALL: [string, any][] = [
  ['swim.check', W.swimCheck(ctx, null)], ['swim.css', W.swimTest(ctx)], ['swim.t30', W.swimT30Test(ctx)], ['run.30', W.runTest(ctx)], ['run.5k', W.run5kTest(ctx)],
  ['bike.20', W.bikeTest(ctx)], ['bike.2x8', W.bike2x8Test(ctx)], ['bike.ramp', W.bikeRampTest(ctx)]
];
const weeksOf = (s: any) => [{ days: [{ date: s.date, sessions: [s] }] }];
const mmss = (x: number) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`;

// Nutzer 1: Profil und Einheit wie in der Kopie vom 13.12. (Werte gekürzt)
const P1 = { thresholds: { lthrRun: 170, thresholdPaceRunSec: 339, cssSec: 151, source: 'Trend' }, skills: { swimCrawl: 'some', swimCrawlM: 100, swimPaceCrawl: 159, swimPaceBreast: 169 }, appliedTests: [] as string[], testLog: [] as any[] };
function user1() {
  const s = unit('g261027w7-di-2', W.swimCheck(ctx, null));
  const g = testGuide(s)!; const b = g.parts[1].step, c = g.parts[2].step;
  const iv = [26, 31, 31, 27].map((sec, i) => ({ ti: i, set: b, full: true, m: 25, stroke: 'crawl', sec, by: { m: 'u', pace100: 'u', sec: 'c' } }));
  iv.push({ ti: 4, set: c, full: true, m: 200, stroke: 'breast', sec: 302, by: { m: 'u', pace100: 'u', sec: 'c' } } as any);
  const st = { completed: true, metrics: { longestCrawl: '100', crawl25: '1:54', breast200: '2:31', spl: '12.6', intervals: iv } };
  return { s, state: { sessions: { [s.id]: st }, activities: {} } };
}

describe('E1: Pace statt Zeit – Nutzer 1 nachgestellt', () => {
  test('Rückfrage mit beiden Lesarten, Korrektur mit einem Antippen', () => {
    const { s, state } = user1();
    const d = testValueDoubts(s, state.sessions[s.id], null, P1);
    const br = d.find(x => x.key === 'breast200')!; const cr = d.find(x => x.key === 'crawl25')!;
    expect(br.fix!.value).toBe('5:02'); expect(br.text).toContain('Meinst du 5:02'); expect(br.text).toContain('2:31 war pro 100 m');
    expect(cr.fix!.value).toBe('0:29');
    for (const x of d) expect(textIssues(x.text)).toEqual([]);
  });
  test('nicht still übernehmen – auch „Übernehmen“ übernimmt den verwechselten Wert nicht', () => {
    const { s, state } = user1();
    expect(testUpdateFor(state, P1, s, s.date)).toBeNull();
    const f = testUpdateFor(state, P1, s, s.date, { force: true })!;
    expect(f.thresholds.breast100Sec).toBeUndefined(); expect(f.thresholds.crawl25Sec).toBeUndefined();
  });
  test('nach der Korrektur: Brust etwa 2:31/100 m (nicht 1:16)', () => {
    const { s, state } = user1();
    state.sessions[s.id].metrics.breast200 = '5:02'; state.sessions[s.id].metrics.crawl25 = '0:29';
    const u = testUpdateFor(state, P1, s, s.date)!;
    expect(u.thresholds.breast100Sec).toBe(151); expect(u.thresholds.crawl25Sec).toBe(29);
  });
  test('„stimmt so“ (st.testOk) hebt die Rückfrage auf', () => {
    const { s, state } = user1(); (state.sessions[s.id] as any).testOk = ['breast200', 'crawl25'];
    expect(testValueDoubts(s, state.sessions[s.id], null, P1)).toEqual([]);
  });
  test('schon übernommen (alter Stand): Korrektur mit Vorschau, alte Werte aus testLog.before', () => {
    const { s, state } = user1();
    // so wurde es am 12.12. übernommen (alte Regel ohne Prüfer): Brust-Tempo 1:16
    const wrong = applyTestUpdate(P1, { sport: 'swim', sessionId: s.id, date: '2026-12-12', thresholds: { breast100Sec: 76 }, skills: { swimCrawlM: 100, swimCrawl: 'some' }, text: '', title: '' });
    const o = testFixOffers(state, weeksOf(s), wrong, '2026-12-13');
    expect(o).toHaveLength(1);
    expect(o[0].preview).toContain('Brust-Tempo 1:16/100 m → 2:31/100 m');
    const r = applyTestFix(state, weeksOf(s), wrong, s.id, '2026-12-13')!;
    expect(r.profile.thresholds.breast100Sec).toBe(151);
    expect(r.st.metrics.breast200).toBe('5:02'); expect(r.st.metricsSrc.breast200).toBe('manual');
    // danach kein Angebot mehr, Rückgängig führt auf den Stand vor dem Test (ohne Brust-Tempo)
    const state2 = { ...state, sessions: { [s.id]: r.st } };
    expect(testFixOffers(state2, weeksOf(s), r.profile, '2026-12-13')).toEqual([]);
    expect(r.profile.testLog.find((x: any) => x.id === s.id).before.thresholds.breast100Sec).toBeNull();
  });
});

describe('E1-Prüfer über alle Testfelder', () => {
  const prof = { thresholds: { lthrRun: 170, lthrBike: 160, thresholdPaceRunSec: 330, cssSec: 120, ftp: 220, crawl25Sec: 30 }, skills: { swimPaceBreast: 160 } };
  test('jedes Zeit-, Pace- und Hauptfeld eines Tests ist im Prüfer erfasst (mit Grenzen)', () => {
    for (const [key, spec] of ALL) for (const f of testGuide(unit('t', spec))!.parts.flatMap(p => p.fields)) {
      if (f.kind === 'pace' || timeSpecOf(f.key)) { expect(TEST_TIME_FIELDS[f.key], `${key} ${f.key}`).toBeTruthy(); expect(TEST_LIMITS[f.key], `${key} ${f.key}`).toBeTruthy(); }
      if (['testPower', 'testHr', 'testSpeed', 't30m'].includes(f.key)) expect(TEST_LIMITS[f.key], `${key} ${f.key}`).toBeTruthy();
    }
  });
  // Für jedes Feld mit anderer Lesart: Wert in der falschen Einheit eintragen → Rückfrage mit dem richtigen Wert
  const cases: [string, string, number][] = [['swim.check', 'crawl25', 30], ['swim.check', 'breast200', 300], ['swim.css', 'css400', 480], ['swim.css', 'css200', 230]];
  test.each(cases)('%s %s: Pace pro 100 m statt Zeit → Rückfrage', (_k, key, truth) => {
    const spec = ALL.find(a => a[0] === _k)![1]; const s = unit('x', spec);
    const wrong = truth / TEST_TIME_FIELDS[key].alt!.f;
    const st = { completed: true, metrics: { [key]: mmss(wrong) } };
    const d = testValueDoubts(s, st, null, prof).find(x => x.key === key)!;
    expect(d, key).toBeTruthy(); expect(d.fix!.value).toBe(mmss(truth));
    expect(testUpdateFor({ sessions: { x: st } }, prof, s, s.date)).toBeNull();
    // richtig eingetragen: keine Rückfrage
    expect(testValueDoubts(s, { completed: true, metrics: { [key]: mmss(truth) } }, null, prof).filter(x => x.key === key)).toEqual([]);
  });
  test('unmögliche Werte nie übernehmen (auch nicht mit „Übernehmen“)', () => {
    const s = unit('x', W.swimTest(ctx)); const st = { completed: true, metrics: { css400: '3:20', css200: '1:30' } };
    expect(testValueDoubts(s, st, null, {}).map(d => d.key)).toContain('css400');
    const f = testUpdateFor({ sessions: { x: st } }, {}, s, s.date, { force: true });
    expect(f && f.thresholds.cssSec).toBeFalsy();
  });
  test('Lauf: Pace weicht von der Uhr-Runde ab → Rückfrage mit dem Wert der Uhr', () => {
    const s = unit('r', W.runTest(ctx)); const act = { laps: [{ kind: 'work', sec: 1800, m: 5800, avgHr: 172 }] };
    const st = { completed: true, activityId: 'a', metrics: { testPace: '4:30', testHr: '172' } }; // 13 % neben der Runde
    const d = testValueDoubts(s, st, act, prof).find(x => x.key === 'testPace')!;
    expect(d.text).toContain('Deine Uhr zeigt 5:10'); expect(d.fix!.value).toBe('5:10');
  });
  test('mehr als 20 % neben den eigenen Werten → erst fragen, nach „Übernehmen“ ändern', () => {
    const s = unit('c', W.swimTest(ctx)); const st = { completed: true, metrics: { css400: '6:00', css200: '2:40' } }; // CSS 1:40 statt 2:00 (−17 %) → ok
    expect(testUpdateFor({ sessions: { c: st } }, prof, s, s.date)).not.toBeNull();
    const st2 = { completed: true, metrics: { css400: '5:40', css200: '2:50' } }; // CSS 1:25 (−29 %)
    const state2 = { sessions: { c: st2 } };
    expect(testUpdateFor(state2, prof, s, s.date)).toBeNull();
    expect(testUpdateFor(state2, prof, s, s.date, { force: true })!.thresholds.cssSec).toBe(85);
    const r = testResult(state2, weeksOf(s), prof, s, s.date)!; expect(r.status).toBe('offer'); expect(r.unusual).toBe(true);
  });
});

/* Teil 1b: offene Test-Teile (so weit bzw. so lange wie möglich) haben keine Soll-Meter bzw. -Minuten; die Summe ist „ca.“.
   Prüfer über alle Test-Arten (Fehlerart E2 „offener Test mit fester Zielzahl“). */
import { structureOf } from '../../shared/coach/explain';
import { plannedIntervals } from '../../shared/intervals';
import { repSoll } from '../../shared/ablauf';
import { testPartLine, openTotals, testEveText } from '../../shared/testguide';
describe('E2: kein offener Test-Teil zeigt eine feste Zielzahl', () => {
  const kinds: [string, any][] = [...ALL, ['swim.check 100 m', W.swimCheck(ctx, null, undefined, 100)], ['swim.check 25 m', W.swimCheck(ctx, null, undefined, 25)], ['swim.check 400 m', W.swimCheck(ctx, null, undefined, 400)]];
  test.each(kinds)('%s', (key, spec) => {
    const s = unit('o', spec); const g = testGuide(s)!; const o = openTotals(s);
    const lines = structureOf(s, { thresholds: { lthrRun: 170, lthrBike: 160 } } as any, '2026-12-01')!.parts.flatMap((p: any) => p.lines);
    const iv = plannedIntervals(s, { lthrRun: 170, lthrBike: 160 } as any);
    for (const p of g.parts.filter(x => x.open)) {
      // Anleitung: nur die Beschreibung des Teils, keine angehängte Zahl
      expect(lines, `${key} ${p.letter}`).toContain(testPartLine(p));
      expect(W.stepText(s.spec, s.spec.steps[p.step])).toBe(testPartLine(p));
      // Ablauf: kein Soll für die offene Größe
      for (const t of iv.filter((x: any) => x.test === p.letter)) {
        if (o.dist && s.sport === 'swim') expect(t.m, `${key} m`).toBeNull();
        if (o.time) expect(t.sec, `${key} sec`).toBeNull();
        expect(repSoll(t as any, s.sport)).toBe(`Test ${p.letter} · ${p.size}`);
      }
    }
    // Summe als „ca.“
    const desc = String(W.build(spec).description || '');
    if (o.dist && s.sport === 'swim') expect(desc).toMatch(/Summe: ca\. /);
    if (o.time && s.sport !== 'swim') expect(desc).toMatch(/Gesamt: ca\. /);
    const eve = testEveText(s)!; for (const p of g.parts.filter(x => x.open)) expect(eve.body).toContain(`${p.letter}: ${p.size}`);
  });
  test('Kraul so weit wie möglich: Schätzung aus dem Können (Nutzer 1: 100 m, nicht höchstens 50 m)', () => {
    expect(W.swimCheck(ctx, null, undefined, 100).steps[1].m).toBe(100);
    expect(W.swimCheck(ctx, null, undefined, 25).steps[1].m).toBe(25);
  });
});
