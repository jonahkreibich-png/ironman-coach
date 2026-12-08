/* Auftrag 43, Punkt 1: Mitteilungen – Trainingszeit (eingetragen, vor der Schule, gelernt), Vorabend nur bei bekannt früher Einheit mit
   passendem Inhalt und Bettzeit nach Schlafbedarf, Hinweis passend zur Einheit, „Wie war's?“ nach der typischen Trainingszeit,
   „Genug gegessen?“ nur für Nutzer, die Essen eintragen, Test-Vortag, Wettkampfwoche, Sperrbildschirm, keine Wiederholung,
   Tageslimit 3 und Zeitumstellung bzw. Reisen (echter 5-Minuten-Lauf mit Test-Datenbank). */
import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { buildJobs, prefsOf, learnedStarts, sessionStart, bedtimeFor, noRepeat, lockScreenSafe, prevMinFor, notifyTick, setPushOverride, logsFood, preHint, testSteps, weeklyJob, logView, startWhy } from '../src/notify';
import * as W from '../../shared/workouts';
import { pushRepeats } from '../../shared/repeatcheck';
import { berlinParts } from '../src/store';
import { withTz } from '../src/tz';
import fs from 'node:fs';
import path from 'node:path';
// @ts-ignore
import { D1Shim } from './d1-shim.mjs';

const MIG = path.resolve(__dirname, '../migrations');
function makeEnv(extra: any = {}) { const db = new D1Shim(); fs.readdirSync(MIG).filter(f => f.endsWith('.sql')).sort().forEach(f => db.db.exec(fs.readFileSync(path.join(MIG, f), 'utf8'))); return { DB: db, TOKEN_KEY: 'test-token-key-0123456789abcdef', ALLOWED_ORIGINS: '', ...extra }; }

const MON = '2027-01-04';   // Montag
const add = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dayOf = (date: string, sessions: any[]) => ({ date, sessions });
function L0(o: { days?: any[]; profile?: any; state?: any; goals?: any[] } = {}) {
  const days = o.days || [dayOf(MON, [{ id: 's1', sport: 'run', title: 'Lockerer Lauf', plannedMinutes: 40 }])];
  return { state: { adjustments: {}, sessions: {}, trend: [], illnessPeriods: [], settings: { readiness: {} }, nutrition: {}, activities: {}, customWorkouts: {}, ...(o.state || {}) },
    baseWeeks: [{ weekNumber: 1, startDate: days[0].date, days }], profile: { thresholds: {}, sports: ['run'], birthYear: 1990, skills: {}, ...(o.profile || {}) }, plan: {}, goals: o.goals || [] };
}
const at = (date: string, h: number, m = 0) => ({ date, hour: h, minute: m, dow: new Date(date + 'T12:00:00Z').getUTCDay() });
/* alle Mitteilungen eines Tages (Liste der fälligen Jobs, ohne Limit) */
function dayJobs(L: any, date: string, prefs = prefsOf({})) {
  const out: any[] = []; let prev = -1;
  for (let m = 0; m < 1440; m += 5) { const b = at(date, Math.floor(m / 60), m % 60); out.push(...buildJobs(L, b, prefs, prev).map(j => ({ ...j, at: m }))); prev = m; }
  return out;
}
/* Aufzeichnungen an einem Wochentag zu einer Uhrzeit (Ortszeit Berlin, Winter = UTC+1) */
function acts(dates: string[], hhmm: string, sport = 'run') {
  const [h, m] = hhmm.split(':').map(Number);
  return Object.fromEntries(dates.map((d, i) => ['a' + i + d, { id: 'a' + i + d, sport, date: d, startMs: Date.parse(d + 'T00:00:00Z') + ((h - 1) * 60 + m) * 60000 }]));
}

