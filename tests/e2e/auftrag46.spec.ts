/* Auftrag 46: Kopf der Einheit, Ablauf mit getauschten Sätzen, nicht eingetragen, Strecke/Zeit/Pace mit echter Eingabe, Coach-Leiste. */
import { test, expect } from './storage-harness';
import { type Page, type Locator } from '@playwright/test';
import { seed, open, openPlanSession, stored, TODAY, narrowText, squeezedText, writeStored } from './helpers';
import * as W from '../../shared/workouts';
import { textIssues } from '../../shared/texttidy';

const CTX: any = { runThrSec: 300, lthrRun: 170, lthrBike: 160, bikeKmh: 30, css: 150, breast100: 170, pool: 25, gear: ['buoy', 'board'] };
const SWIM = W.build({ sport: 'swim', kind: 'technique', ctx: CTX, steps: [{ part: 'warm', m: 200, zone: 1, mode: 'breast' }, { part: 'main', reps: 4, m: 25, zone: 1, mode: 'drill', restSec: 20, drill: 'fingertip' },
  { part: 'main', reps: 2, m: 100, zone: 2, mode: 'crawl', restSec: 25 }, { part: 'main', reps: 2, m: 150, zone: 2, mode: 'pull', restSec: 25, gear: ['buoy'] }, { part: 'main', reps: 2, m: 100, zone: 2, mode: 'breast', restSec: 25 }, { part: 'cool', m: 100, zone: 1, mode: 'breast' }] } as any);
const RUN = W.build(W.runIntervals(CTX, 3, 4, 2)), BIKE = W.build(W.bikeEasy(CTX, 60));
async function seed46(page: Page, o: { rows?: any[]; pool?: number } = {}) {
  await seed(page, { extra: (d: any) => {
    const day = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.date === TODAY);
    day.sessions = [{ id: 'sw46', sport: 'swim', ...SWIM }, { id: 'ru46', sport: 'run', ...RUN }, { id: 'bi46', sport: 'bike', ...BIKE }];
    const metrics = o.rows ? { intervals: o.rows, hr: '124' } : {};
    d.sessions = { ...(d.sessions || {}), sw46: { completed: true, rpe: '3', metrics, metricsSrc: o.rows ? { intervals: 'manual', hr: 'healthfit' } : {}, metricsManual: o.rows ? { intervals: true } : {} }, ru46: { completed: true, metrics: {} }, bi46: { completed: true, metrics: {} } };
    if (o.pool && d.profile) d.profile.skills = { ...(d.profile.skills || {}), poolM: o.pool };
  } });
}
const sheet = (p: Page) => p.locator('#sheetPanel'), sub = (p: Page) => p.locator('#subPanel');
const SWAP = [{ ti: 0, set: 2, m: 150, sec: 234, stroke: 'crawl', gear: ['buoy'] }, { ti: 1, set: 2, m: 150, sec: 237, stroke: 'crawl', gear: ['buoy'] }, { ti: 2, set: 3, m: 100, sec: 158, stroke: 'crawl', gear: [] }, { ti: 3, set: 3, m: 100, sec: 158, stroke: 'crawl', gear: [] }, { ti: 4, set: 4 }, { ti: 5, set: 4 }];
async function type(loc: Locator, raw: string) { await loc.click(); await loc.fill(''); if (raw) await loc.pressSequentially(raw, { delay: 15 }); await loc.blur(); }
const rowOf = async (page: Page, id: string, i: number) => ((await stored(page)).sessions[id].metrics.intervals || [])[i] || {};

