/* Auftrag 47, Punkt 3: höchstens eine Mitteilung am Morgen (Ampel und Plan zusammen), nicht vor der eingestellten Zeit; Ring- und Uhr-Werte
   werden abgewartet; „Morgenwerte fehlen“ nur für Nutzer, die sie von Hand eintragen, höchstens 2 Tage in Folge. */
import { test, expect, beforeEach, afterEach } from 'vitest';
import { makeEnv, call } from './multiuser.test';
import { notifyTick, queueWarning, setPushOverride, morningSource } from '../src/notify';
import * as C from '../../shared/core';

const MON = '2026-11-30'; const add = C.addDays;
const run = (i: number) => ({ id: 'r' + i, sport: 'run', title: ['Lockerer Lauf 40 min', 'Lauf 35 min mit Steigerungen', 'Langer Lauf 60 min'][i % 3], plannedMinutes: 40, zone: 'Zone 2' });
const ring = (date: string) => ({ date, sleepHours: 7.5, hrv: 70, restingHR: 48, _src: { sleepHours: 'oura', hrv: 'oura', restingHR: 'manual' } });
const hand = (date: string) => ({ date, sleepHours: 7.5, restingHR: 48, _src: { sleepHours: 'manual', restingHR: 'manual' } });
const past = (mk: (d: string) => any, until: string, n = 20) => Array.from({ length: n }, (_, i) => mk(add(until, i - n)));
const L = (trend: any[], days = 10): any => ({ plan: {}, profile: { birthYear: 2000, thresholds: {}, sports: ['run'] }, goals: [], state: { sessions: {}, activities: {}, trend, settings: { readiness: {}, notify: { types: { evening: false, eveEarly: false, weekly: false, food: false } } }, adjustments: {}, illnessPeriods: [], customWorkouts: {}, nutrition: {}, weekNotes: {} },
  baseWeeks: [{ weekNumber: 1, startDate: MON, days: Array.from({ length: days }, (_, i) => ({ date: add(MON, i), sessions: [run(i)] })) }], planMeta: {} });