describe('Trainingszeit lernen', () => {
  test('3 Montage um 17:30 → 17:30; uneinheitlich (6:00, 12:00, 19:00) → unbekannt; zu wenig → unbekannt', async () => {
    await withTz('Europe/Berlin', async () => {
      const mons = [add(MON, -7), add(MON, -14), add(MON, -21)];
      expect(learnedStarts({ activities: acts(mons, '17:30') }, MON)['1:run']).toBe(17 * 60 + 30);
      expect(learnedStarts({ activities: acts(mons, '17:30') }, MON)['1:*']).toBe(17 * 60 + 30);
      const mixed = { ...acts([mons[0]], '06:00'), ...acts([mons[1]], '12:00'), ...acts([mons[2]], '19:00') };
      expect(learnedStarts({ activities: mixed }, MON)['1:*']).toBeUndefined();
      expect(learnedStarts({ activities: acts(mons.slice(0, 2), '17:30') }, MON)['1:*']).toBeUndefined();
    });
  });
  test('Reihenfolge: eingetragen > vor der Schule > gelernt; sonst null', () => {
    const P = prefsOf({});
    const L = L0({ profile: { morning: { days: [1], maxMin: 40, noPool: true, label: 'vor der Schule' } } });
    expect(sessionStart({ sport: 'run', title: 'Lauf', time: '18:15' }, {}, L, MON, { '1:*': 600 }, P)).toEqual({ min: 18 * 60 + 15, src: 'eingetragen' });
    expect(sessionStart({ sport: 'run', title: 'Lockerer Lauf vor der Schule', plannedMinutes: 30 }, {}, L, MON, {}, P)).toEqual({ min: 7 * 60 + 45 - 20 - 30 - 5 + 5, src: 'schule' });
    expect(sessionStart({ sport: 'run', title: 'Lauf' }, {}, L, MON, { '1:run': 17 * 60 }, P)).toEqual({ min: 17 * 60, src: 'gelernt' });
    expect(sessionStart({ sport: 'run', title: 'Lauf' }, {}, L, MON, {}, P)).toBeNull();
  });
});

describe('zeitgebundene Erinnerungen nur mit bekannter Zeit', () => {
  test('ohne Uhrzeit, ohne Aufzeichnungen und ohne angegebene Trainingszeit: keine Erinnerung vor der Einheit und kein Vorabend', () => {
    const L = L0({ profile: { timeOfDay: '' }, days: [dayOf(MON, []), dayOf(add(MON, 1), [{ id: 't', sport: 'swim', title: 'Kraul-Technik', plannedMinutes: 45 }])] });
    expect(dayJobs(L, MON).filter(j => ['preSession', 'eveEarly'].includes(j.type))).toEqual([]);
  });
  // Auftrag 44: „Wann trainierst du meistens?“ wirkt – morgens = früh (Vorabend-Hinweis), aber keine Erinnerung mit falscher Uhrzeit
  test('angegebene Trainingszeit „morgens“: Vorabend-Hinweis, keine Uhrzeit-Erinnerung', () => {
    const L = L0({ profile: { timeOfDay: 'morning', timeOfDayAt: MON /* Auftrag 46: nur ausdrücklich beantwortet */ }, days: [dayOf(MON, []), dayOf(add(MON, 1), [{ id: 't', sport: 'swim', title: 'Kraul-Technik', plannedMinutes: 45 }])] });
    const j = dayJobs(L, MON);
    expect(j.filter(x => x.type === 'preSession')).toEqual([]);
    expect(j.filter(x => x.type === 'eveEarly').length).toBe(1);
  });
  test('Einheit mit Uhrzeit 17:00: Erinnerung um 16:00 mit Hinweis passend zur Einheit (kein Zufall nach Datum)', () => {
    const s = { id: 's1', sport: 'run', title: 'Langer Lauf', plannedMinutes: 100, long: true, time: '17:00', zone: 'Zone 2' };
    const j = dayJobs(L0({ days: [dayOf(MON, [s])] }), MON).filter(x => x.type === 'preSession');
    expect(j.map(x => x.at)).toEqual([16 * 60]);
    expect(j[0].body).toMatch(/Kohlenhydrate/); expect(j[0].body).toMatch(/Verpflegung/);
    const j2 = dayJobs(L0({ days: [dayOf(add(MON, 1), [{ ...s, id: 's2' }])] }), add(MON, 1)).filter(x => x.type === 'preSession');
    expect(j2[0].body).toBe(j[0].body);   // gleiche Einheit → gleicher Hinweis, egal welcher Tag
  });
  test('gelernte Zeit (immer montags 18:00) reicht für die Erinnerung', async () => {
    await withTz('Europe/Berlin', async () => {
      const L = L0({ state: { activities: acts([add(MON, -7), add(MON, -14), add(MON, -21), add(MON, -28)], '18:00') } });
      const j = dayJobs(L, MON).filter(x => x.type === 'preSession');
      expect(j.map(x => x.at)).toEqual([17 * 60]); expect(j[0].title).toMatch(/^Bald/);
    });
  });
  test('Hinweise je Art: Test, hart, Schwimmen mit Hilfsmitteln, locker', () => {
    expect(preHint({ sport: 'run', title: 'Lauftest 30 min', spec: { kind: 'test' } }, {})).toMatch(/gleich aufwärmen wie beim letzten Mal/);
    expect(preHint({ sport: 'bike', title: 'Schwelle 3×10', hard: true, plannedMinutes: 60 }, {})).toMatch(/Harte Einheit/);
    expect(preHint({ sport: 'swim', title: 'Technik mit Pull Buoy', plannedMinutes: 40 }, { skills: { swimGear: ['buoy'] } })).toMatch(/Pull Buoy/);
    expect(preHint({ sport: 'swim', title: 'Technik mit Pull Buoy', plannedMinutes: 40 }, { skills: { swimGear: [] } })).not.toMatch(/Pull Buoy/);
    expect(preHint({ sport: 'run', title: 'Lockerer Lauf', plannedMinutes: 40 }, {})).toMatch(/Locker/);
  });
});

