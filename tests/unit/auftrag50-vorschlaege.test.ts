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
    expect(r.fill.lines.map(l => `${l.label}: ${l.value}`)).toEqual(['Test A · Zeit 400 m: 7:52 min', 'Test B · Zeit 200 m: 3:44 min']);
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
  test('je Art die Tests mit Werten, neueste zuerst, Unterschied zum vorigen', async () => {
    const { testHistory } = await import('../../shared/fields');
    const t = (id: string) => ({ id, sport: 'swim', ...W.build(W.swimTest(ctx)) });
    const weeks = [{ days: [{ date: '2026-09-01', sessions: [t('a')] }, { date: '2026-10-20', sessions: [t('b')] }, { date: '2026-12-01', sessions: [t('c')] }, { date: '2026-12-20', sessions: [t('d')] }] }];
    const state = { sessions: { a: { completed: true, metrics: { css400: '8:10', css200: '3:55' } }, b: { completed: true, metrics: {} }, c: { completed: true, metrics: { css400: '7:52', css200: '3:44' } }, d: { completed: false } } };
    const h = testHistory(state, weeks, '2026-12-10');
    expect(h.map(x => x.key)).toEqual(['swim.css']);
    expect(h[0].rows.map(r => r.date)).toEqual(['2026-12-01', '2026-09-01']);
    expect(h[0].rows[0].values).toEqual([{ label: 'Zeit 400 m', value: '7:52 min' }, { label: 'Zeit 200 m', value: '3:44 min' }]);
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
