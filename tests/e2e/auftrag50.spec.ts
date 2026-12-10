/* Auftrag 50, Punkt 2: Uhrdaten im Ablauf – Vorschau „So habe ich deine Uhrdaten zugeordnet“ (Passt / Anpassen / Rückgängig), Knopf
   „Uhrdaten neu zuordnen“ mit Vorschau und Rückgängig (eigene Einträge kommen zurück), Schalter aus = wie vorher. Antippen wie ein Mensch,
   neu laden, schmaler Bildschirm ohne gequetschten Text. */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open, openPlanSession, stored, TODAY, narrowText } from './helpers';
import * as W from '../../shared/workouts';
import { parseFit } from '../../shared/activity/fit';
import { analyze } from '../../shared/activity/analyze';
import { mapWatch, applyWatchMap } from '../../shared/watchmap';
import { swimLapFit } from '../helpers/fit-encode';

const CTX: any = { css: 150, breast100: 170, crawl100: 150, pool: 25, gear: ['buoy'] };
const SWIM = W.build({ sport: 'swim', kind: 'endurance', ctx: CTX, steps: [{ part: 'warm', m: 200, zone: 1, mode: 'breast' }, { part: 'main', reps: 4, m: 100, zone: 2, mode: 'crawl', restSec: 25 }, { part: 'cool', m: 100, zone: 1, mode: 'breast' }] } as any);
const ACT = { ...analyze(parseFit(swimLapFit(TODAY + 'T06:00:00Z', [{ m: 200, secPer25: 40, stroke: 2, rest: 40 }, { m: 100, secPer25: 40, rest: 25 }, { m: 50, secPer25: 38, rest: 12 }, { m: 50, secPer25: 40, rest: 25 }, { m: 100, secPer25: 40, rest: 25 }, { m: 100, secPer25: 41, rest: 40 }, { m: 100, secPer25: 45, stroke: 2 }])), { source: 'healthfit' }), id: 'hf-swim-50', sessionId: 'sw50' };
const OWN = [{ ti: 0, set: 1, m: 100, sec: 150 }, { ti: 1, set: 1, m: 100, sec: 152 }];
async function seed50(page: Page, o: { pending?: boolean; own?: boolean; flagOff?: boolean } = {}) {
  await seed(page, { extra: (d: any) => {
    const day = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.date === TODAY);
    const planned = { id: 'sw50', sport: 'swim', ...SWIM };
    day.sessions = [planned];
    d.activities = { ...(d.activities || {}), [ACT.id]: ACT };
    let st: any = { completed: true, activityId: ACT.id, metrics: { meters: 700, min: 30 }, metricsSrc: { meters: 'healthfit', min: 'healthfit' } };
    if (o.own) st = { ...st, metrics: { ...st.metrics, intervals: OWN }, metricsSrc: { ...st.metricsSrc, intervals: 'manual' }, metricsManual: { intervals: true } };
    if (o.pending) { const r = mapWatch(planned, ACT, {}); if (!r.ok) throw new Error(r.reason); st = applyWatchMap(st, r.map, ACT.id, Date.now(), true); }
    d.sessions = { ...(d.sessions || {}), sw50: st };
  } });
  if (o.flagOff) await page.addInitScript(() => { localStorage.setItem('ec_me', JSON.stringify({ role: null, entitlements: {}, flags: { watchMap: false } })); });
}
const sheet = (p: Page) => p.locator('#sheetPanel'), sub = (p: Page) => p.locator('#subPanel');

test('nach dem Einlesen: Vorschau mit „50 + 50 m (mit kurzer Pause)“, „Passt“ bleibt nach dem Neuladen', async ({ page }, info) => {
  await seed50(page, { pending: true }); await open(page, '/?go=plan'); await openPlanSession(page, 'sw50');
  const box = sheet(page).locator('[data-wm-preview]');
  await expect(box).toContainText('So habe ich deine Uhrdaten zugeordnet');
  await expect(box).toContainText('Hauptteil 4 × 100 m Kraul: 100 m · 50 + 50 m · 100 m · 100 m');
  await expect(box).toContainText('mit kurzer Pause');
  await expect(box.locator('[data-wm-total]')).toHaveText('Gesamt 700 von 700 m: zählt als wie geplant gemacht.');
  await expect(sheet(page).locator('.ablauf')).toContainText('mit kurzer Pause');
  expect(await narrowText(page)).toEqual([]);
  await box.screenshot({ path: info.outputPath('vorschau.png') });
  await box.locator('[data-act="wm-ok"]').click();
  await expect(sheet(page).locator('[data-wm-preview]')).toHaveCount(0);
  expect((await stored(page)).sessions.sw50.watchMap.pending).toBe(false);
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty(); await openPlanSession(page, 'sw50');
  await expect(sheet(page).locator('.ablauf')).toContainText('mit kurzer Pause');
  await expect(sheet(page).locator('[data-wm-preview]')).toHaveCount(0);
});