describe('Vorabend', () => {
  test('frühe Schwimmeinheit (6:30) morgen: Schwimmtasche mit eigenen Hilfsmitteln, Bettzeit nach Alter', () => {
    const swim = { id: 'w', sport: 'swim', title: 'Kraul mit Pull Buoy', plannedMinutes: 45, time: '06:30' };
    const adult = L0({ profile: { birthYear: 1990, skills: { swimGear: ['buoy', 'board'] } }, days: [dayOf(MON, []), dayOf(add(MON, 1), [swim])] });
    const j = dayJobs(adult, MON).filter(x => x.type === 'eveEarly');
    expect(j).toHaveLength(1);
    expect(j[0].body).toMatch(/Schwimmtasche packen: Badesachen, Brille, Handtuch, Pull Buoy\./);
    expect(j[0].body).not.toMatch(/Kickbrett/);
    // Aufstehen 5:45 (Schwimmen 45 min vorher), Erwachsene 8 h → 21:45; Erinnerung spätestens 45 min vorher (21:00)
    expect(j[0].body).toMatch(/Aufstehen etwa 05:45, deshalb gegen 21:45 ins Bett \(etwa 8 h Schlaf\)/);
    expect(j[0].at).toBe(21 * 60);
    const teen = L0({ profile: { birthYear: 2011 }, days: [dayOf(MON, []), dayOf(add(MON, 1), [swim])] });
    const t = dayJobs(teen, MON).filter(x => x.type === 'eveEarly')[0];
    expect(t.body).toMatch(/gegen 20:45 ins Bett \(etwa 9 h Schlaf\)/);
    expect(t.at).toBe(20 * 60);   // 45 min vor der Bettzeit
  });
  test('Rolle: aufbauen; Test früh: Ablauf steht dabei und keine zweite Test-Mitteilung', () => {
    const bike = { id: 'b', sport: 'bike', title: 'Radtest 20 min (Rolle)', plannedMinutes: 50, time: '06:00', spec: { kind: 'test', steps: [{ kind: 'warm', min: 15 }, { kind: 'main', min: 20, note: 'so gleichmäßig hart wie möglich' }, { kind: 'cool', min: 10 }] } };
    const jobs = dayJobs(L0({ days: [dayOf(MON, []), dayOf(add(MON, 1), [bike])] }), MON);
    const e = jobs.find(x => x.type === 'eveEarly');
    expect(e.body).toMatch(/Rolle aufbauen/); expect(e.body).toMatch(/Test: 15 min aufwärmen · 20 min so gleichmäßig hart wie möglich · 10 min locker ausklingen/);
    expect(jobs.filter(x => x.type === 'testEve')).toEqual([]);
  });
  test('späte Einheit morgen (18:00): kein Vorabend', () => {
    const jobs = dayJobs(L0({ days: [dayOf(MON, []), dayOf(add(MON, 1), [{ id: 'x', sport: 'run', title: 'Lauf', plannedMinutes: 40, time: '18:00' }])] }), MON);
    expect(jobs.filter(x => x.type === 'eveEarly')).toEqual([]);
  });
});

