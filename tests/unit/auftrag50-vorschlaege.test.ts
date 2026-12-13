/* Auftrag 50, Punkt 4: Vorschläge AA (Test-Felder aus der Uhr), AB (Verlauf der Tests gleicher Art), AC („Test fällig“ im Coach). */
import { describe, expect, test } from 'vitest';
import * as W from '../../shared/workouts';
import { parseFit } from '../../shared/activity/fit';
import { analyze } from '../../shared/activity/analyze';
import { testFromWatch, applyTestFill } from '../../shared/watchmap';
import { swimLapFit, intervalFit } from '../helpers/fit-encode';
import { textIssues } from '../../shared/texttidy';

const ctx: any = { css: 120, breast100: 165, crawl100: 120, pool: 25, runThrSec: 300, lthrRun: 170, lthrBike: 160, ftp: 230, gear: [] };
const sess = (spec: any, id = 't1') => ({ id, sport: spec.sport, ...W.build(spec) });

describe('AA: Test-Felder aus der Uhr', () => {
  test('Schwimmtest 400/200 m: Zeiten aus den Runden, Vorschau-Zeilen, nur leere Felder', () => {
    const s = sess(W.swimTest(ctx));
    // Einschwimmen 300 m, 400 m in 7:52, 5 min Pause, 200 m in 3:44, Ausschwimmen 100 m
    const a = { ...analyze(parseFit(swimLapFit('2026-12-08T07:00:00Z', [{ m: 300, secPer25: 40, rest: 60 }, { m: 400, secPer25: 29.5, rest: 300 }, { m: 200, secPer25: 28, rest: 90 }, { m: 100, secPer25: 42 }])), { source: 'healthfit' }), id: 'sw-test' };
    const r = testFromWatch(s, a, {});
    if (!r.ok) throw new Error(r.reason);
    expect(r.fill.values).toEqual({ css400: '7:52', css200: '3:44' });
    expect(r.fill.lines.map(l => `${l.label}: ${l.value}`)).toEqual(['Test A · Zeit für die ganzen 400 m: 7:52 min', 'Test B · Zeit für die ganzen 200 m: 3:44 min']);
    r.fill.lines.forEach(l => expect(textIssues(`${l.label}: ${l.value}`)).toEqual([]));
    // eigener Wert bleibt
    const st = applyTestFill({ completed: true, metrics: { css400: '7:40' }, metricsSrc: { css400: 'manual' } }, r.fill, a.id, 5);
    expect(st.metrics).toMatchObject({ css400: '7:40', css200: '3:44' });
    expect(st.testWatch).toEqual({ activityId: 'sw-test', at: 5, keys: ['css200'] });
  });

  test('Lauftest 30 min ohne Pausen (Runden-Taste): Ø Pace und Puls aus der Test-Runde', () => {
    const s = sess(W.runTest(ctx));
    const a = { ...analyze(parseFit(intervalFit('2026-12-08T07:00:00Z', 'run', { warm: 900, reps: [{ sec: 1800, speed: 1000 / 300, hr: 168, restSec: 0, restHr: 150 }], cool: 600, easySpeed: 2.8, easyHr: 135 })), { source: 'healthfit' }), id: 'run-test' };
    const r = testFromWatch(s, a, { runThrSec: 300, lthrRun: 170 });
    if (!r.ok) throw new Error(r.reason);
    expect(r.fill.values.testPace).toBe('5:00');
    expect(+r.fill.values.testHr).toBeGreaterThanOrEqual(166); expect(+r.fill.values.testHr).toBeLessThanOrEqual(170);
  });

  test('Rückfallwege: kein Test, keine Runden, Stück passt nicht zum Soll → nichts', () => {
    const plain = sess({ sport: 'swim', kind: 'endurance', ctx, steps: [{ part: 'main', reps: 4, m: 100, zone: 2, mode: 'crawl', restSec: 20 }] });
    expect(testFromWatch(plain, { sport: 'swim', laps: [] }, {})).toMatchObject({ ok: false, reason: 'kein Test' });
    expect(testFromWatch(sess(W.swimTest(ctx)), { sport: 'swim', laps: [] }, {})).toMatchObject({ ok: false });
    // nur 250 m statt 400 m geschwommen: Feld bleibt leer statt einer falschen Zeit
    const a = { ...analyze(parseFit(swimLapFit('2026-12-08T07:00:00Z', [{ m: 300, secPer25: 40, rest: 60 }, { m: 250, secPer25: 30, rest: 300 }, { m: 200, secPer25: 28, rest: 90 }, { m: 100, secPer25: 42 }])), { source: 'healthfit' }), id: 'sw-short' };
    const r = testFromWatch(sess(W.swimTest(ctx)), a, {});
    if (r.ok) expect(r.fill.values.css400).toBeUndefined();
  });
});

