/* Auftrag 46, Punkt 6: Trainingszeit nur aus echten Angaben, Morgen-Fenster, Abwechslung (7 Tage), Morgen nur mit Neuem, Warnungen nicht doppelt. */
import { test, expect, beforeEach, afterEach } from 'vitest';
import { makeEnv, call } from './multiuser.test';
import { sessionStart, buildJobs, prefsOf, notifyTick, queueWarning, setPushOverride } from '../src/notify';
import { timeQuestion, removeMorning, slotContradicted } from '../../shared/traintime';
import * as C from '../../shared/core';

const T = '2026-11-30'; const add = C.addDays;
const acts = (hour: number, n = 12) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['a' + i, { id: 'a' + i, sport: 'run', date: add(T, -i * 4 - 1), startMs: Date.parse(add(T, -i * 4 - 1) + `T${String(hour - 1).padStart(2, '0')}:00:00Z`) }]));
const run = { id: 'r', sport: 'run', title: 'Lockerer Lauf 40 min', plannedMinutes: 40, zone: 'Zone 2', description: '10 min ganz locker (Z1: 7:21–7:55/km, Puls unter 138)' };
const amBike = { id: 'b', sport: 'bike', title: 'Lockeres Rad am Morgen 30 min (Rolle)', plannedMinutes: 30, slot: 'am', time: '06:30', description: 'Morgens vor der Schule' };
const L = (o: any = {}): any => ({ plan: {}, profile: { birthYear: 2000, thresholds: {}, sports: ['run', 'bike'], ...(o.profile || {}) }, goals: o.goals || [], state: { sessions: {}, activities: o.acts || {}, trend: o.trend || [], settings: { readiness: {} }, adjustments: {}, illnessPeriods: [] }, baseWeeks: [{ days: o.days || [] }] });
const day = (date: string, sessions: any[]) => ({ date, sessions });

test('Pace im Text, alte timeOfDay und nie genutztes Morgen-Fenster: keine Trainingszeit, kein „bereitlegen“', () => {
  const p = { timeOfDay: 'morning', morning: { days: [1, 2, 3, 4, 5], maxMin: 40, label: 'vor der Schule' } };
  const l = L({ profile: p, acts: acts(18), days: [day(T, [run]), day(add(T, 1), [run, amBike])] });
  expect(slotContradicted(l.state, T, 'morning')).toBe(true);
  for (const s of [run, amBike]) { const r = sessionStart(s, {}, l, add(T, 1), {}, prefsOf({})); expect(r === null || r.min >= 540, JSON.stringify(r)).toBe(true); }
  const jobs = buildJobs(l, { date: T, dow: 1, hour: 23, minute: 59 }, prefsOf({}), -1); expect(jobs.filter((j: any) => j.type === 'eveEarly' || /bereitlegen|Aufstehen/.test(j.body))).toEqual([]);
  // selbst eingetragene Uhrzeit gilt immer
  expect(sessionStart(amBike, { time: '06:30' }, l, add(T, 1), {}, prefsOf({}))).toEqual({ min: 390, src: 'eingetragen' });
});
test('wer wirklich morgens trainiert, behält Vorabend-Hinweis und Morgen-Fenster', () => {
  const l = L({ profile: { morning: { days: [1, 2, 3, 4, 5], maxMin: 40, label: 'vor der Schule' } }, acts: acts(7), days: [day(T, []), day(add(T, 1), [amBike])] });
  expect(timeQuestion(l.profile, l.state, T)).toBeNull(); expect(sessionStart(amBike, {}, l, add(T, 1), {}, prefsOf({}))!.min).toBe(390);
});
test('einmal nachfragen; Entfernen nimmt auch die festen Morgen-Plätze aus dem Wochenaufbau', () => {
  const p: any = { morning: { days: [5], label: 'vor der Schule' }, weekPattern: { slots: [{ dow: 5, sport: 'bike', am: true }, { dow: 3, sport: 'bike' }] } };
  expect(timeQuestion(p, L({ acts: acts(18) }).state, T)!.kind).toBe('morning');
  const n = removeMorning(p); expect(n.morning).toBeNull(); expect(n.weekPattern.slots).toEqual([{ dow: 3, sport: 'bike' }]); expect(timeQuestion(n, L({ acts: acts(18) }).state, T)).toBeNull();
  expect(timeQuestion({ timeOfDay: 'morning', timeOfDayAt: T }, L({ acts: acts(18) }).state, T)!.kind).toBe('slot');
});

let sent: any[] = [];
beforeEach(() => { sent = []; setPushOverride(async (_s, m) => { sent.push(m); return { ok: true, status: 201 }; }); });
afterEach(() => setPushOverride(null));
async function env0() {
  const env: any = makeEnv({ VAPID_PRIVATE_JWK: '{}' }); await call(env, 'POST', '/api/setup', { name: 'iPhone' });
  env.DB.db.prepare('INSERT INTO push_subs (id, device_id, endpoint, p256dh, auth, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?, 1)').run('p', env.DB.db.prepare('SELECT id FROM devices').get().id, 'https://x', 'k', 'a', Date.now());
  return env;
}
test('7 Tage mit derselben Einheit: kein Text doppelt; freier Tag ohne Neues: keine Morgen-Mitteilung', async () => {
  const env = await env0(); const days = Array.from({ length: 9 }, (_, i) => day(add(T, i), i === 4 ? [] : [{ ...run, id: 'r' + i }]));
  const trend = Array.from({ length: 10 }, (_, i) => ({ date: add(T, i - 1), hrv: 60, restingHR: 50, sleepHours: 8 })); const l = L({ days, trend });
  for (let i = 0; i < 8; i++) { const d = add(T, i); if (i) l.state.sessions['r' + (i - 1)] = { completed: true };
    for (const [hour, minute] of [[6, 45], [9, 0]]) await notifyTick(env, 1, { state: l, now: Date.parse(d + 'T00:00:00Z') + (hour * 60 + minute) * 60000, berlin: { date: d, hour, minute, dow: new Date(d + 'T12:00:00Z').getUTCDay() } }); }
  const m = sent.filter(x => x.tag === 'morning'); expect(m.length).toBe(7); expect(new Set(m.map(x => x.body)).size).toBe(m.length);
});
test('rote Ampel und angepasster Plan: eine Warnung statt zwei; gestrige Warnung kommt nicht am nächsten Morgen', async () => {
  const env = await env0(); const l = L({ days: [day(T, [])] }); const at = (date: string, hour: number, minute = 0) => ({ state: l, now: Date.parse(date + 'T00:00:00Z') + hour * 3600000, berlin: { date, hour, minute, dow: 1 } });
  await queueWarning(env, 1, 'warn-adj-' + T + '-x', { title: 'Plan angepasst', body: 'Lauf → 35 min' }); await queueWarning(env, 1, 'warn-red-' + T, { title: '🔴 Ampel rot', body: 'Wenig Schlaf. Heute Ruhe.' });
  await notifyTick(env, 1, at(T, 10, 5)); expect(sent.length).toBe(1); expect(sent[0].title).toBe('🔴 Ampel rot'); expect(sent[0].body).toContain('Plan angepasst: Lauf → 35 min');
  await queueWarning(env, 1, 'warn-red-' + T, { title: '🔴 Ampel rot', body: 'x' }); await notifyTick(env, 1, at(add(T, 1), 10, 5)); expect(sent.length).toBe(1);
});