describe('Test-Vortag und Wettkampfwoche', () => {
  test('Test morgen (ohne frühe Zeit): Mitteilung um 19:00 mit Ablauf', () => {
    const test0 = { id: 'lt', sport: 'run', title: 'Lauftest 30 min', plannedMinutes: 55, spec: { kind: 'test', steps: [{ kind: 'warm', min: 15 }, { kind: 'main', min: 30, note: 'so schnell, wie du es gleichmäßig 30 min halten kannst. Ø-Puls' }, { kind: 'cool', min: 10 }] } };
    const j = dayJobs(L0({ days: [dayOf(MON, []), dayOf(add(MON, 1), [test0])] }), MON).filter(x => x.type === 'testEve');
    expect(j).toHaveLength(1); expect(j[0].at).toBe(19 * 60);
    expect(j[0].body).toMatch(/^Ablauf: 15 min aufwärmen · 30 min so schnell/);
    expect(testSteps(test0)).not.toMatch(/Ø-Puls/);
  });
  test('Wettkampf in 6 Tagen und morgen: je eine Mitteilung mit Verweis auf Checkliste', () => {
    const g = { id: 'g1', type: 'run_10k', name: 'Stadtlauf', date: add(MON, 6), priority: 'A' };
    const j = dayJobs(L0({ goals: [g] }), MON).filter(x => x.type === 'race');
    expect(j).toHaveLength(1); expect(j[0].title).toBe('Wettkampfwoche: Stadtlauf'); expect(j[0].body).toMatch(/Checkliste: Mehr → Wettkampf/); expect(j[0].url).toBe('./?go=wettkampf');
    expect(dayJobs(L0({ goals: [g] }), add(MON, 5)).filter(x => x.type === 'race')[0].title).toMatch(/Morgen ist es so weit/);
    expect(dayJobs(L0({ goals: [g] }), add(MON, 2)).filter(x => x.type === 'race')).toEqual([]);
  });
});

describe('Abends und Essen', () => {
  test('„Wie war\'s?“ nach Ende der Einheit + 45 min (17:00 + 40 + 45 = 18:25), nur wenn offen', () => {
    const s = { id: 's1', sport: 'run', title: 'Lockerer Lauf', plannedMinutes: 40, time: '17:00' };
    expect(dayJobs(L0({ days: [dayOf(MON, [s])] }), MON).filter(x => x.type === 'evening').map(x => x.at)).toEqual([18 * 60 + 25]);
    expect(dayJobs(L0({ days: [dayOf(MON, [s])], state: { sessions: { s1: { completed: true } } } }), MON).filter(x => x.type === 'evening')).toEqual([]);
    // erledigt, aber ohne Gefühl: keine Mitteilung mehr (nur offen zählt)
    expect(dayJobs(L0({ days: [dayOf(MON, [s])], state: { sessions: { s1: { completed: true, quality: null } } } }), MON).filter(x => x.type === 'evening')).toEqual([]);
  });
  test('„Genug gegessen?“ nur, wenn regelmäßig Essen eingetragen wird', () => {
    const none = L0();
    expect(dayJobs(none, MON).filter(x => x.type === 'food')).toEqual([]);
    const nut = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [add(MON, -1 - i), { kcal: 2200 }]));
    expect(logsFood({ nutrition: nut }, MON)).toBe(true);
    expect(dayJobs(L0({ state: { nutrition: nut } }), MON).filter(x => x.type === 'food')).toHaveLength(1);
  });
});

