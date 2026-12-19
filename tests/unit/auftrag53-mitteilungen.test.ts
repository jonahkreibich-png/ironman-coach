/* Auftrag 53, Punkt 5 (Mutationstest „Mitteilungen“, vorher 3 von 24 gefunden): Ruhezeit, Rückschau-Zeit, Bestwerte und der
   5-Minuten-Lauf auf einer Test-Datenbank (ein Tag, schnell; die 8-Wochen-Simulation steht in push43 und läuft nur im Pflichtlauf). */
import { describe, test, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as C from '../../shared/core';
import { applyOnboarding } from '../../shared/onboarding';
import { manyUsers } from '../../fixtures/manyusers';
import { inQuiet, prefsOf, prevMinFor, checkAchievements, notifyTick, setPushOverride, monthLine, dropReplaced } from '../../server/src/notify';
import { berlinParts, setMeta } from '../../server/src/store';
import { withTz } from '../../server/src/tz';
// @ts-ignore
import { D1Shim } from '../../server/test/d1-shim.mjs';

const MIG = path.resolve(__dirname, '../../server/migrations');
function env(withDevice = true) {
  const db = new D1Shim(); fs.readdirSync(MIG).filter(f => f.endsWith('.sql')).sort().forEach(f => db.db.exec(fs.readFileSync(path.join(MIG, f), 'utf8')));
  if (withDevice) db.db.exec(`INSERT INTO devices (id, user_id, name, token_hash, created_at, last_seen) VALUES ('d1', 1, 'iPhone', 'h', ${Date.now()}, ${Date.now() + 365 * 86400000}); INSERT INTO push_subs (id, user_id, device_id, endpoint, p256dh, auth, created_at) VALUES ('p1', 1, 'd1', 'https://push.example/1', 'k', 'a', ${Date.now()});`);
  return { DB: db, TOKEN_KEY: 'k', ALLOWED_ORIGINS: '', VAPID_PRIVATE_JWK: 'x' } as any;
}
const M = (h: number, m = 0) => h * 60 + m;

describe('Ruhezeit (inQuiet)', () => {
  const p = prefsOf({});   // 22:30–06:00
  test('Nacht über Mitternacht: Grenzen', () => {
    expect(inQuiet(p, M(22, 29))).toBe(false); expect(inQuiet(p, M(22, 30))).toBe(true);
    expect(inQuiet(p, M(0, 0))).toBe(true); expect(inQuiet(p, M(5, 59))).toBe(true); expect(inQuiet(p, M(6, 0))).toBe(false);
  });
  test('Uhrzeit mit einer Stelle („7:05“) und Fenster am Tag', () => {
    const q = prefsOf({ notify: { quietStart: '7:05', quietEnd: '9:00' } });
    expect(inQuiet(q, M(7, 4))).toBe(false); expect(inQuiet(q, M(7, 5))).toBe(true); expect(inQuiet(q, M(8, 59))).toBe(true); expect(inQuiet(q, M(9, 0))).toBe(false);
  });
  test('gleiche Anfangs- und Endzeit oder ungültig: keine Ruhezeit', () => {
    expect(inQuiet(prefsOf({ notify: { quietStart: '08:00', quietEnd: '08:00' } }), M(8, 0))).toBe(false);
    expect(inQuiet(prefsOf({ notify: { quietStart: '', quietEnd: '06:00' } }), M(3, 0))).toBe(false);
  });
  test('Schule: nur Mo–Fr, nicht in den Ferien, 07:45–13:15', () => {
    const s = prefsOf({ notify: { schoolQuiet: true } });
    expect(inQuiet(s, M(10), 1)).toBe(true); expect(inQuiet(s, M(10), 5)).toBe(true);
    expect(inQuiet(s, M(10), 6)).toBe(false); expect(inQuiet(s, M(10), 0)).toBe(false); expect(inQuiet(s, M(10))).toBe(false);
    expect(inQuiet(s, M(13, 15), 3)).toBe(false); expect(inQuiet(s, M(7, 45), 3)).toBe(true);
    expect(inQuiet(prefsOf({ notify: { schoolQuiet: true, holidays: true } }), M(10), 3)).toBe(false);
  });
});

describe('Rückschau-Zeit (prevMinFor)', () => {
  const now = Date.parse('2099-01-05T16:00:00Z');
  const b = { date: '2099-01-05', hour: 17, minute: 0 };
  test('kurz nach dem letzten Lauf: ab dessen Uhrzeit (auch wenn die Uhr springt)', () => {
    expect(prevMinFor({ date: b.date, min: M(16, 50), at: now - 10 * 60000 }, b, now)).toBe(M(16, 50));
    expect(prevMinFor({ date: b.date, min: M(17, 30), at: now - 10 * 60000 }, b, now)).toBe(M(17, 0));   // Herbst: Uhr zurück
    expect(prevMinFor({ date: b.date, min: M(16, 0), at: now - 40 * 60000 }, b, now)).toBe(M(16, 0));   // genau 40 min: noch frisch
  });
  test('längere Pause oder Zeitstempel in der Zukunft: höchstens 35 min zurück', () => {
    expect(prevMinFor({ date: b.date, min: M(12, 0), at: now - 41 * 60000 }, b, now)).toBe(M(16, 25));
    expect(prevMinFor({ date: b.date, min: M(12, 0), at: now + 5 * 60000 }, b, now)).toBe(M(16, 25));
    expect(prevMinFor({ date: b.date, min: M(16, 40), at: now - 3 * 3600000 }, b, now)).toBe(M(16, 40));
    expect(prevMinFor(null, b, now)).toBe(M(16, 25));
  });
  test('über Mitternacht frisch: ab Tagesbeginn', () => {
    expect(prevMinFor({ date: '2099-01-04', min: M(23, 55), at: now - 10 * 60000 }, { date: b.date, hour: 0, minute: 5 }, now)).toBe(-1);
  });
});

describe('Bestwerte nach dem Abruf (checkAchievements)', () => {
  const D = '2099-01-05';
  const L = { baseWeeks: [{ weekNumber: 1, startDate: D, days: [{ date: D, sessions: [{ id: 'sw', sport: 'swim', title: 'Schwimmen' }, { id: 'rn', sport: 'run', title: 'Lauf' }] }] }],
    state: { adjustments: {}, sessions: { sw: { completed: true, metrics: { meters: '1000', min: '20' } }, rn: { completed: true, metrics: { km: '10', min: '50', hr: '150' } } } } };
  const keys = async (prev: any, date = D) => { const E = env(false); if (prev) await setMeta(E, 1, 'bests', prev); return (await checkAchievements(E, 1, L, date)).map(x => x.key.replace(/-[^-]*$/, '')); };
  test('erster Lauf: nur merken', async () => { expect(await keys(null)).toEqual([]); });
  test('Schwimm-Pace: erst ab 0,5 s besser (2:00 statt 2:00,5 zählt nicht)', async () => {
    expect(await keys({ swimPace: { v: 120.5 }, runEff: { v: 99 } })).toEqual([]);
    expect(await keys({ swimPace: { v: 121 }, runEff: { v: 99 } })).toEqual(['best-swim']);
  });
  test('Lauf-Effizienz: erst ab 1 % besser', async () => {
    expect(await keys({ swimPace: { v: 1 }, runEff: { v: 1.33 } })).toEqual([]);
    expect(await keys({ swimPace: { v: 1 }, runEff: { v: 1.3 } })).toEqual(['best-eff']);
  });
  test('Bestwert älter als 2 Tage: keine Mitteilung', async () => {
    expect(await keys({ swimPace: { v: 200 }, runEff: { v: 0.5 } }, C.addDays(D, 2))).toEqual(['best-swim', 'best-eff']);
    expect(await keys({ swimPace: { v: 200 }, runEff: { v: 0.5 } }, C.addDays(D, 3))).toEqual([]);
  });
});

describe('Monatsrückblick (monthLine)', () => {
  test('Monat ohne Einheiten: kein Satz; mit Einheiten: ein Satz', () => {
    const D = '2099-02-01';
    const wk = (done: boolean) => [{ weekNumber: 1, startDate: '2099-01-05', days: [{ date: '2099-01-05', sessions: [{ id: 'a', sport: 'run', title: 'Lauf', plannedMinutes: 40 }] }] }].map(w => ({ ...w, _d: done }));
    const L = (done: boolean) => ({ baseWeeks: wk(done), profile: { sports: ['run'] }, goals: [], state: { adjustments: {}, sessions: done ? { a: { completed: true, metrics: { min: '40' } } } : {}, trend: [], illnessPeriods: [], settings: {} } });
    expect(monthLine(L(false), D)).toBe('');
    const one = monthLine(L(true), D); expect(one).not.toBe(''); expect(one.split(/(?<=\.)\s/)).toHaveLength(1);
  });
});

describe('5-Minuten-Lauf: ein Tag auf der Test-Datenbank', () => {
  test('Erinnerung vor der Einheit genau einmal, Protokoll mit Datum|Schlüssel, nichts in der Ruhezeit', async () => {
    const T0 = '2027-03-02';
    const u = manyUsers()[0]; const r = applyOnboarding(u.answers, T0); if (!r.gen) throw new Error('kein Plan');
    const profile: any = r.profile; const plan = r.gen.plan;
    const state: any = { sessions: {}, customWorkouts: {}, trend: [], illnessPeriods: [], adjustments: {}, coachMsgs: {}, activities: {}, nutrition: {}, weekNotes: {}, settings: { readiness: {}, notify: {} }, profile };
    const L: any = { plan, baseWeeks: plan.weeks, planMeta: plan.meta || {}, profile, goals: r.goals, state, nutritionProfile: null };
    const day = C.planDays(plan.weeks).find((d: any) => d.date >= T0 && d.sessions.some((s: any) => s.sport !== 'rest'))!;
    const s = day.sessions.find((x: any) => x.sport !== 'rest');
    state.sessions[s.id] = { time: '17:00' };
    const E = env(); const got: any[] = []; const prefs = prefsOf(state.settings);
    setPushOverride(async (_s: any, body: any) => { got.push(body); return { ok: true, status: 201 }; });
    try {
      const dayStart = Date.parse(day.date + 'T00:00:00Z') - 3600000;
      for (let t = dayStart + 4 * 3600000; t < dayStart + 24 * 3600000; t += 15 * 60000) {
        const b = await withTz('Europe/Berlin', async () => berlinParts(t));
        const n0 = got.length;
        // derselbe Lauf zweimal (zwei Läufe gleichzeitig): jede Mitteilung trotzdem nur einmal
        await withTz('Europe/Berlin', async () => { await notifyTick(E, 1, { berlin: b, state: L, now: t }); await notifyTick(E, 1, { berlin: b, state: L, now: t }); });
        for (const m of got.slice(n0)) expect(inQuiet(prefs, b.hour * 60 + b.minute, b.dow), m.tag).toBe(false);
      }
    } finally { setPushOverride(null); }
    const tags = got.map(m => m.tag);
    expect(tags).toContain('pre-' + s.id);
    expect(new Set(tags).size).toBe(tags.length);
    const pre = got.find(m => m.tag === 'pre-' + s.id)!; expect(pre.title).toMatch(/^17:00/);
    const rows = E.DB.db.prepare('SELECT key, mid FROM push_log WHERE delivered = 1').all() as any[];
    expect(rows.length).toBe(got.length);
    for (const x of rows) expect(x.mid).toBe(day.date + '|' + x.key);
  });
});

/* Auftrag 54 (Mutationstest „Mitteilungen“): ersetztes Gerät und Tageslimit waren ungeprüft. */
describe('Ersetztes Gerät (dropReplaced)', () => {
  const DAY = 86400000;
  function envDevs(rows: string) {
    const E = env(false);
    E.DB.db.exec(rows + `; INSERT INTO push_subs (id, user_id, device_id, endpoint, p256dh, auth, created_at) VALUES ('p1', 1, 'alt', 'https://push.example/alt', 'k', 'a', 0)`);
    return E;
  }
  test('altes Gerät, später gleiches Gerät neu angemeldet: Abo weg', async () => {
    const now = Date.now();
    const E = envDevs(`INSERT INTO devices (id, user_id, name, token_hash, created_at, last_seen) VALUES ('alt', 1, 'iPhone', 'h1', ${now - 30 * DAY}, ${now - 10 * DAY}), ('neu', 1, 'iPhone', 'h2', ${now - 9 * DAY}, ${now})`);
    expect(await dropReplaced(E, 1)).toBe(1);
    expect(E.DB.db.prepare('SELECT COUNT(*) AS n FROM push_subs').get().n).toBe(0);
  });
  test('Zweitgerät mit anderem Namen oder vor dem letzten Öffnen angemeldet: Abo bleibt', async () => {
    const now = Date.now();
    const a = envDevs(`INSERT INTO devices (id, user_id, name, token_hash, created_at, last_seen) VALUES ('alt', 1, 'iPhone', 'h1', ${now - 30 * DAY}, ${now - 10 * DAY}), ('neu', 1, 'iPad', 'h2', ${now - 9 * DAY}, ${now})`);
    expect(await dropReplaced(a, 1)).toBe(0);
    const b = envDevs(`INSERT INTO devices (id, user_id, name, token_hash, created_at, last_seen) VALUES ('alt', 1, 'iPhone', 'h1', ${now - 30 * DAY}, ${now - 10 * DAY}), ('neu', 1, 'iPhone', 'h2', ${now - 11 * DAY}, ${now})`);
    expect(await dropReplaced(b, 1)).toBe(0);
    const c = envDevs(`INSERT INTO devices (id, user_id, name, token_hash, created_at, last_seen) VALUES ('alt', 1, 'iPhone', 'h1', ${now - 30 * DAY}, ${now - 3 * DAY}), ('neu', 1, 'iPhone', 'h2', ${now - 2 * DAY}, ${now})`);
    expect(await dropReplaced(c, 1)).toBe(0);   // erst 3 Tage nicht benutzt
  });
});
describe('Tageslimit', () => {
  test('geplante Mitteilung über dem Limit steht als „Schlüssel~limit“ im Protokoll, nicht gesendet', async () => {
    const T0 = '2027-03-02';
    const u = manyUsers()[0]; const r = applyOnboarding(u.answers, T0); if (!r.gen) throw new Error('kein Plan');
    const profile: any = r.profile; const plan = r.gen.plan;
    const state: any = { sessions: {}, customWorkouts: {}, trend: [], illnessPeriods: [], adjustments: {}, coachMsgs: {}, activities: {}, nutrition: {}, weekNotes: {}, settings: { readiness: {}, notify: { maxPerDay: 1 } }, profile };
    const L: any = { plan, baseWeeks: plan.weeks, planMeta: plan.meta || {}, profile, goals: r.goals, state, nutritionProfile: null };
    const day = C.planDays(plan.weeks).find((d: any) => d.date >= T0 && d.sessions.some((s: any) => s.sport !== 'rest'))!;
    const s = day.sessions.find((x: any) => x.sport !== 'rest');
    state.sessions[s.id] = { time: '17:00' };
    const E = env(); const got: any[] = [];
    setPushOverride(async (_s: any, body: any) => { got.push(body); return { ok: true, status: 201 }; });
    try {
      const dayStart = Date.parse(day.date + 'T00:00:00Z') - 3600000;
      for (let t = dayStart + 4 * 3600000; t < dayStart + 24 * 3600000; t += 15 * 60000) {
        const b = await withTz('Europe/Berlin', async () => berlinParts(t));
        await withTz('Europe/Berlin', async () => { await notifyTick(E, 1, { berlin: b, state: L, now: t }); });
      }
    } finally { setPushOverride(null); }
    expect(got.length).toBe(1);
    const lim = E.DB.db.prepare("SELECT key, skipped FROM push_log WHERE skipped = 'limit'").all() as any[];
    expect(lim.length).toBeGreaterThan(0);
    for (const x of lim) { expect(x.key).toMatch(/^[a-z].*~limit$/); expect(got.map(m => m.tag)).not.toContain(x.key.replace(/~limit$/, '')); }
  });
});