describe('AB: Verlauf der Tests gleicher Art', () => {
  // Auftrag 51 (Vorschlag AG): ab 4 Tests eine Kurve des Hauptwerts, oben = besser (Zeit umgedreht)
  test('AG: Kurve erst ab 4 Tests, älteste zuerst, schnellere Zeit liegt höher', async () => {
    const { testHistory } = await import('../../shared/fields');
    const t = (id: string) => ({ id, sport: 'swim', ...W.build(W.swimTest(ctx)) });
    const dates = ['2026-06-01', '2026-08-01', '2026-10-01', '2026-12-01'], times = ['8:30', '8:20', '8:25', '7:52'];
    const weeks = [{ days: dates.map((d, i) => ({ date: d, sessions: [t('k' + i)] })) }];
    const state = { sessions: Object.fromEntries(times.map((x, i) => ['k' + i, { completed: true, metrics: { css400: x, css200: '3:50' } }])) };
    const h = testHistory(state, weeks, '2026-12-10')[0];
    expect(h.curve!.label).toBe('Zeit für die ganzen 400 m');
    expect(h.curve!.up).toEqual([-510, -500, -505, -472]);
    expect(Math.max(...(h.curve!.up as number[]))).toBe(h.curve!.up[3]);
    expect(testHistory({ sessions: { ...state.sessions, k0: { completed: false } } }, weeks, '2026-12-10')[0].curve).toBeUndefined();
    expect(textIssues(h.curve!.label + ' (oben = besser)')).toEqual([]);
  });
  test('je Art die Tests mit Werten, neueste zuerst, Unterschied zum vorigen', async () => {
    const { testHistory } = await import('../../shared/fields');
    const t = (id: string) => ({ id, sport: 'swim', ...W.build(W.swimTest(ctx)) });
    const weeks = [{ days: [{ date: '2026-09-01', sessions: [t('a')] }, { date: '2026-10-20', sessions: [t('b')] }, { date: '2026-12-01', sessions: [t('c')] }, { date: '2026-12-20', sessions: [t('d')] }] }];
    const state = { sessions: { a: { completed: true, metrics: { css400: '8:10', css200: '3:55' } }, b: { completed: true, metrics: {} }, c: { completed: true, metrics: { css400: '7:52', css200: '3:44' } }, d: { completed: false } } };
    const h = testHistory(state, weeks, '2026-12-10');
    expect(h.map(x => x.key)).toEqual(['swim.css']);
    expect(h[0].rows.map(r => r.date)).toEqual(['2026-12-01', '2026-09-01']);
    expect(h[0].rows[0].values).toEqual([{ label: 'Zeit für die ganzen 400 m', value: '7:52 min' }, { label: 'Zeit für die ganzen 200 m', value: '3:44 min' }]);
    expect(h[0].rows[0].vs).toEqual(['18 s besser', '11 s besser']);
    expect(h[0].rows[1].vs).toEqual([]);
    [h[0].name, ...h[0].rows.flatMap(r => [...r.values.map(v => `${v.label} ${v.value}`), ...r.vs])].forEach(x => expect(textIssues(x), x).toEqual([]));
  });
});

