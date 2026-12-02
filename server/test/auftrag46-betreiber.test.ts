/* Auftrag 46, Punkt 9: Nachricht an den Betreiber (Sammel-Nachricht höchstens einmal am Tag, Dringendes sofort, keine Gesundheitsdaten, keine Namen)
   und der Hinweis „neu verbinden“ an den Nutzer (höchstens einmal am Tag). */
import { test, expect, beforeEach, afterEach } from 'vitest';
import { makeEnv, call } from './multiuser.test';
import { operatorIssues, operatorTick, beat } from '../src/operator';
import { reauthReminders } from '../src/connect';
import { setPushOverride } from '../src/notify';
import { logError } from '../src/errlog';

const D = 86400000; let sent: any[] = [];
beforeEach(() => { sent = []; setPushOverride(async (_s, m) => { sent.push(m); return { ok: true, status: 201 }; }); });
afterEach(() => setPushOverride(null));
async function setup() {
  const env: any = makeEnv({}); const a = (await call(env, 'POST', '/api/setup', { name: 'iPhone' })).data;
  const dev = env.DB.db.prepare('SELECT id FROM devices').get().id;
  env.DB.db.prepare('INSERT INTO push_subs (id, device_id, endpoint, p256dh, auth, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?, 1)').run('p1', dev, 'https://web.push.apple.com/x', 'k', 'a', Date.now());
  return { env, token: a.token };
}
const at = (hour: number, date = '2026-12-01') => ({ date, hour, minute: 0 });
const con = (env: any, uid: number, p: string, status: string, ok: number) => env.DB.db.prepare('INSERT INTO connections (user_id, provider, status, last_ok_at, created_at) VALUES (?, ?, ?, ?, ?)').run(uid, p, status, ok, ok);

test('ohne Befund keine Nachricht', async () => { const { env } = await setup(); expect(await operatorIssues(env)).toEqual([]); await operatorTick(env, at(10)); expect(sent).toEqual([]); });
test('Sammel-Nachricht: eine pro Tag, nicht dieselbe am Folgetag; nur Art und Anzahl', async () => {
  const { env, token } = await setup(); con(env, 1, 'oura', 'reauth', Date.now() - D); con(env, 2, 'oura', 'reauth', Date.now() - D); con(env, 2, 'dropbox', 'error', Date.now() - 3 * D); con(env, 3, 'whoop', 'error', Date.now() - 3600000);
  await logError(env, 'app', 'TypeError: Ruhepuls 47 von Papa', 'main.js', { uid: 2 }); await logError(env, 'datacheck', 'Puls 180 unplausibel', 'datacheck:values', { uid: 2 });
  await operatorTick(env, at(8)); expect(sent.length).toBe(0);
  await operatorTick(env, at(9)); await operatorTick(env, at(12)); expect(sent.length).toBe(1);
  expect(sent[0].body).toContain('Oura: neu verbinden nötig (2 Nutzer)'); expect(sent[0].body).toContain('Dropbox: länger als 2 Tage gestört (1 Nutzer)'); expect(sent[0].body).toContain('Daten-Check rot'); expect(sent[0].body).toContain('Neue Fehlerart');
  expect(sent[0].body).not.toMatch(/WHOOP|Puls|Ruhepuls|Papa|TypeError/);
  await operatorTick(env, at(9, '2026-12-02')); expect(sent.length).toBe(1);
  const list = (await call(env, 'GET', '/api/admin/errors', null, token)).data.issues; expect(list.length).toBeGreaterThanOrEqual(4);
});
test('Dringendes sofort, einmal, nie nachts: ausgefallener Ablauf, KI-Kontingent', async () => {
  const { env } = await setup(); const now = Date.now(); await beat(env, 'five', now - 5 * 3600000);
  env.DB.db.prepare('INSERT INTO wai_usage (day, user_id, neurons) VALUES (?, 1, 9000)').run(new Date().toISOString().slice(0, 10));
  await operatorTick(env, at(23), now); expect(sent.length).toBe(0);
  await operatorTick(env, at(7), now); await operatorTick(env, at(8), now); expect(sent.length).toBe(1);
  expect(sent[0].body).toMatch(/ausgefallen/); expect(sent[0].body).toMatch(/KI-Kontingent heute zu 9\d %/);
});
test('starker Anstieg und nicht ankommende Mitteilungen', async () => {
  const { env } = await setup(); for (let i = 0; i < 3; i++) env.DB.db.prepare("INSERT INTO error_log (at, source, msg, place, user_id) VALUES (?, 'app', 'E', 'x', 1)").run(Date.now() - 5 * D);
  for (let i = 0; i < 12; i++) await logError(env, 'app', 'E', 'x', { uid: 1 }); env.DB.db.prepare('UPDATE push_subs SET fails = 3').run();
  const t = (await operatorIssues(env)).map(i => i.text).join(' '); expect(t).toMatch(/nehmen stark zu/); expect(t).toMatch(/kommen mehrfach nicht an \(1 Nutzer\)/);
});
test('Nutzer: „neu verbinden“ höchstens einmal am Tag', async () => {
  const { env } = await setup(); con(env, 1, 'oura', 'reauth', Date.now()); con(env, 1, 'dropbox', 'reauth', Date.now());
  for (let i = 0; i < 3; i++) await reauthReminders(env, at(17)); await reauthReminders(env, at(18));
  const q = env.DB.db.prepare('SELECT payload FROM push_queue').all(); expect(q.length).toBe(1); expect(q[0].payload).toContain('Oura');
});
