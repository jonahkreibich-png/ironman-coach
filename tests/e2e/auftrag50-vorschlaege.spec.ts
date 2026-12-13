/* Auftrag 50, Punkt 4: Vorschläge AA (Test-Felder aus der Uhr mit Vorschau „Passt“ / „Anpassen“ / „Nicht übernehmen“), AB (Verlauf der Tests
   gleicher Art unter Zonen und Tests), AC („Lauftest fällig“ im Coach). Antippen wie ein Mensch, neu laden, schmaler Bildschirm. */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open, openPlanSession, stored, TODAY, narrowText } from './helpers';
import * as W from '../../shared/workouts';
import { parseFit } from '../../shared/activity/fit';
import { analyze } from '../../shared/activity/analyze';
import { swimLapFit } from '../helpers/fit-encode';

const ctx: any = { css: 120, breast100: 165, crawl100: 120, pool: 25, runThrSec: 300, lthrRun: 170, gear: [] };
const unit = (id: string, spec: any) => { const b = W.build(spec); return { id, sport: spec.sport, title: b.title, plannedMinutes: b.plannedMinutes, description: b.description, spec: b.spec, hard: true }; };
const ACT = { ...analyze(parseFit(swimLapFit(TODAY + 'T07:00:00Z', [{ m: 300, secPer25: 40, rest: 60 }, { m: 400, secPer25: 29.5, rest: 300 }, { m: 200, secPer25: 28, rest: 90 }, { m: 100, secPer25: 42 }])), { source: 'healthfit' }), id: 'hf-css50', sessionId: 'css50' };
const sheet = (p: Page) => p.locator('#sheetPanel');
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400e3).toISOString().slice(0, 10);

async function seedAA(page: Page, o: { own?: boolean; flagOff?: boolean } = {}) {
  await seed(page, { extra: (d: any) => {
    const days = d.plan.weeks.flatMap((w: any) => w.days);
    days.find((x: any) => x.date === TODAY).sessions = [unit('css50', W.swimTest(ctx))];
    d.activities = { ...(d.activities || {}), [ACT.id]: ACT };
    d.sessions = { ...(d.sessions || {}), css50: { completed: true, activityId: ACT.id, metrics: { meters: 1000, min: 30, ...(o.own ? { css400: '7:40' } : {}) }, metricsSrc: { meters: 'healthfit', min: 'healthfit', ...(o.own ? { css400: 'manual' } : {}) } } };
  } });
  if (o.flagOff) await page.addInitScript(() => { localStorage.setItem('ec_me', JSON.stringify({ role: null, entitlements: {}, flags: { watchMap: false } })); });
}

test('AA: Test-Werte aus der Uhr – Vorschau, „Passt“ füllt die Felder, bleibt nach dem Neuladen, Rückgängig', async ({ page }, info) => {
  await seedAA(page); await open(page, '/?go=plan'); await openPlanSession(page, 'css50');
  const box = sheet(page).locator('[data-tw-preview]');
  await expect(box).toContainText('So habe ich deine Uhrdaten zugeordnet');
  await expect(box.locator('[data-tw-line="css400"]')).toHaveText('Test A · Zeit für die ganzen 400 m: 7:52 min');
  await expect(box.locator('[data-tw-line="css200"]')).toHaveText('Test B · Zeit für die ganzen 200 m: 3:44 min');
  expect(await narrowText(page)).toEqual([]);
  await box.screenshot({ path: info.outputPath('test-aus-uhr.png') });
  await box.locator('[data-act="tw-ok"]').click();
  await expect(sheet(page).locator('[data-tw-preview]')).toHaveCount(0);
  await expect(sheet(page).locator('[data-test-results] #fd-css400')).toHaveValue('7:52');
  await expect(sheet(page).locator('[data-test-results] #fd-css200')).toHaveValue('3:44');
  const st = (await stored(page)).sessions.css50;
  expect(st.metrics).toMatchObject({ css400: '7:52', css200: '3:44' }); expect(st.testWatch.keys).toEqual(['css400', 'css200']);
  await expect(page.locator('#toast')).toContainText('Test-Werte übernommen');
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty(); await openPlanSession(page, 'css50');
  await expect(sheet(page).locator('[data-test-results] #fd-css400')).toHaveValue('7:52');
  await expect(sheet(page).locator('[data-tw-preview]')).toHaveCount(0);
});