describe('AC: „Test fällig“ im Coach', () => {
  const t = (id: string, spec: any) => ({ id, sport: spec.sport, ...W.build(spec) });
  test('letzter Lauftest vor mehr als 8 Wochen, keiner geplant → fällig; geplant oder kürzlich → nicht', async () => {
    const { testDue } = await import('../../shared/fields');
    const days = [{ date: '2026-09-20', sessions: [t('r1', W.runTest(ctx))] }, { date: '2026-11-01', sessions: [t('s1', W.swimTest(ctx))] }];
    const state = { sessions: { r1: { completed: true }, s1: { completed: true } } };
    const due = testDue(state, days, '2026-12-10', ['run', 'swim', 'bike']);
    expect(due.map(x => x.sport)).toEqual(['run']);
    expect(due[0]).toMatchObject({ last: '2026-09-20', weeks: 11, title: 'Lauftest fällig', text: 'Dein letzter Lauftest ist 11 Wochen her. Ein neuer Test hält deine Zonen aktuell.' });
    expect(textIssues(due[0].title)).toEqual([]); expect(textIssues(due[0].text)).toEqual([]);
    // ein geplanter Lauftest: nichts fällig
    expect(testDue(state, [...days, { date: '2026-12-20', sessions: [t('r2', W.runTest(ctx))] }], '2026-12-10', ['run'])).toEqual([]);
    // genau 8 Wochen: noch nicht; Sportart nicht gewählt bzw. nie getestet: nichts
    expect(testDue(state, days, '2026-11-15', ['run'])).toEqual([]);
    expect(testDue(state, days, '2026-12-10', ['bike'])).toEqual([]);
  });
  // Auftrag 51 (Vorschlag AF): passender Tag für „Test einplanen“ (gleiche Stelle wie der Test-Vorschlag ohne Wettkampfziel)
  test('AF: Test einplanen – harte Einheit zuerst, nichts Erledigtes/Festes/zu Kurzes, nicht in der Erholungswoche', async () => {
    const { testSlot } = await import('../../shared/coach/analysis');
    const s = (id: string, title: string, min: number, extra: any = {}) => ({ id, sport: 'run', title, plannedMinutes: min, ...extra });
    const wk = (start: string, rec: boolean, days: any[]) => ({ startDate: start, isRecoveryWeek: rec, days });
    const prof: any = { sports: ['run'], thresholds: { lthrRun: 170, thresholdPaceRunSec: 300 }, skills: {} };
    const weeks = [
      wk('2026-12-07', false, [{ date: '2026-12-11', sessions: [s('a', 'Lockerer Lauf 45 min', 45), s('b', 'Lauf kurz', 20)] }, { date: '2026-12-12', sessions: [s('c', 'Schwelle 3×10 min', 60, { hard: true, zone: 'Zone 4' }), s('f', 'Lauf fest', 50, { fixed: true })] }]),
      wk('2026-12-14', true, [{ date: '2026-12-15', sessions: [s('d', 'Intervalle', 50, { hard: true, zone: 'Zone 5' })] }])
    ];
    const r = testSlot(weeks, { sessions: {} }, prof, '2026-12-10', 'run', 'Letzter Test vor über 8 Wochen')!;
    expect(r.date).toBe('2026-12-12'); expect(r.from).toBe('Schwelle 3×10 min'); expect(r.title).toMatch(/Lauftest/);
    expect(r.adj).toMatchObject({ id: 'test-due-c', type: 'modify', sessionId: 'c', reason: 'Letzter Test vor über 8 Wochen' });
    // erledigt → nächste passende (locker, früher)
    expect(testSlot(weeks, { sessions: { c: { completed: true } } }, prof, '2026-12-10', 'run', 'x')!.adj.sessionId).toBe('a');
    // nichts Passendes
    expect(testSlot(weeks, { sessions: { a: { completed: true }, c: { completed: true } } }, prof, '2026-12-10', 'run', 'x')).toBeNull();
    const text = `Dein letzter Lauftest ist 11 Wochen her. Ein neuer Test hält deine Zonen aktuell. Vorschlag: „${r.from}“ am 12.12. wird zum ${r.title}.`;
    expect(textIssues(text, { title: 'Lauftest fällig', card: true })).toEqual([]);
  });
  test('kommt mit den anderen Hinweisen des Tages in eine Nachricht', async () => {
    const { foldNews } = await import('../../shared/coach/onemsg');
    const now = Date.parse('2026-12-10T12:00:00Z');
    const msgs: any = {
      'msg-stage-run.long-2026-12-10': { id: 'msg-stage-run.long-2026-12-10', at: now - 3 * 3600e3, date: '2026-12-10', kind: 'info', from: 'coach', title: 'Etappenziel erreicht', text: 'Lange Läufe: 90 min geschafft.' },
      'msg-testdue-run-2026-12-10': { id: 'msg-testdue-run-2026-12-10', at: now - 2 * 3600e3, date: '2026-12-10', kind: 'info', from: 'coach', title: 'Lauftest fällig', text: 'Dein letzter Lauftest ist 11 Wochen her. Ein neuer Test hält deine Zonen aktuell.' }
    };
    const ch = foldNews(msgs, now);
    const due = ch.find(m => m.id === 'msg-testdue-run-2026-12-10'); const host = ch.find(m => m.id === 'msg-stage-run.long-2026-12-10');
    expect(due.folded).toBe('msg-stage-run.long-2026-12-10');
    expect(host.text).toContain('Lauftest fällig: Dein letzter Lauftest ist 11 Wochen her.');
  });
});