test('„Rückgängig“ in der Vorschau: Ablauf wie vorher, nach dem Neuladen auch', async ({ page }) => {
  await seed50(page, { pending: true }); await open(page, '/?go=plan'); await openPlanSession(page, 'sw50');
  await sheet(page).locator('[data-wm-preview] [data-act="wm-undo"]').click();
  await expect(sheet(page).locator('[data-wm-preview]')).toHaveCount(0);
  const st = (await stored(page)).sessions.sw50;
  expect(st.watchMap).toBeUndefined(); expect(st.metricsSrc.intervals).toBeUndefined(); expect(st.watchMapOff).toBe(ACT.id);
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty(); await openPlanSession(page, 'sw50');
  await expect(sheet(page).locator('.ablauf')).not.toContainText('mit kurzer Pause');
});

test('„Anpassen“: Vorschau weg, der erste Satz öffnet sich zum Ändern', async ({ page }) => {
  await seed50(page, { pending: true }); await open(page, '/?go=plan'); await openPlanSession(page, 'sw50');
  await sheet(page).locator('[data-wm-preview] [data-act="wm-edit"]').click();
  await expect(sub(page)).toBeVisible();
  await expect(sheet(page).locator('[data-wm-preview]')).toHaveCount(0);
});

test('eigene Einträge: nur der Knopf „Uhrdaten neu zuordnen“ ändert sie – mit Vorschau, Übernehmen und Rückgängig', async ({ page }) => {
  await seed50(page, { own: true }); await open(page, '/?go=plan'); await openPlanSession(page, 'sw50');
  await expect(sheet(page).locator('[data-wm-preview]')).toHaveCount(0);
  await sheet(page).locator('[data-act="wm-redo"]').click();
  await expect(sub(page).locator('[data-wm-preview]')).toContainText('50 + 50 m');
  await expect(sub(page)).toContainText('Mit „Rückgängig“ kommen sie zurück.');
  expect(await narrowText(page)).toEqual([]);
  // Abbrechen ändert nichts
  await sub(page).locator('[data-wm-preview] [data-act="sub-close"]').click();
  expect((await stored(page)).sessions.sw50.metricsSrc.intervals).toBe('manual');
  await sheet(page).locator('[data-act="wm-redo"]').click();
  await sub(page).locator('[data-act="wm-apply"]').click();
  await expect(page.locator('.toast')).toContainText('Uhrdaten zugeordnet');
  let st = (await stored(page)).sessions.sw50;
  expect(st.metricsSrc.intervals).toBe('watchmap'); expect(st.watchMap.pending).toBe(false); expect(st.metrics.intervals).toHaveLength(4);
  await page.locator('.toast [data-act], .toast button').first().click();
  await expect.poll(async () => (await stored(page)).sessions.sw50.metricsSrc.intervals).toBe('manual');
  st = (await stored(page)).sessions.sw50; expect(st.metrics.intervals).toEqual(OWN);
});

test('Schalter aus (Server-Einstellung): keine Vorschau, kein neuer Knopf, Ablauf wie vorher', async ({ page }) => {
  await seed50(page, { pending: true, flagOff: true }); await open(page, '/?go=plan'); await openPlanSession(page, 'sw50');
  await expect(sheet(page).locator('[data-wm-preview]')).toHaveCount(0);
  await expect(sheet(page).locator('[data-act="wm-redo"]')).toHaveCount(0);
  await expect(sheet(page).locator('.ablauf')).not.toContainText('mit kurzer Pause');
});

test('schmaler Bildschirm (320 px): Vorschau ohne gequetschten Text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seed50(page, { pending: true }); await open(page, '/?go=plan'); await openPlanSession(page, 'sw50');
  await expect(sheet(page).locator('[data-wm-preview]')).toBeVisible();
  expect(await narrowText(page)).toEqual([]);
  const over = await sheet(page).locator('[data-wm-preview]').evaluate(el => el.scrollWidth - el.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
});

/* ---------- Schritt 3: Lage und Übung getrennt ---------- */
async function seedLage(page: Page, o: { legacy?: boolean; breastFan?: boolean } = {}) {
  await seed(page, { extra: (d: any) => {
    const day = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.date === TODAY);
    day.sessions = [{ id: 'sw53', sport: 'swim', ...SWIM }];
    const rows = o.legacy ? [{ ti: 0, set: 1, m: 100, sec: 150, stroke: 'kick' }, { ti: 1, set: 1, m: 100, sec: 150, stroke: 'drill' }] : [];
    d.sessions = { ...(d.sessions || {}), sw53: { completed: true, metrics: { meters: 600, min: 25, ...(rows.length ? { intervals: rows } : {}) }, metricsSrc: rows.length ? { intervals: 'manual' } : {}, ...(rows.length ? { metricsManual: { intervals: true } } : {}) },
      ...(o.breastFan ? { old1: { completed: true, metrics: { intervals: [{ m: 100, sec: 170, stroke: 'breast' }, { m: 100, sec: 170, stroke: 'breast' }] }, metricsSrc: { intervals: 'manual' } } } : {}) };
  } });
}
const box3 = (p: Page) => sheet(p).locator('[data-intervals]');
const openRep3 = async (p: Page, i: number) => { await box3(p).locator(`.ab-rep[data-iv-row="${i}"]`).click(); await expect(sub(p).locator(`[data-ab-sheet="rep"][data-iv-row="${i}"]`)).toBeVisible(); };
const done3 = async (p: Page) => { await sub(p).locator('[data-act="sub-close"].btn').click(); await expect(p.locator('#sub')).toBeHidden(); };