describe('keine Wiederholung, Sperrbildschirm, Wiederholungs-Prüfer', () => {
  test('gleicher Text wie gestern → zweite Fassung; gibt es keine, entfällt die Mitteilung', () => {
    const j = [{ type: 'evening', key: 'evening', body: 'A: kurz abhaken.', alt: ['Noch offen: A.'] }, { type: 'weekly', key: 'weekly', body: 'X' }];
    const out = noRepeat(j, { evening: { day: add(MON, -1), body: 'A: kurz abhaken.' }, weekly: { day: add(MON, -1), body: 'X' } }, MON);
    expect(out).toEqual([{ ...j[0], body: 'Noch offen: A.' }]);
    expect(noRepeat(j, { evening: { day: add(MON, -2), body: 'A: kurz abhaken.' } }, MON)).toHaveLength(2);
  });
  test('Sperrbildschirm: Ampel und Warnungen ohne Werte; andere unverändert', () => {
    const P = prefsOf({ notify: { hideContent: true } });
    expect(lockScreenSafe({ type: 'morning', title: 'Deine Ampel heute: 🔴', body: 'HFV 31', health: true, safe: { title: 'Guten Morgen', body: 'Heute: Lauf. Deine Ampel steht in der App.' } }, P)).toMatchObject({ title: 'Guten Morgen', body: 'Heute: Lauf. Deine Ampel steht in der App.' });
    expect(lockScreenSafe({ type: 'morning', title: 'Deine Ampel heute: 🔴', body: 'HFV 31', health: true }, P).body).not.toMatch(/HFV/);
    // im Tageslauf: Ampel ausgeblendet, Plan sichtbar
    const mj = dayJobs(L0({ state: { trend: [{ date: MON, hrv: 60, restingHR: 50, sleepHours: 8 }], settings: { readiness: {}, notify: { hideContent: true } } } }), MON, P).find(x => x.type === 'morning');
    expect(mj.title).toBe('Guten Morgen'); expect(mj.body).toMatch(/Lockerer Lauf/); expect(mj.title + mj.body).not.toMatch(/🔴|🟡|🟢/);
    expect(lockScreenSafe({ type: 'x', title: 'Temperatur erhöht', body: '+0,6 °C' }, P, true).body).not.toMatch(/°C/);
    expect(lockScreenSafe({ type: 'eveEarly', title: 'Morgen 06:30', body: 'Tasche' }, P).body).toBe('Tasche');
    expect(lockScreenSafe({ type: 'morning', title: 'Ampel', body: 'HFV', health: true }, prefsOf({})).body).toBe('HFV');
  });
  test('Prüfer findet doppelte Satzteile und gleiche Titel/Text; alle Texte eines vollen Tages sind sauber', () => {
    expect(pushRepeats({ title: 'A', body: 'Pull Buoy, Brille, Pull Buoy' })).not.toEqual([]);
    expect(pushRepeats({ title: 'Wie war es heute', body: 'Wie war es heute' })).not.toEqual([]);
    const s = [{ id: 'a', sport: 'swim', title: 'Kraul mit Pull Buoy', plannedMinutes: 45, time: '17:00' }];
    const L = L0({ profile: { skills: { swimGear: ['buoy'] } }, days: [dayOf(MON, s), dayOf(add(MON, 1), [{ id: 'b', sport: 'swim', title: 'Kraul', plannedMinutes: 45, time: '06:30' }])] });
    for (const j of dayJobs(L, MON)) expect(pushRepeats(j), j.type + ': ' + j.body).toEqual([]);
  });
  test('Wochenrückblick zählt Extra-Einheiten und ist ohne Wiederholung', () => {
    const SUN = add(MON, 6);
    const L = L0({ days: [dayOf(MON, [{ id: 's1', sport: 'run', title: 'Lauf', plannedMinutes: 40 }])], state: { sessions: { s1: { completed: true, metrics: { min: 40 } } }, customWorkouts: { [add(MON, 2)]: [{ id: 'c1', sport: 'bike', title: 'Extra Rad', completed: true, metrics: { min: 50 } }] } } });
    const w = weeklyJob(L, at(SUN, 18));
    expect(w.body).toMatch(/1 von 1 Einheiten geschafft und 1 extra\./);
    expect(pushRepeats(w)).toEqual([]);
  });
});

