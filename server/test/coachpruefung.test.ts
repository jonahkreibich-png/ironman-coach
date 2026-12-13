/* Auftrag 51, Schritt 5: der Coach-Prüfer für echte Nachrichten (scripts/coach-pruefung.ts) bleibt lauffähig und findet die Fehlerarten,
   die er in den echten Daten gefunden hat. Test-Datenbank statt Kopie, gleicher Weg wie die App (Prüfung gegen die Daten, plainText, Kartentitel). */
import { test, expect } from 'vitest';
import { makeEnv, call } from './multiuser.test';
import { coachPruefung } from '../../scripts/coach-pruefung';

const today = '2026-12-05';
const add = (s: string, n: number) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

test('Coach-Prüfer: Unterschiede bleiben, gleicher Text in 7 Tagen und Titel im Text werden gefunden, Kartentitel wie in der App', async () => {
  const env: any = makeEnv();
  const T = (await call(env, 'POST', '/api/setup', { name: 'iPhone' })).data.token;
  const msg = (id: string, date: string, kind: string, title: string, text: string) => ({ kind: 'coachMsg', key: id, data: { id, at: Date.parse(date + 'T06:00:00Z'), date, kind, from: 'coach', title, text }, updatedAt: 1 });
  const rate = 'Du schwimmst im Schnitt etwa 22,4 m pro Minute (mit Pausen). Die kommenden Schwimmeinheiten rechnen damit.';
  await call(env, 'POST', '/api/sync', { since: 0, changes: [
    { kind: 'plan', key: 'main', data: { meta: {}, weeks: [{ weekNumber: 1, startDate: add(today, -4), endDate: add(today, 2), days: [{ date: today, sessions: [{ id: 'r1', sport: 'run', title: 'Lockerer Lauf 40 min', plannedMinutes: 40 }] }] }] }, updatedAt: 1 },
    { kind: 'profile', key: 'main', data: { name: 'Test', birthYear: 1990, sex: 'm', sports: ['swim', 'bike', 'run'] }, updatedAt: 1 },
    { kind: 'trend', key: today, data: { date: today, restingHR: 67, hrv: 40 }, updatedAt: 1 },
    msg('msg-brief-' + today, today, 'briefing', 'Ampel 🔴', 'Moin! Ampel rot (40/100): Ruhe oder nur ganz locker. Dein Ruhepuls ist 10 Schläge höher als normal. Heute: Lockerer Lauf 40 min.'),
    msg('msg-swimrate-' + add(today, -3), add(today, -3), 'adjust', 'Schwimmen an dein Tempo angepasst', rate),
    msg('msg-swimrate-' + today, today, 'adjust', 'Schwimmen an dein Tempo angepasst', rate),
    msg('msg-plancheck-' + today, today, 'adjust', 'Plan an die Trainingsregeln angepasst', 'Ich habe deinen Plan mit den Trainingsregeln abgeglichen und eine Einheit angepasst, zum Beispiel: Lauf (Mo 7.12.): 40 → 35 min.'),
    msg('msg-stage-x-' + today, today, 'info', 'Etappenziel erreicht 🎉', 'Laufen: Etappenziel erreicht, Schwellen-Pace 5:29/km (Ziel war 5:20/km).'),
    { kind: 'coachMsg', key: 'msg-u1', data: { id: 'msg-u1', at: Date.parse(today + 'T07:00:00Z'), date: today, kind: 'chat', from: 'user', text: 'Wie geht es mir heute?' }, updatedAt: 1 }
  ] }, T);
  const r = await coachPruefung(env.DB, today, 30);
  const by = (id: string) => r.msgs.find(m => m.id === id)!;
  // Fehlerart C2: Unterschied „10 Schläge höher“ bleibt (vorher wurde daraus „67“)
  expect(by('msg-brief-' + today).neu).toContain('10 Schläge höher als normal');
  expect(by('msg-brief-' + today).nachher.join()).not.toMatch(/Zahl passt nicht|Kernaussage zu lang/);
  // gleicher Text innerhalb von 7 Tagen
  expect(by('msg-swimrate-' + today).nachher.join()).toContain('gleicher Text wie am ' + add(today, -3));
  expect(by('msg-swimrate-' + add(today, -3)).nachher.join()).not.toContain('gleicher Text');
  // Kartentitel wie in der App: „Plan angepasst“ ist kein internes Wort; der Text selbst wird über plainText umgeschrieben
  expect(by('msg-plancheck-' + today).nachher).toEqual([]);
  expect(by('msg-plancheck-' + today).vorher.join()).toMatch(/Trainingsregeln/);
  // Titel im Text wiederholt (alter Etappenziel-Text)
  expect(by('msg-stage-x-' + today).nachher.join()).toContain('Titel im Text wiederholt');
  // freie Chat-Fragen: die echte Frage geht noch einmal an den Coach (ohne KI), die Antwort durch dieselben Prüfer
  expect(r.chat).toHaveLength(1);
  expect(r.chat[0]).toMatchObject({ frage: 'Wie geht es mir heute?' });
  expect(r.chat[0].antwort.length).toBeGreaterThan(10);
  expect(r.chat[0].befunde.filter(f => /Absturz/.test(f))).toEqual([]);
  expect(r.msgs.some(m => m.id === 'msg-u1')).toBe(false);
});