test('getauschte Sätze: im Ziel bzw. nicht eingetragen; Kopf in voller Breite; gemacht und ausgelassen antippen', async ({ page }, info) => {
  await seed46(page, { rows: SWAP }); await open(page, '/?go=plan'); await openPlanSession(page, 'sw46');
  const w = await sheet(page).evaluate(el => { const k = el.querySelector('[data-kopf]')!.getBoundingClientRect(), t = el.querySelector('.kopf-txt')!.getBoundingClientRect(), b = el.querySelector('[data-badge]')!.getBoundingClientRect(); return { share: t.width / k.width, below: t.top >= b.bottom - 1 }; });
  expect(w.share).toBeGreaterThan(0.95); expect(w.below).toBe(true);
  const ab = sheet(page).locator('.ablauf');
  await expect(ab).not.toContainText('zusätzlich'); await expect(ab).not.toContainText('kürzer'); await expect(ab).not.toContainText('zu hart');
  await expect(sheet(page).locator('[data-kopf-order]')).toHaveText('Reihenfolge anders');
  await expect(ab.locator('[data-iv-set] .pill', { hasText: 'nicht eingetragen' })).toHaveCount(2);
  expect(await narrowText(page)).toEqual([]);
  // Blatt fertig eingeblendet (deckend), Hinweis weg
  await expect(page.locator('.toast')).toBeHidden({ timeout: 10000 }); await page.waitForTimeout(500);
  expect(await sheet(page).evaluate(el => el.getAnimations().length + (getComputedStyle(el).opacity === '1' ? 0 : 1))).toBe(0);
  await page.screenshot({ path: info.outputPath('kopf.png') }); await ab.scrollIntoViewIfNeeded(); await ab.screenshot({ path: info.outputPath('ablauf.png') });
  await ab.locator('[data-iv-set] [data-act="iv-mark"][data-how="done"]').click();
  await expect(ab.locator('[data-iv-set] .pill', { hasText: 'nicht eingetragen' })).toHaveCount(0);
  await ab.locator('[data-sec-part="tech"] [data-act="sec-mark"][data-how="skip"]').click();
  await expect(sheet(page).locator('[data-kopf-changes]')).toContainText('ohne Technik');
});

for (const pool of [25, 50]) test(`Schwimmen ${pool}-m-Becken: nur Zeit, nur Pace, ändern, leeren, Strecke ergänzen, Widerspruch`, async ({ page }) => {
  test.setTimeout(90000);
  await seed46(page, { pool }); await open(page, '/?go=plan'); await openPlanSession(page, 'sw46');
  await sheet(page).locator('[data-iv-row="0"]').click();
  const f = (k: string) => sub(page).locator(`#iv-0-${k}`);
  await type(f('sec'), '245'); await expect(f('pace100')).toHaveValue('2:45'); await expect(sub(page).locator('[data-calc]')).toHaveCount(1);
  await type(f('sec'), '240'); await expect(f('pace100')).toHaveValue('2:40');
  await type(f('pace100'), ''); await expect(f('pace100')).toHaveValue(''); await expect(f('sec')).toHaveValue('2:40');
  await type(f('sec'), ''); await expect(f('sec')).toHaveValue('');
  await type(f('pace100'), '240'); await expect(f('sec')).toHaveValue('2:40');
  // beides selbst: Widerspruch fragt, gespeichert ist trotzdem beides
  await type(f('sec'), ''); await type(f('pace100'), ''); await type(f('sec'), '312'); await type(f('pace100'), '246');
  await expect(sub(page).locator('[data-conflict]')).toContainText('Zeit inklusive Pause?');
  await expect.poll(async () => { const r = await rowOf(page, 'sw46', 0); return [r.sec, r.pace100]; }).toEqual([192, '2:46']);
  await sub(page).locator('[data-conflict] [data-how="rest"]').click();
  await expect(sub(page).locator('[data-conflict]')).toHaveCount(0); await expect(f('sec')).toHaveValue('2:46');
  // Strecke aus Zeit und Pace passt zur Bahn
  await type(f('m'), ''); await type(f('sec'), '530'); await type(f('m'), '');
  await expect.poll(async () => { const m = (await rowOf(page, 'sw46', 0)).m; return m == null || m % pool === 0; }).toBe(true);
});

test('Laufen Wiederholung und Abschnitt (km), Rad Abschnitt (km/h): das dritte Feld rechnet die App', async ({ page }) => {
  test.setTimeout(90000);
  await seed46(page); await open(page, '/?go=plan'); await openPlanSession(page, 'ru46');
  await sheet(page).locator('[data-iv-row="0"]').click();
  // nur die Strecke: keine erfundene Pace aus der geplanten Dauer; mit der Zeit dann schon
  await type(sub(page).locator('#iv-0-m'), '800'); await expect(sub(page).locator('#iv-0-pace')).toHaveValue('');
  await type(sub(page).locator('#iv-0-sec'), '400'); await expect(sub(page).locator('#iv-0-pace')).toHaveValue('5:00');
  await sub(page).locator('[data-act="sub-close"].btn').click();
  await sheet(page).locator('[data-sec-part="warm"] .ab-row').click();
  await type(sub(page).locator('#sec-warm-km'), '2'); await type(sub(page).locator('#sec-warm-min'), '12'); await expect(sub(page).locator('#sec-warm-pace')).toHaveValue('6:00');
  await sub(page).locator('[data-act="sub-close"].btn').click(); await sheet(page).locator('[data-act="sheet-close"]').click();
  await openPlanSession(page, 'bi46'); await sheet(page).locator('[data-sec-part="main"] .ab-row').click();
  await type(sub(page).locator('#sec-main-km'), '15'); await type(sub(page).locator('#sec-main-speed'), '30'); await expect(sub(page).locator('#sec-main-min')).toHaveValue('30');
});

