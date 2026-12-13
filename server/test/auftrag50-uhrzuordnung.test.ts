/* Auftrag 50, Punkt 2: Uhr-Zuordnung beim Einlesen über den Server – Schalter in den Server-Einstellungen (ohne Update umschaltbar),
   eigene Einträge bleiben, Vorschau „Passt / Anpassen“ wartet. */
import { test, expect, describe, afterEach } from 'vitest';
import { makeEnv, call } from './multiuser.test';
import { swimLapFit } from '../../tests/helpers/fit-encode';
import { setWatchMapOn } from '../../shared/intervals';

afterEach(() => setWatchMapOn(true));
const DAY = '2026-12-05';
const STEPS = [{ part: 'warm', m: 200, zone: 1, mode: 'breast' }, { part: 'main', reps: 4, m: 100, zone: 2, mode: 'crawl', restSec: 25 }, { part: 'cool', m: 100, zone: 1, mode: 'breast' }];
const swim = (id: string) => ({ id, sport: 'swim', title: 'Schwimmen 4 × 100 m', plannedMinutes: 30, plannedKm: 0.7, spec: { sport: 'swim', kind: 'endurance', ctx: { css: 150, breast100: 165, crawl100: 150, pool: 25, gear: [] }, steps: STEPS } });
const FILE = swimLapFit(DAY + 'T07:00:00Z', [{ m: 200, secPer25: 40, stroke: 2, rest: 40 }, { m: 100, secPer25: 40, rest: 25 }, { m: 50, secPer25: 38, rest: 12 }, { m: 50, secPer25: 40, rest: 25 }, { m: 100, secPer25: 40, rest: 25 }, { m: 100, secPer25: 41, rest: 40 }, { m: 100, secPer25: 45, stroke: 2 }]);

async function setup(st: any = null) {
  const env = makeEnv({ PUBLIC_URL: 'https://app.test' });
  const { token } = (await call(env, 'POST', '/api/setup', { name: 'iPhone' })).data;
  await call(env, 'POST', '/api/sync', { since: 0, changes: [
    { kind: 'plan', key: 'main', data: { meta: {}, weeks: [{ weekNumber: 1, startDate: '2026-11-30', days: [{ date: DAY, sessions: [swim('sw1')] }] }] }, updatedAt: 1 },
    ...(st ? [{ kind: 'session', key: 'sw1', data: st, updatedAt: 2 }] : [])
  ] }, token);
  return { env, token };
}
const upload = async (env: any, token: string) => (await (await import('../src/index')).default.fetch(new Request('http://x/api/import/file?name=Schwimmen.fit', { method: 'POST', body: FILE, headers: { Authorization: 'Bearer ' + token } }), env, { waitUntil() {} })).status;
const session = async (env: any, token: string) => ((await call(env, 'POST', '/api/sync', { since: 0, changes: [] }, token)).data.records as any[]).find(r => r.kind === 'session' && r.key === 'sw1')?.data;

describe('Einlesen über den Server', () => {
  test('Schalter an (Standard): Uhrdaten auf dem Ablauf, 50 + 50 m mit kurzer Pause = eine 100-m-Wiederholung, Vorschau wartet', async () => {
    const { env, token } = await setup();
    expect((await call(env, 'GET', '/api/me', null, token)).data.flags).toEqual({ watchMap: true });
    expect(await upload(env, token)).toBe(200);
    const st = await session(env, token);
    expect(st.completed).toBe(true);
    expect(st.metricsSrc.intervals).toBe('watchmap');
    expect(st.watchMap).toMatchObject({ pending: true, within10: true, done: 700, planned: 700 });
    expect(st.metrics.intervals.map((r: any) => r.m)).toEqual([100, 100, 100, 100]);
    expect(st.metrics.intervals[1].parts).toEqual([50, 50]);
    expect(st.asPlanned).toBe(true);
  });
  test('Schalter aus (Betreiber, ohne Update): Einlesen wie bisher, App bekommt den Schalter über /api/me', async () => {
    const { env, token } = await setup();
    expect((await call(env, 'POST', '/api/admin/flags', { watchMap: false }, token)).data).toEqual({ watchMap: false });
    expect((await call(env, 'GET', '/api/me', null, token)).data.flags).toEqual({ watchMap: false });
    expect(await upload(env, token)).toBe(200);
    const st = await session(env, token);
    expect(st.completed).toBe(true);
    expect(st.watchMap).toBeUndefined(); expect((st.metricsSrc || {}).intervals).not.toBe('watchmap');
    expect((await call(env, 'POST', '/api/admin/flags', { watchMap: true }, token)).data).toEqual({ watchMap: true });
  });
  test('eigene Einträge im Ablauf werden nie überschrieben', async () => {
    const own = { completed: true, metrics: { intervals: [{ ti: 0, m: 100, sec: 160 }] }, metricsSrc: { intervals: 'manual' }, metricsManual: { intervals: true } };
    const { env, token } = await setup(own);
    expect(await upload(env, token)).toBe(200);
    const st = await session(env, token);
    expect(st.metrics.intervals).toEqual(own.metrics.intervals); expect(st.metricsSrc.intervals).toBe('manual'); expect(st.watchMap).toBeUndefined();
  });
});

// Auftrag 51 (Vorschlag AD): gespeicherte Aufzeichnung ohne Lage je Bahn (wie vor Auftrag 50) + dieselbe Datei noch einmal
describe('Lage je Bahn nachtragen (AD)', () => {
  test('nur Lage/Züge kommen in die gespeicherte Aufzeichnung, Einheit und Zuordnung bleiben, Meldung zählt sie', async () => {
    const { env, token } = await setup();
    expect(await upload(env, token)).toBe(200);
    const recs = async () => (await call(env, 'POST', '/api/sync', { since: 0, changes: [] }, token)).data.records as any[];
    const a0 = (await recs()).find(r => r.kind === 'activity')!;
    expect(a0.data.laps.some((l: any) => l.lens && l.lens.length)).toBe(true);
    const old = { ...a0.data, laps: a0.data.laps.map((l: any) => { const { lens, stroke, ...x } = l; return x; }) };
    await call(env, 'POST', '/api/sync', { since: 0, changes: [{ kind: 'activity', key: a0.key, data: old, updatedAt: Date.now() }] }, token);
    expect((await recs()).find(r => r.kind === 'activity' && r.key === a0.key)!.data.laps.some((l: any) => l.lens)).toBe(false);
    const st0 = await session(env, token);
    const res = await (await import('../src/index')).default.fetch(new Request('http://x/api/import/file?name=Schwimmen.fit', { method: 'POST', body: FILE, headers: { Authorization: 'Bearer ' + token } }), env, { waitUntil() {} } as any);
    const body: any = await res.json();
    expect(body).toMatchObject({ activities: 0, lengths: 1 });
    const a1 = (await recs()).find(r => r.kind === 'activity' && r.key === a0.key)!;
    expect(a1.data.laps.map((l: any) => l.lens)).toEqual(a0.data.laps.map((l: any) => l.lens));
    expect({ ...a1.data, laps: null }).toEqual({ ...old, laps: null });
    expect(await session(env, token)).toEqual(st0);
    // ein drittes Mal: nichts mehr zu ergänzen
    const again: any = await (await (await import('../src/index')).default.fetch(new Request('http://x/api/import/file?name=Schwimmen.fit', { method: 'POST', body: FILE, headers: { Authorization: 'Bearer ' + token } }), env, { waitUntil() {} } as any)).json();
    expect(again.lengths || 0).toBe(0); expect(again.duplicates).toBe(1);
  });
});