describe('Zeitumstellung und Reisen: nichts doppelt, nichts ausgelassen', () => {
  test('prevMinFor: Frühjahr (01:55 → 03:00), Herbst (02:55 → 02:00), Reise nach Osten (+6 h) und Westen (−6 h)', () => {
    const t0 = Date.parse('2027-03-28T00:55:00Z');
    expect(prevMinFor({ date: '2027-03-28', min: 115, at: t0 }, at('2027-03-28', 3, 0), t0 + 5 * 60000)).toBe(115);
    expect(prevMinFor({ date: '2026-10-25', min: 175, at: t0 }, at('2026-10-25', 2, 0), t0 + 5 * 60000)).toBe(120);
    expect(prevMinFor({ date: MON, min: 6 * 60, at: t0 }, at(MON, 12, 0), t0 + 5 * 60000)).toBe(6 * 60);
    expect(prevMinFor({ date: MON, min: 12 * 60, at: t0 }, at(MON, 6, 0), t0 + 5 * 60000)).toBe(6 * 60);
    // nach langer Pause höchstens 35 min zurück
    expect(prevMinFor({ date: MON, min: 6 * 60, at: t0 }, at(MON, 12, 0), t0 + 6 * 3600000)).toBe(12 * 60 - 35);
  });
});

describe('echter 5-Minuten-Lauf mit Test-Datenbank', () => {
  let sent: any[] = [];
  beforeEach(() => { sent = []; setPushOverride(async (_s, body) => { sent.push(body); return { ok: true, status: 201 }; }); });
  afterEach(() => setPushOverride(null));
  async function setup() {
    const env: any = makeEnv({ VAPID_PRIVATE_JWK: 'x' });
    env.DB.db.exec(`INSERT INTO devices (id, user_id, name, token_hash, created_at, last_seen) VALUES ('d1', 1, 'iPhone', 'h', ${Date.now()}, ${Date.now()}); INSERT INTO push_subs (id, user_id, device_id, endpoint, p256dh, auth, created_at) VALUES ('p1', 1, 'd1', 'https://push.example/x', 'k', 'a', 1);`);
    return env;
  }
  /* einen Tag in 5-Minuten-Schritten (echte Zeit) in einer Zeitzone durchlaufen */
  async function runDay(env: any, L: any, tz: string, fromMs: number, hours = 24) {
    for (let t = fromMs; t < fromMs + hours * 3600000; t += 5 * 60000) await withTz(tz, async () => { await notifyTick(env, 1, { berlin: berlinParts(t), state: L, now: t }); });
  }
  const busyDay = () => {
    const nut = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [add(MON, -1 - i), { kcal: 2000 }]));
    return L0({ state: { nutrition: nut, trend: [] }, profile: { skills: { swimGear: ['buoy'] } }, days: [
      dayOf(MON, [{ id: 'a', sport: 'run', title: 'Lockerer Lauf', plannedMinutes: 40, time: '17:00' }]),
      dayOf(add(MON, 1), [{ id: 'b', sport: 'swim', title: 'Kraul mit Pull Buoy', plannedMinutes: 45, time: '06:30' }, { id: 'c', sport: 'run', title: 'Lauftest 30 min', plannedMinutes: 55, time: '17:00', spec: { kind: 'test', steps: [] } }])
    ] });
  };
  test('Tageslimit 3 (wichtigste zuerst), jede Mitteilung genau einmal', async () => {
    const env = await setup(); const L = busyDay();
    await runDay(env, L, 'Europe/Berlin', Date.parse(MON + 'T00:00:00+01:00'));
    // Auftrag 49: Protokoll mit Titel, Text und Auslöser je verschickter Mitteilung
    const rows = env.DB.db.prepare('SELECT key, title, body, reason FROM push_log WHERE skipped IS NULL').all() as any[];
    expect(rows.length).toBe(3);
    for (const r of rows) { expect(r.title, r.key).toBeTruthy(); expect(r.body, r.key).toBeTruthy(); expect(r.reason, r.key).toBeTruthy(); }
    expect(rows.find(r => r.key === 'eve-b').reason).toMatch(/^Frühe Einheit morgen: Start 06:30, eingetragen/);
    // möglich wären: Morgen, vor dem Lauf, Wie war's, Essen, Vorabend (Schwimmen 6:30) → 3, Vorabend dabei, Essen nicht
    expect(sent.length).toBe(3);
    expect(sent.map(s => s.tag)).toContain('eve-b');
    expect(sent.map(s => s.tag)).not.toContain('food');
    expect(new Set(sent.map(s => s.tag)).size).toBe(sent.length);
    for (const s of sent) expect(pushRepeats(s), s.title).toEqual([]);
  }, 120000);
  test('Zeitumstellung März und Oktober: Morgen-Mitteilung genau einmal zur richtigen Ortszeit', async () => {
    for (const day of ['2027-03-28', '2026-10-25']) {
      const env = await setup(); sent = [];
      const L = L0({ days: [dayOf(day, [{ id: 'z', sport: 'run', title: 'Lauf', plannedMinutes: 40 }])] });
      await runDay(env, L, 'Europe/Berlin', Date.parse(day + 'T00:00:00+01:00') - 3600000, 26);
      expect(sent.filter(s => s.tag === 'morning').length, day).toBe(1);
    }
  }, 120000);
  test('Reise nach Osten (Berlin → Bangkok um 05:00): Morgen-Mitteilung nicht ausgelassen; nach Westen (→ New York): nichts doppelt', async () => {
    const env = await setup(); const L = L0({ days: [dayOf(MON, [{ id: 'r', sport: 'run', title: 'Lauf', plannedMinutes: 40 }])] });
    const start = Date.parse(MON + 'T00:00:00+01:00');
    // bis 05:00 Berlin, dann in Bangkok (11:00 Ortszeit) – die Morgen-Mitteilung (06:45) wurde übersprungen, gilt aber bis 12 Uhr
    await runDay(env, L, 'Europe/Berlin', start, 5);
    await runDay(env, L, 'Asia/Bangkok', start + 5 * 3600000, 3);
    expect(sent.filter(s => s.tag === 'morning').length).toBe(1);
    const env2 = await setup(); sent = [];
    // Berlin bis 13:00 (Morgen schon da), dann New York (07:00 Ortszeit, gleicher Tag): nicht noch einmal
    await runDay(env2, L, 'Europe/Berlin', start, 13);
    await runDay(env2, L, 'America/New_York', start + 13 * 3600000, 10);
    expect(sent.filter(s => s.tag === 'morning').length).toBe(1);
  }, 120000);
});