test('Textbereich mindestens 60 % breit: Einheit geplant, erledigt, anders, ausgefallen und alle Tabs', async ({ page }) => {
  test.setTimeout(120000);
  const bad: string[] = [];
  for (const [name, set] of [['geplant', { completed: false, metrics: {} }], ['erledigt', null], ['anders', { completed: true, metrics: { intervals: [{ ti: 0, set: 2, m: 200, sec: 320, stroke: 'breast', gear: [] }, { ti: 1, set: 2, skip: true }] }, metricsSrc: { intervals: 'manual' }, metricsManual: { intervals: true } }], ['ausgefallen', { completed: false, skipped: true, skipReason: 'müde nach der Arbeit', metrics: {} }]] as const) {
    await seed46(page, { rows: SWAP }); await open(page, '/?go=plan');
    if (set) { const s = await stored(page); s.sessions.sw46 = set; await writeStored(page, s); await page.reload(); await page.waitForSelector('main'); await open(page, '/?go=plan'); }
    await openPlanSession(page, 'sw46'); await page.waitForTimeout(300);
    bad.push(...(await squeezedText(page)).map(x => name + ': ' + x));
  }
  for (const go of ['heute', 'plan', 'coach', 'fortschritt', 'mehr']) { await open(page, '/?go=' + go); await page.waitForTimeout(250); bad.push(...(await squeezedText(page)).map(x => go + ': ' + x)); }
  expect(bad).toEqual([]);
});