let sent: any[] = []; let now = '';
beforeEach(() => { sent = []; setPushOverride(async (_s: any, m: any) => { sent.push({ ...m, at: now }); return { ok: true, status: 201 }; }); });
afterEach(() => setPushOverride(null));
async function env0() {
  const env: any = makeEnv({ VAPID_PRIVATE_JWK: '{}' }); await call(env, 'POST', '/api/setup', { name: 'iPhone' });
  env.DB.db.prepare('INSERT INTO push_subs (id, device_id, endpoint, p256dh, auth, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?, 1)').run('p', env.DB.db.prepare('SELECT id FROM devices').get().id, 'https://x', 'k', 'a', Date.now());
  return env;
}
/** Tag durchgehen (alle 5 Minuten bis 14 Uhr); stateAt liefert den Stand zur Minute */
async function day(env: any, date: string, stateAt: (min: number) => any, onMin?: (min: number) => Promise<void>) {
  const t0 = Date.parse(date + 'T00:00:00+01:00');
  for (let m = 0; m < 14 * 60; m += 5) {
    now = `${date} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    if (onMin) await onMin(m);
    await notifyTick(env, 1, { state: stateAt(m), now: t0 + m * 60000, berlin: { date, hour: Math.floor(m / 60), minute: m % 60, dow: new Date(date + 'T12:00:00Z').getUTCDay() } });
  }
}
const texts = () => sent.map(s => `${s.at.slice(11)} ${s.title} | ${s.body}`);

test('Quelle der Morgenwerte: Ring/Uhr, von Hand oder keine', () => {
  expect(morningSource(past(ring, MON), MON)).toBe('auto'); expect(morningSource(past(hand, MON), MON)).toBe('manual'); expect(morningSource([], MON)).toBe('none');
  expect(morningSource(past(d => ({ date: d, hrv: 60, _icu: { hrv: 60 } }), MON), MON)).toBe('auto');
  expect(morningSource(past(d => ({ date: d, ctl: 5, _icu: { ctl: 5 } }), MON), MON)).toBe('none');
});
test('Ring-Werte kommen um 8:40: eine Mitteilung um 8:40 mit Ampel und Plan, nichts vorher, nichts danach', async () => {
  const env = await env0(); const p = past(ring, MON);
  await day(env, MON, m => L(m >= 520 ? [...p, ring(MON)] : p));
  expect(texts().length, texts().join('\n')).toBe(1); expect(sent[0].at.slice(11)).toBe('08:40'); expect(sent[0].title).toMatch(/🟢|🟡|🔴/); expect(sent[0].body).toMatch(/Lockerer Lauf/);
});
test('Ring-Werte schon um 5 Uhr da: erst zur eingestellten Zeit (6:45)', async () => {
  const env = await env0(); await day(env, MON, () => L([...past(ring, MON), ring(MON)])); expect(texts().length).toBe(1); expect(sent[0].at.slice(11)).toBe('06:45');
});
test('Ring-Werte kommen gar nicht (oder erst mittags): um 10 Uhr nur der Plan, ohne „Morgenwerte fehlen“, später kein zweites Mal', async () => {
  const env = await env0(); const p = past(ring, MON); await day(env, MON, m => L(m >= 660 ? [...p, ring(MON)] : p));
  expect(texts().length, texts().join('\n')).toBe(1); expect(sent[0].at.slice(11)).toBe('10:00'); expect(sent[0].title).toBe('Guten Morgen'); expect(texts()[0]).not.toMatch(/Morgenwerte/);
});
test('von Hand: Hinweis an höchstens 2 Tagen in Folge, danach nur der Plan; wer nie einträgt, bekommt keinen Hinweis', async () => {
  const env = await env0(); const p = past(hand, MON); for (let i = 0; i < 5; i++) await day(env, add(MON, i), () => L(p));
  expect(sent.map(s => /Morgenwerte/.test(s.body)), texts().join('\n')).toEqual([true, true, false, false, false]); expect(sent.length).toBe(5);
  sent = []; const e2 = await env0(); for (let i = 0; i < 3; i++) await day(e2, add(MON, i), () => L([])); expect(sent.length).toBe(3); expect(texts().join()).not.toMatch(/Morgenwerte/);
});
test('rote Ampel und angepasster Plan am Morgen: eine Mitteilung mit allem, nicht vor der eingestellten Zeit', async () => {
  const env = await env0(); const p = past(ring, MON); const red = { ...ring(MON), hrv: 25, restingHR: 66, sleepHours: 4 };
  await day(env, MON, m => L(m >= 360 ? [...p, red] : p), async m => { if (m === 360) { await queueWarning(env, 1, 'warn-red-' + MON, { title: '🔴 Ampel rot', body: 'HFV niedrig. Heute Ruhe oder ganz locker.', url: './' }); await queueWarning(env, 1, `warn-adj-${MON}-x`, { title: 'Plan angepasst', body: 'Lockerer Lauf: 40 → 25 min', url: './' }); } });
  expect(texts().length, texts().join('\n')).toBe(1); expect(sent[0].at.slice(11)).toBe('06:45'); expect(sent[0].title).toMatch(/Ampel rot/); expect(sent[0].body).toMatch(/Plan angepasst: Lockerer Lauf: 40 → 25 min/);
});
test('ruhige Zeit in der Schule (ab 7:45): der Plan kommt vorher, die Ampel dann nicht extra', async () => {
  const env = await env0(); const p = past(ring, MON); const l = (t: any[]) => { const x = L(t); x.state.settings.notify.schoolQuiet = true; return x; };
  await day(env, MON, m => l(m >= 520 ? [...p, ring(MON)] : p)); expect(texts().length, texts().join('\n')).toBe(1); expect(sent[0].at.slice(11)).toBe('07:40');
});