test('Lage und Übung: „Brust“ + „Beine“ wählen → „Brust-Beine“, bleibt nach dem Neuladen; „Lagen“ wird erklärt', async ({ page }, info) => {
  await seedLage(page); await open(page, '/?go=plan'); await openPlanSession(page, 'sw53');
  await openRep3(page, 0);
  const lage = sub(page).locator('#iv-row-0-stroke'), ueb = sub(page).locator('#iv-row-0-drill');
  await expect(lage.locator('option')).toHaveText(['Kraul', 'Brust', 'Rücken', 'Delfin', 'Lagen']);
  await expect(ueb.locator('option')).toHaveText(['normal', 'Technik', 'Beine', 'Arme']);
  await lage.selectOption('breast'); await ueb.selectOption('kick');
  { const el = sub(page).locator('#iv-0-sec'); await el.click(); await el.fill(''); await el.pressSequentially('2:40', { delay: 5 }); await el.blur(); }
  await expect(sub(page).locator('[data-im-hint]')).toHaveCount(0);
  await done3(page);
  await expect(box3(page).locator('[data-iv-row="0"]')).toContainText('Brust-Beine');
  expect((await stored(page)).sessions.sw53.metrics.intervals[0]).toMatchObject({ stroke: 'breast', drill: 'kick' });
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty(); await openPlanSession(page, 'sw53');
  await expect(box3(page).locator('[data-iv-row="0"]')).toContainText('Brust-Beine');
  await openRep3(page, 0);
  await expect(sub(page).locator('#iv-row-0-stroke')).toHaveValue('breast'); await expect(sub(page).locator('#iv-row-0-drill')).toHaveValue('kick');
  await sub(page).locator('#iv-row-0-stroke').selectOption('im');
  await expect(sub(page).locator('[data-im-hint]')).toHaveText('Lagen heißt: Delfin, Rücken, Brust und Kraul nacheinander.');
  expect(await narrowText(page)).toEqual([]);
  await sub(page).locator('[data-ab-sheet="rep"]').screenshot({ path: info.outputPath('lage-uebung.png') });
});

test('alte Einträge („Beine“, „Technikübung“) erscheinen als Kraul + Übung; Lage ändern behält die Übung', async ({ page }) => {
  await seedLage(page, { legacy: true }); await open(page, '/?go=plan'); await openPlanSession(page, 'sw53');
  await expect(box3(page).locator('[data-iv-row="0"]')).toContainText('Beine');
  await expect(box3(page).locator('[data-iv-row="1"]')).toContainText('Technikübung');
  await openRep3(page, 1);
  await expect(sub(page).locator('#iv-row-1-stroke')).toHaveValue('crawl'); await expect(sub(page).locator('#iv-row-1-drill')).toHaveValue('tech');
  await sub(page).locator('#iv-row-1-stroke').selectOption('back');
  await done3(page);
  await expect(box3(page).locator('[data-iv-row="1"]')).toContainText('Rücken-Technik');
  const rows = (await stored(page)).sessions.sw53.metrics.intervals;
  expect(rows[1]).toMatchObject({ stroke: 'back', drill: 'tech' });
  expect(rows[0].stroke).toBe('kick'); // nicht angefasst: bleibt gespeichert, wie es war
});

test('wer bisher Brust geschwommen ist, sieht Brust oben in der Auswahl', async ({ page }) => {
  await seedLage(page, { breastFan: true }); await open(page, '/?go=plan'); await openPlanSession(page, 'sw53');
  await openRep3(page, 0);
  await expect(sub(page).locator('#iv-row-0-stroke option').first()).toHaveText('Brust');
});

test('Lage und Übung bei 320 px: nichts gequetscht', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seedLage(page); await open(page, '/?go=plan'); await openPlanSession(page, 'sw53');
  await openRep3(page, 0); await sub(page).locator('#iv-row-0-stroke').selectOption('im');
  expect(await narrowText(page)).toEqual([]);
  const ov = await sub(page).locator('[data-ab-sheet="rep"]').evaluate(el => el.scrollWidth - el.clientWidth);
  expect(ov).toBeLessThanOrEqual(1);
});