test('Coach unten: feste, deckende Leiste; letzte Nachricht ganz lesbar, Zähler über der Tab-Leiste', async ({ page }, info) => {
  await seed(page, { extra: (d: any) => { d.coachMsgs = d.coachMsgs || {}; for (let i = 0; i < 14; i++) d.coachMsgs['m' + i] = { id: 'm' + i, at: Date.now() - (14 - i) * 60000, date: TODAY, kind: 'info', from: 'coach', text: `Nachricht ${i}: kurzer Text zum Lesen.` }; } });
  await open(page, '/?go=coach');
  const read = () => page.evaluate(() => { const r = (s: string) => { const l = document.querySelectorAll(s); return l[l.length - 1]?.getBoundingClientRect(); }; const dock = r('[data-coach-dock]')!, tab = r('.tabbar')!, msg = r('.feed .msg')!, note = r('.dock-note')!, inp = r('.composer')!, q = r('[data-quick]')!;
    return { dockBottom: dock.bottom, vh: innerHeight, msgOk: msg.bottom <= dock.top + 1, noteOk: note.bottom <= tab.top + 1, order: q.bottom <= inp.top + 1, bg: getComputedStyle(document.querySelector('[data-coach-dock]')!, '::before').backgroundColor }; });
  await page.evaluate(() => scrollTo(0, 300)); await page.waitForTimeout(200); const mid = await read();
  expect(mid.dockBottom).toBeGreaterThanOrEqual(mid.vh - 1); expect(mid.noteOk).toBe(true); expect(mid.order).toBe(true); expect(mid.bg).toMatch(/^rgb\(/);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(200); const end = await read();
  expect(end.msgOk).toBe(true); expect(end.noteOk).toBe(true);
  await page.screenshot({ path: info.outputPath('coach.png') });
});

test('Coach-Nachricht: Kernaussage, Details erst beim Antippen; alte Texte in einfacher Sprache', async ({ page }) => {
  await seed(page, { extra: (d: any) => { d.coachMsgs = { old: { id: 'old', at: Date.now() - 60000, date: TODAY, kind: 'session', from: 'coach', title: 'Bewertung aktualisiert: Schwimmen: Kraul lernen, Stufe 5: 100-m-Stücke Kraul · Beinschlag (1.250 m)',
    text: 'Korrigiert: neu bewertet mit deinen geänderten Werten. Die alte Bewertung gilt nicht mehr.\n\nSchwimmen: 42 min, Puls 124. Das Wichtigste steht hier. Der Rest gehört in die Details, weil er nur auf Nachfrage gebraucht wird. Noch ein Satz mit mehr Einzelheiten zur Einheit. Und ein letzter Satz, damit der Text lang genug ist.' } }; } });
  await open(page, '/?go=coach'); const m = page.locator('[data-msg="old"]');
  await expect(m.locator('.h')).toHaveText('Bewertung: Schwimmen: 100-m-Stücke Kraul, 1.250 m'); await expect(m.locator('[data-updated]')).toHaveText('aktualisiert'); await expect(m).not.toContainText('Neu bewertet');
  await expect(m).not.toContainText('Korrigiert'); const more = m.locator('[data-msg-more]'); await expect(more.locator('.mt')).toBeHidden(); await more.locator('summary').click(); await expect(more.locator('.mt')).toContainText('letzter Satz');
});

test('Teamsport: zwei Saison-Zeiträume (Halle und Feld) eintragen, entfernen', async ({ page }) => {
  await seed(page); await open(page, '/?go=mehr:beruecksichtigungen');
  const ed = page.locator('[data-team-editor]').first(); if (!await ed.locator('[data-team]').count()) await ed.locator('[data-act="tm-add"]').click();
  await ed.locator('[data-act="tm-season-mode"][data-v="months"]').first().click(); await ed.locator('[data-act="tm-season-add"]').first().click();
  await expect(ed.locator('[data-team="0"] [data-team-season]')).toHaveCount(2);
  await ed.locator('[data-team="0"] [data-team-season="1"] select').first().selectOption('11'); await ed.locator('[data-team="0"] [data-team-season="1"] select').last().selectOption('2');
  await expect(ed.locator('[data-team="0"] [data-team-summary]')).toContainText('Nov–Feb'); expect(await narrowText(page)).toEqual([]);
  await ed.locator('[data-team="0"] [data-act="tm-season-del"]').click(); await expect(ed.locator('[data-team="0"] [data-team-season]')).toHaveCount(1);
});

test('Text-Prüfer über die Bildschirme: keine internen Wörter, keine langen Titel, keine doppelten Titel in einer Karte', async ({ page }) => {
  test.setTimeout(90000); const bad: string[] = [];
  await seed46(page, { rows: SWAP });
  for (const go of ['heute', 'plan', 'coach', 'fortschritt', 'mehr', 'mehr:verbindungen', 'mehr:profil', 'mehr:zonen']) {
    await open(page, '/?go=' + go); await page.waitForTimeout(150);
    bad.push(...textIssues(await page.locator('main').innerText(), {}).map(x => `${go}: ${x}`));
    for (const t of await page.locator('.li .t:visible').allInnerTexts()) if (t.trim().length > 60) bad.push(`${go}: Zeilentitel ${t.length}: ${t}`);
  }
  await open(page, '/?go=plan'); await openPlanSession(page, 'sw46'); bad.push(...textIssues(await sheet(page).innerText(), {}).map(x => 'Einheit: ' + x));
  expect(bad).toEqual([]);
});

test('Rad-Wiederholung: neues Feld Strecke eintippen, Tempo wird berechnet, nach dem Neuladen gleich; Unsinn wird abgelehnt', async ({ page }) => {
  const IV = W.build(W.bikeSweetSpot(CTX, 2, 10));
  await seed(page, { extra: (d: any) => { const day = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.date === TODAY); day.sessions = [{ id: 'bi47', sport: 'bike', ...IV }]; d.sessions = { ...(d.sessions || {}), bi47: { completed: true, metrics: {} } }; } });
  await open(page, '/?go=plan'); await openPlanSession(page, 'bi47'); await sheet(page).locator('[data-iv-row="0"]').click();
  await type(sub(page).locator('#iv-0-m'), '5 km'); await type(sub(page).locator('#iv-0-sec'), '1000'); await expect(sub(page).locator('#iv-0-speed')).toHaveValue('30');
  await expect.poll(async () => { const r = await rowOf(page, 'bi47', 0); return [r.m, r.sec, r.speed]; }).toEqual([5000, 600, 30]);
  await type(sub(page).locator('#iv-0-m'), '500'); await expect(sub(page).locator('#iv-0-m')).toHaveAttribute('aria-invalid', 'true'); expect((await rowOf(page, 'bi47', 0)).m).toBe(5000);
  await page.reload(); await open(page, '/?go=plan'); await openPlanSession(page, 'bi47'); await sheet(page).locator('[data-iv-row="0"]').click(); await expect(sub(page).locator('#iv-0-m')).toHaveValue('5'); await expect(sub(page).locator('#iv-0-speed')).toHaveValue('30');
});