// Auftrag 51 (Vorschlag AE): Rampentest-Wert aus dem Verlauf der Datei
describe('AE: Rampentest aus der Datei', () => {
  // 10 min Einfahren 120 W, dann Rampe 100 W + 20 W je Minute, Abbruch 30 s in Minute 16
  const recs = (() => { const r: any[] = []; let t = 0; for (; t < 600; t++) r.push({ t, power: 120 }); for (let k = 0; k < 15; k++) for (let s = 0; s < 60; s++) r.push({ t: t++, power: 100 + 20 * k }); for (let s = 0; s < 30; s++) r.push({ t: t++, power: 400 }); for (let s = 0; s < 300; s++) r.push({ t: t++, power: 90 }); return r; })();
  test('beste Minute = Ende der Rampe; zu kurz oder ohne Watt: nichts', async () => {
    const { bestPower60 } = await import('../../shared/activity/analyze');
    expect(bestPower60(recs)).toBe(390);
    expect(bestPower60(recs.slice(0, 120))).toBeNull();
    expect(bestPower60(recs.map(r => ({ ...r, power: null })))).toBeNull();
  });
  test('Test-Felder aus der Uhr: Rampentest bekommt die beste Minute, FTP = 75 %', async () => {
    const { testFromWatch } = await import('../../shared/watchmap');
    const planned = { id: 'rt', sport: 'bike', ...W.build(W.bikeRampTest(ctx)) };
    const laps = [{ n: 1, sec: 600, m: 5000, avgHr: 120, maxHr: 130, speed: 30, power: 120, kind: 'warmup' }, { n: 2, sec: 930, m: 9000, avgHr: 165, maxHr: 186, speed: 35, power: 250, kind: 'work' }, { n: 3, sec: 300, m: 2000, avgHr: 120, maxHr: 140, speed: 24, power: 90, kind: 'cooldown' }];
    const act: any = { id: 'a-rt', sport: 'bike', date: '2026-12-10', startMs: Date.parse('2026-12-10T17:00:00Z'), min: 31, laps, best60W: 390, avgPower: 200 };
    const r = testFromWatch(planned, act, {});
    expect(r.ok, r.reason).toBe(true);
    expect(r.fill!.values.testPower).toBe('390');
    // ohne Verlauf (ältere Aufzeichnung): Feld bleibt leer statt Ø der Rampe
    const r2 = testFromWatch(planned, { ...act, best60W: null }, {});
    expect(r2.ok ? r2.fill.values.testPower : undefined).toBeUndefined();
  });
});
