// Phase 5 auf dem lokalen Server: Abo, Verschlüsselung, Zeitplan, Ruhezeit, Tageslimit.
const BASE = process.env.API || 'http://localhost:8787';
const MOCK = 'http://127.0.0.1:8798';
let failed = 0;
function ok(cond, msg) { if (cond) console.log('  ✓ ' + msg); else { failed++; console.log('  ✗ ' + msg); } }
async function call(method, path, body, token) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const msgs = async () => (await fetch(MOCK + '/messages')).json();
const reset = () => fetch(MOCK + '/reset', { method: 'POST' });
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
const dow = 2; // Dienstag simulieren (Schultag)
const add = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const tick = (hour, minute, extra) => call('POST', '/api/test/tick', Object.assign({ date: today, hour, minute, dow }, extra || {}), T);

const T = (await call('POST', '/api/setup', { name: 'Test' })).data.token;
let r = await call('GET', '/api/push/key');
ok(r.status === 200 && r.data.key.length === 87, 'Öffentlicher VAPID-Schlüssel abrufbar');
const sub = await (await fetch(MOCK + '/sub')).json();
r = await call('POST', '/api/push/subscribe', { subscription: sub }, T);
ok(r.status === 200, 'Abo gespeichert');
r = await call('POST', '/api/push/test', null, T);
let m = await msgs();
ok(r.data.delivered === 1 && m.length === 1 && !!m[0].title && !m[0].error, 'Test-Mitteilung: VAPID gültig, Inhalt entschlüsselt' + (m[0] && m[0].error ? ' (' + m[0].error + ')' : ''));

// Plan: heute Rad 17:30 (Text), morgen früher Lauf, Trend mit Morgenwerten
const days = [
  { date: today, sessions: [{ id: 't-bike', sport: 'bike', title: 'Sweet-Spot 3×8', zone: 'Zone 3-4', plannedMinutes: 60, description: 'Start 17:30 nach der Schule' }] },
  { date: add(today, 1), sessions: [{ id: 'm-run', sport: 'run', title: 'Lockerer Lauf', zone: 'Zone 2', plannedMinutes: 40, description: 'Vor der Schule, 6:15' }] }
];
const changes = [
  { kind: 'plan', key: 'main', data: { meta: { runIntervalsAllowed: true }, weeks: [{ weekNumber: 1, startDate: today, days }] }, updatedAt: 1 },
  { kind: 'settings', key: 'main', data: { settings: { lthrBike: 162, lthrRun: 170, readiness: { rhrMax: 56, hrvMin: 65, tempMax: 0.5 } }, nutritionProfile: { age: 17, heightCm: 184, weightKg: 73, pal: 1.4 } }, updatedAt: 1 },
  { kind: 'trend', key: today, data: { date: today, hrv: 72, restingHR: 50, sleepHours: 8.8, sleepQuality: 8 }, updatedAt: 1 }
];
await call('POST', '/api/sync', { since: 0, changes }, T);

await reset();
await tick(6, 40);
r = await tick(6, 45);
m = await msgs();
ok(m.length === 1 && /^(🟢|🟡|🔴) /u.test(m[0].title) /* Auftrag 46: kurzer Titel */ && /17:30 zügig/.test(m[0].body) /* Auftrag 53: Fachwort im Titel umschrieben (W1) */ && m[0].url.includes('go=heute'), 'Morgens 6:45 (Schultag): Ampel und Einheit des Tages' + JSON.stringify(m[0] || {}));
ok(m[0] && m[0].badge === 1, 'App-Icon-Badge: 1 offene Einheit');
await tick(16, 25);
r = await tick(16, 35);
m = await msgs();
ok(m.length === 2 && /^17:30: zügig/.test(m[1].title) && /bpm/.test(m[1].body) && /Harte Einheit/.test(m[1].body), '1 h vor 17:30: Einheit, Pulsbereich, Hinweis passend zur Einheit (Auftrag 43)');
r = await tick(16, 40);
ok((await msgs()).length === 2, 'Nicht doppelt');
await tick(17, 55);
r = await tick(18, 5);
m = await msgs();
ok(m.length === 2, '18:00: kein Essens-Hinweis, weil hier nie Essen eingetragen wird (Auftrag 43)');
await tick(20, 40);
r = await tick(20, 50);
m = await msgs();
// Auftrag 43: Vorabend vor dem frühen Lauf (6:15) ist die dritte; danach ist das Tageslimit (3) erreicht
ok(m.length === 3 && /Morgen 06:15/.test(m[2].title) && /ins Bett/.test(m[2].body), 'Vorabend: frühe Einheit morgen mit Bettzeit (3. Mitteilung)');
r = await tick(21, 10);
ok((await msgs()).length === 3, 'Höchstens 3 pro Tag');
await call('POST', '/api/sync', { since: 0, changes: [{ kind: 'trend', key: today, data: { date: today, hrv: 72, restingHR: 50, sleepHours: 8.8, bodyTemp: 0.6 }, updatedAt: Date.now() }] }, T);
r = await tick(21, 30);
m = await msgs();
ok(m.length === 4 && /Temperatur/.test(m[3].title) && m[3].urgent, 'Warnung Temperatur +0,6 kommt trotzdem (4. Mitteilung)');
r = await tick(22, 0);
ok((await msgs()).length === 4, 'Danach ist Schluss für heute');

// Ruhezeit: neuer Tag simulieren über anderes Datum
await reset();
const tomorrow = add(today, 1), tdow = (dow + 1) % 7;
await call('POST', '/api/test/tick', { date: tomorrow, hour: 22, minute: 25, dow: tdow }, T);
await reset(); // was um 22:25 noch rausging (z. B. eine gestern zurückgehaltene Warnung), zählt hier nicht
r = await call('POST', '/api/test/tick', { date: tomorrow, hour: 22, minute: 45, dow: tdow }, T);
ok(r.data.quiet === true && (await msgs()).length === 0, 'Ruhezeit ab 22:30: nichts');

console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Tests bestanden');
process.exit(failed ? 1 : 0);