test('Heute fragt einmal, ob das nie genutzte Morgen-Zeitfenster weg soll; „Entfernen“ wirkt und bleibt nach dem Neuladen', async ({ page }) => {
  const with2 = (d: any) => {
    d.profile = { ...d.profile, morning: { days: [1, 3], label: 'vor der Schule', minutes: 45 }, timeAsked: {} };
    d.activities = Object.fromEntries(Array.from({ length: 12 }, (_, i) => { const date = new Date(Date.parse(TODAY + 'T12:00:00Z') - (i * 3 + 1) * 86400000).toISOString().slice(0, 10); return [`e${i}`, { id: `e${i}`, source: 'manual', sport: 'run', date, startMs: Date.parse(date + 'T16:00:00Z'), min: 40, km: 7 }]; }));
  };
  await seed(page, { extra: with2 }); await open(page, '/?go=heute');
  const card = page.locator('[data-time-ask="morning"]'); await expect(card).toContainText('Morgen-Zeitfenster entfernen?');
  expect(await squeezedText(page)).toEqual([]); expect(await narrowText(page)).toEqual([]);
  await card.locator('[data-act="ta-yes"]').click(); await expect(page.locator('[data-time-ask]')).toHaveCount(0);
  const p = (await stored(page)).profile; expect(p.morning).toBeNull(); expect(p.timeAsked.morning).toBe(true);
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty(); await expect(page.locator('[data-time-ask]')).toHaveCount(0);
});

test.describe('mit Server', () => {
  test.skip(({ browserName }) => browserName === 'webkit', 'Server-Abläufe einmal reichen (Chromium)');
  test('Betreiber sieht „Zu prüfen“, Verbindung zeigt den letzten erfolgreichen Abruf', async ({ page, request }) => {
    await request.post('/__reset'); const admin = await (await request.post('/api/setup', { data: { name: 'iPhone Betreiber' } })).json();
    await seed(page);
    await page.addInitScript(a => { if (!sessionStorage.getItem('__s46')) { localStorage.setItem('ec_sync_auth', a); localStorage.setItem('ec_owner', '1'); localStorage.setItem('ec_me', JSON.stringify({ role: 'admin', entitlements: {} })); sessionStorage.setItem('__s46', '1'); } }, JSON.stringify({ token: admin.token, deviceId: admin.deviceId, userId: 1 }));
    const real = await (await request.get('/api/connections', { headers: { Authorization: 'Bearer ' + admin.token } })).json();
    const oura = { id: 'oura', label: 'Oura', kind: 'oauth', availability: 'ready', configured: true, status: 'connected', lastSyncAt: Date.parse('2026-10-14T05:15:00Z'), lastOkAt: Date.parse('2026-10-14T05:15:00Z'), stats: {}, secrets: [] };
    try {
      await page.route('**/api/admin/errors', r => r.fulfill({ json: { groups: [], operator: [], issues: [{ key: 'conn:oura', text: 'Oura: 2 Nutzer müssen neu verbinden, weil der Dienst die Anmeldung abgelehnt hat.', urgent: true }] } }));
      await page.route('**/api/connections', r => r.fulfill({ json: { ...real, connections: real.connections.map((c: any) => (c.id === 'oura' ? { ...c, ...oura } : c)) } }));
      await open(page, '/?go=feedback');
      const list = page.locator('[data-op-issues]'); await expect(list).toContainText('2 Nutzer müssen neu verbinden'); await expect(list).toContainText('dringend');
      expect(await squeezedText(page)).toEqual([]);
      await open(page, '/?go=mehr&open=verbindungen'); await page.locator('[data-act="conn-open"][data-id="oura"]').click();
      await expect(page.locator('[data-conn-ok]')).toContainText('Letzter erfolgreicher Abruf');
    } finally { await page.unrouteAll({ behavior: 'wait' }); }
  });
});