test('AA: eigener Wert bleibt, „Anpassen“ übernimmt den Rest und springt ins Feld', async ({ page }) => {
  await seedAA(page, { own: true }); await open(page, '/?go=plan'); await openPlanSession(page, 'css50');
  const box = sheet(page).locator('[data-tw-preview]');
  await expect(box.locator('[data-tw-line]')).toHaveCount(1);
  await expect(box.locator('[data-tw-line="css200"]')).toBeVisible();
  await box.locator('[data-act="tw-edit"]').click();
  await expect(sheet(page).locator('[data-test-results] #fd-css400')).toHaveValue('7:40');
  await expect(sheet(page).locator('[data-test-results] #fd-css200')).toHaveValue('3:44');
  await expect(sheet(page).locator('[data-test-results] #fd-css200')).toBeFocused();
});

test('AA: „Nicht übernehmen“ blendet die Vorschau aus, nichts wird eingetragen', async ({ page }) => {
  await seedAA(page); await open(page, '/?go=plan'); await openPlanSession(page, 'css50');
  await sheet(page).locator('[data-tw-preview] [data-act="tw-no"]').click();
  await expect(sheet(page).locator('[data-tw-preview]')).toHaveCount(0);
  const st = (await stored(page)).sessions.css50;
  expect(st.testWatchOff).toBe(ACT.id); expect(st.metrics.css400).toBeUndefined();
});

test('AA: Schalter aus (Server-Einstellung) – keine Vorschau', async ({ page }) => {
  await seedAA(page, { flagOff: true }); await open(page, '/?go=plan'); await openPlanSession(page, 'css50');
  await expect(sheet(page).locator('[data-test-results]')).toBeVisible();
  await expect(sheet(page).locator('[data-tw-preview]')).toHaveCount(0);
});

test('AB: Verlauf der Schwimmtests unter Zonen und Tests, neueste zuerst, mit Unterschied', async ({ page }) => {
  await seed(page, { extra: (d: any) => {
    const days = d.plan.weeks.flatMap((w: any) => w.days).filter((x: any) => x.date < TODAY);
    const a = days[days.length - 60] || days[0], b = days[days.length - 3];
    a.sessions = [...a.sessions, unit('h1', W.swimTest(ctx))]; b.sessions = [...b.sessions, unit('h2', W.swimTest(ctx))];
    d.sessions = { ...(d.sessions || {}), h1: { completed: true, metrics: { css400: '8:10', css200: '3:55' } }, h2: { completed: true, metrics: { css400: '7:52', css200: '3:44' } } };
  } });
  await open(page, '/?go=zonen');
  const h = page.locator('[data-test-history="swim.css"]');
  await expect(h).toContainText('Verlauf: Schwimmtest 400/200 m');
  await expect(h.locator('.li')).toHaveCount(2);
  await expect(h.locator('.li').first()).toContainText('Zeit für die ganzen 400 m 7:52 min · Zeit für die ganzen 200 m 3:44 min');
  await expect(h.locator('.li').first().locator('[data-test-vs]')).toHaveText('18 s besser, 11 s besser');
  expect(await narrowText(page)).toEqual([]);
  await h.locator('.li').first().click();
  await expect(sheet(page)).toContainText('Schwimmtest');
});

test('AC: letzter Lauftest vor 11 Wochen, keiner geplant → „Lauftest fällig“ im Coach (einmal)', async ({ page }) => {
  await seed(page, { extra: (d: any) => {
    const days = d.plan.weeks.flatMap((w: any) => w.days);
    // alle geplanten Lauftests entfernen, einen erledigten vor 11 Wochen einsetzen
    days.forEach((x: any) => { x.sessions = (x.sessions || []).filter((s: any) => !(s.sport === 'run' && /test/i.test(s.title || ''))); });
    // der Demo-Plan beginnt erst kurz vor heute: eine frühere Woche mit dem Lauftest davor
    const d0 = addDays(TODAY, -77);
    d.plan.weeks.unshift({ ...d.plan.weeks[0], days: Array.from({ length: 7 }, (_, i) => ({ date: addDays(d0, i), sessions: i ? [] : [unit('lt-old', W.runTest(ctx))] })) });
    d.sessions = { ...(d.sessions || {}), 'lt-old': { completed: true, metrics: { testPace: '5:00', testHr: '168' } } };
  } });
  await open(page, '/?go=coach');
  await expect(page.locator('#app')).toContainText('Lauftest fällig');
  const msgs = Object.keys((await stored(page)).coachMsgs || {}).filter(k => k.startsWith('msg-testdue-run-'));
  expect(msgs).toHaveLength(1);
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  expect(Object.keys((await stored(page)).coachMsgs || {}).filter(k => k.startsWith('msg-testdue-run-'))).toHaveLength(1);
});