/* Auftrag 49: „Morgen Test: so geht's“ mit denselben Teilen wie in der Einheit; Vorschau nur bei sehr langen Einheiten (eigene Art,
   19 Uhr); Monatsrückblick am 1. in der Morgen-Mitteilung; Protokoll mit Titel, Text ohne Gesundheitswerte und Auslöser */
describe('Auftrag 49: Mitteilungen', () => {
  const ctx = { runThrSec: 330, lthrRun: 170, css: 120, crawl100: 130, pool: 25 } as any;
  const unit = (id: string, spec: any) => { const b = W.build(spec); return { id, sport: spec.sport, title: b.title, plannedMinutes: b.plannedMinutes, spec: b.spec }; };
  test('Test-Vortag: Teile A/B/C aus der Anleitung, Titel „Morgen Test“', () => {
    for (const spec of [W.swimCheck(ctx, null), W.swimTest(ctx), W.runTest(ctx), W.run5kTest(ctx), W.bikeTest(ctx), W.bike2x8Test(ctx), W.bikeRampTest(ctx), W.swimT30Test(ctx)]) {
      const t = unit('t', spec);
      const j = dayJobs(L0({ days: [dayOf(MON, []), dayOf(add(MON, 1), [t])] }), MON).filter(x => x.type === 'testEve');
      expect(j, t.title).toHaveLength(1);
      expect(j[0].title).toMatch(/^Morgen Test: /); expect(j[0].title.length).toBeLessThanOrEqual(45);
      expect(j[0].body).toMatch(/^So geht's: A: /); expect(j[0].body).not.toMatch(/\(\(|undefined/);
      expect(j[0].why).toBe('Test morgen');
    }
  });
  test('Vorschau „Morgen: …“ nur für Einheiten ab 2 h, um 19 Uhr, als eigene Art', () => {
    const long = { id: 'l', sport: 'bike', title: 'Lange Ausfahrt 150 min', plannedMinutes: 150, hard: false, spec: { kind: 'long', steps: [] } };
    const mid = { id: 'm', sport: 'run', title: 'Langer Lauf 80 min', plannedMinutes: 80, spec: { kind: 'long', steps: [] } };
    const j = dayJobs(L0({ days: [dayOf(MON, []), dayOf(add(MON, 1), [long])] }), MON).filter(x => /^look-/.test(x.key));
    expect(j).toHaveLength(1); expect(j[0].type).toBe('eveLook'); expect(j[0].at).toBe(19 * 60); expect(j[0].why).toMatch(/150 min/);
    expect(dayJobs(L0({ days: [dayOf(MON, []), dayOf(add(MON, 1), [mid])] }), MON).filter(x => /^look-/.test(x.key))).toEqual([]);
    // abgeschaltet über „Vorabend“
    expect(dayJobs(L0({ days: [dayOf(MON, []), dayOf(add(MON, 1), [long])] }), MON, prefsOf({ notify: { types: { eveEarly: false } } })).filter(x => /^look-/.test(x.key))).toEqual([]);
  });
  test('am 1.: Monatsrückblick in der Morgen-Mitteilung, keine zusätzliche', () => {
    const FIRST = '2027-02-01';
    const done: any = {}; const days: any[] = [];
    for (let i = 1; i <= 4; i++) { const d = add('2027-01-01', i * 6); days.push(dayOf(d, [{ id: 'r' + i, sport: 'run', title: 'Lockerer Lauf 40 min', plannedMinutes: 40 }])); done['r' + i] = { completed: true, metrics: { min: '40', km: '7' } }; }
    days.push(dayOf(FIRST, [{ id: 'x', sport: 'run', title: 'Lockerer Lauf 40 min', plannedMinutes: 40 }]));
    const L = L0({ days, state: { sessions: done } });
    const m = dayJobs(L, FIRST).filter(x => x.type === 'morning');
    expect(m).toHaveLength(1); expect(m[0].body).toMatch(/Im Januar: 4 Einheiten/); expect(m[0].why).toMatch(/Monatsrückblick/);
    const m2 = dayJobs(L, add(FIRST, 1)).filter(x => x.type === 'morning');
    expect(m2.every(x => !/Im Januar/.test(x.body))).toBe(true);
  });
  test('Protokoll: Titel, Text ohne Gesundheitswerte, Auslöser', () => {
    const job = { type: 'morning', key: 'morning', title: '🟢 Gut erholt', body: 'HRV 62, Ruhepuls 48. Heute: Lockerer Lauf.', health: true, safe: { title: 'Guten Morgen', body: 'Heute: Lockerer Lauf. Deine Ampel steht in der App.' }, why: 'Morgenzeit 06:45' };
    expect(logView(job)).toEqual({ title: 'Guten Morgen', body: 'Heute: Lockerer Lauf. Deine Ampel steht in der App.', reason: 'Morgenzeit 06:45' });
    expect(logView({ type: 'x', key: 'warn-red-2027-01-04', title: '🔴 Ampel rot', body: 'HRV deutlich unter normal.' }, true).body).not.toMatch(/HRV/);
    expect(logView({ type: 'x', key: 'warn-adj-2027-01-04-a', title: 'Plan angepasst', body: 'Intervalle → locker' }, true)).toEqual({ title: 'Plan angepasst', body: 'Intervalle → locker', reason: 'Plan angepasst' });
    expect(startWhy({ min: 7 * 60, src: 'gelernt' })).toBe('Start 07:00, gelernt aus den Aufzeichnungen dieses Wochentags');
  });
});