// Auftrag 51 (Vorschlag AF): „Test fällig“ mit „Übernehmen“ = Test einplanen (ersetzt eine passende Einheit), bleibt nach dem Neuladen
// Auftrag 51 (Vorschlag AG): ab 4 Tests eine kleine Kurve über der Liste, bei 320 px ohne gequetschten Text
test('AG: Verlauf mit Kurve ab 4 Schwimmtests, auch bei 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seed(page, { extra: (d: any) => {
    const days = d.plan.weeks.flatMap((w: any) => w.days).filter((x: any) => x.date < TODAY);
    const pick = [days[0], days[Math.floor(days.length / 3)], days[Math.floor(days.length * 2 / 3)], days[days.length - 2]];
    const times = ['8:30', '8:20', '8:25', '7:52'];
    pick.forEach((x: any, i: number) => { x.sessions = [...x.sessions, unit('g' + i, W.swimTest(ctx))]; });
    d.sessions = { ...(d.sessions || {}), ...Object.fromEntries(times.map((x, i) => ['g' + i, { completed: true, metrics: { css400: x, css200: '3:50' } }])) };
  } });
  await open(page, '/?go=zonen');
  const h = page.locator('[data-test-history="swim.css"]');
  await expect(h.locator('[data-test-curve] svg.spark')).toBeVisible();
  await expect(h.locator('[data-test-curve]')).toContainText('Zeit für die ganzen 400 m (oben = besser)');
  await expect(h.locator('.li')).toHaveCount(4);
  expect(await narrowText(page)).toEqual([]);
});

test('AF: „Lauftest fällig“ → Übernehmen plant den Lauftest ein, nach dem Neuladen gleich', async ({ page }) => {
  await seed(page, { extra: (d: any) => {
    const days = d.plan.weeks.flatMap((w: any) => w.days);
    days.forEach((x: any) => { x.sessions = (x.sessions || []).filter((s: any) => !(s.sport === 'run' && /test/i.test(s.title || ''))); });
    const d0 = addDays(TODAY, -77);
    d.plan.weeks.unshift({ ...d.plan.weeks[0], days: Array.from({ length: 7 }, (_, i) => ({ date: addDays(d0, i), sessions: i ? [] : [unit('lt-old', W.runTest(ctx))] })) });
    d.sessions = { ...(d.sessions || {}), 'lt-old': { completed: true, metrics: { testPace: '5:00', testHr: '168' } } };
  } });
  await open(page, '/?go=coach');
  const card = page.locator('.msg', { hasText: 'Lauftest fällig' }).first();
  await expect(card).toContainText('Vorschlag:');
  const id = Object.keys((await stored(page)).coachMsgs || {}).find(k => k.startsWith('msg-testdue-run-'))!;
  const p0 = (await stored(page)).coachMsgs[id].proposal; expect(p0.status).toBe('open');
  const sid = p0.changes[0].data.sessionId;
  await card.locator('button[data-act="prop"][data-ok="1"]').click();
  await expect.poll(async () => (await stored(page)).coachMsgs[id].proposal.status).toBe('accepted');
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  const s1 = await stored(page);
  expect(s1.coachMsgs[id].proposal.status).toBe('accepted');
  expect(s1.adjustments[p0.changes[0].key]).toMatchObject({ sessionId: sid, accepted: true });
  expect(await narrowText(page)).toEqual([]);
});

test('AA bei 320 px: Vorschau ohne gequetschten Text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seedAA(page); await open(page, '/?go=plan'); await openPlanSession(page, 'css50');
  await expect(sheet(page).locator('[data-tw-preview]')).toBeVisible();
  expect(await narrowText(page)).toEqual([]);
});
