import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open, stored, TODAY } from './helpers';

/* Auftrag 48, Punkt 1: Start wie eine echte App. Nach Neustart bzw. langer Pause → Heute, Plan auf der aktuellen Woche, Fenster zu.
   Kurzer Wechsel → alles bleibt. Entwürfe und Daten bleiben immer. */
const T0 = new Date(`${TODAY}T07:30:00+02:00`).getTime();
async function hide(page: Page) {
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
}
async function show(page: Page) {
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
}
const viewIs = (page: Page, v: string) => expect(page.locator(`#app > .view[data-view="${v}"]`)).toHaveCount(1);
async function otherWeek(page: Page) {
  await open(page, '/?go=plan');
  const cur = await page.locator('[data-act="plan-week"][aria-selected="true"]').getAttribute('data-i');
  await page.locator(`[data-act="plan-week"][data-i="${+cur! + 1}"]`).click();
  await expect(page.locator(`[data-act="plan-week"][data-i="${+cur! + 1}"]`)).toHaveAttribute('aria-selected', 'true');
  return +cur!;
}

test('Neustart nach anderer Plan-Woche → Heute, Plan wieder auf der aktuellen Woche', async ({ page }) => {
  await seed(page);
  const cur = await otherWeek(page);
  await hide(page);
  await page.clock.setFixedTime(new Date(T0 + 3 * 3600e3));
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await viewIs(page, 'heute');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.locator('[data-act="go-tab"][data-tab="plan"]').first().click();
  await expect(page.locator(`[data-act="plan-week"][data-i="${cur}"]`)).toHaveAttribute('aria-selected', 'true');
});

test('Kurzer App-Wechsel (auch wenn iOS die App beendet) → gleiche Stelle', async ({ page }) => {
  await seed(page);
  const cur = await otherWeek(page);
  await hide(page);
  await page.clock.setFixedTime(new Date(T0 + 60e3));
  await show(page);
  await viewIs(page, 'plan');
  await expect(page.locator(`[data-act="plan-week"][data-i="${cur + 1}"]`)).toHaveAttribute('aria-selected', 'true');
  // iOS hat die App bei einem kurzen Wechsel beendet: neu geladen nach 1 min → gleiche Woche
  await hide(page);
  await page.clock.setFixedTime(new Date(T0 + 2 * 60e3));
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await viewIs(page, 'plan');
  await expect(page.locator(`[data-act="plan-week"][data-i="${cur + 1}"]`)).toHaveAttribute('aria-selected', 'true');
});

test('Lange im Hintergrund (über 30 min) → Heute, Fenster zu; angefangene Extra-Einheit bleibt erhalten', async ({ page }) => {
  await seed(page, { extra: d => { d.customWorkouts = {}; } });
  await open(page, '/?go=plan');
  const before = await stored(page);
  const date = await page.locator('[data-act="custom-add"]').first().getAttribute('data-date');
  await page.locator('[data-act="custom-add"]').first().click();
  await page.locator('#ca-title').fill('SYNTHETIC Entwurf');
  await page.locator('#fd-min').fill('42'); await page.locator('#fd-min').blur();
  await hide(page);
  await page.clock.setFixedTime(new Date(T0 + 31 * 60e3));
  await show(page);
  await viewIs(page, 'heute');
  await expect(page.locator('#sheet')).toBeHidden();
  // nichts gespeichert, nichts verloren
  const after = await stored(page);
  expect(Object.values(after.customWorkouts || {}).flat()).toHaveLength(0);
  expect(Object.keys(after.sessions || {}).length).toBe(Object.keys(before.sessions || {}).length);
  await page.locator('[data-act="go-tab"][data-tab="plan"]').first().click();
  await page.locator(`[data-act="custom-add"][data-date="${date}"]`).first().click();
  await expect(page.locator('#ca-title')).toHaveValue('SYNTHETIC Entwurf');
  await expect(page.locator('#fd-min')).toHaveValue('42');
  // Neustart mit offenem Entwurf: auch danach wieder da
  await hide(page);
  await page.clock.setFixedTime(new Date(T0 + 5 * 3600e3));
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await viewIs(page, 'heute');
  await page.locator('[data-act="go-tab"][data-tab="plan"]').first().click();
  await page.locator(`[data-act="custom-add"][data-date="${date}"]`).first().click();
  await expect(page.locator('#ca-title')).toHaveValue('SYNTHETIC Entwurf');
  await page.locator('[data-act="custom-save"]').click(); await expect(page.locator('#sheet')).toBeHidden();
  expect(Object.values((await stored(page)).customWorkouts).flat()).toHaveLength(1);
  // bewusst geschlossen bzw. gespeichert: kein alter Entwurf mehr
  await page.locator(`[data-act="custom-add"][data-date="${date}"]`).first().click();
  await expect(page.locator('#ca-title')).toHaveValue('');
});

test('Coach-Text bleibt über Neustart und Zurücksetzen erhalten', async ({ page }) => {
  await seed(page);
  await open(page, '/?go=coach');
  await page.locator('#coach-in').fill('SYNTHETIC halbe Frage');
  await hide(page);
  await page.clock.setFixedTime(new Date(T0 + 3 * 3600e3));
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await viewIs(page, 'heute');
  await page.locator('[data-act="go-tab"][data-tab="coach"]').first().click();
  await expect(page.locator('#coach-in')).toHaveValue('SYNTHETIC halbe Frage');
});

test('Öffnen über eine Mitteilung führt nach langer Pause direkt zur passenden Stelle', async ({ page }) => {
  await seed(page);
  await open(page, '/?go=fortschritt');
  await hide(page);
  await page.clock.setFixedTime(new Date(T0 + 3 * 3600e3));
  await page.goto('/?go=coach'); await expect(page.locator('#app')).not.toBeEmpty();
  await viewIs(page, 'coach');
  // Mitteilung bei laufender App (Service Worker schickt die Adresse): Link gewinnt, auch nach langer Pause
  await hide(page);
  await page.clock.setFixedTime(new Date(T0 + 6 * 3600e3));
  const sw = await page.evaluate(() => { const c = (navigator as any).serviceWorker; if (!c) return false; c.dispatchEvent(new MessageEvent('message', { data: { type: 'open', url: '/?go=plan' } })); return true; });
  await show(page);
  if (sw) await viewIs(page, 'plan');
});

test('Ein neu geöffnetes Fenster beginnt oben (nicht an der Stelle des vorigen Fensters)', async ({ page }) => {
  await seed(page, { extra: d => { d.customWorkouts = {}; } });
  await open(page, '/?go=plan');
  await page.locator(`[data-act="custom-add"][data-date="${TODAY}"]`).first().click();
  const mn = page.locator('#fd-min'); await mn.click(); await mn.pressSequentially('45', { delay: 5 }); await mn.blur();
  expect(await page.locator('#sheetPanel').evaluate(e => e.scrollTop)).toBeGreaterThan(0);
  await page.locator('[data-act="custom-save"]').click(); await expect(page.locator('#sheet')).toBeHidden();
  await page.locator(`[data-act="custom-open"][data-date="${TODAY}"]`).first().click();
  await expect(page.locator('#sheet')).toBeVisible();
  await expect.poll(() => page.locator('#sheetPanel').evaluate(e => e.scrollTop)).toBe(0);
});

test('Vorschlag U: Tempo je Lage unter Zonen und Tests (Kraul, Brust, Pull Buoy), passt bei 320 px', async ({ page }) => {
  await seed(page, { extra: (d: any) => { d.profile = { ...(d.profile || {}), sports: [...new Set([...((d.profile || {}).sports || []), 'swim'])] }; } });
  await open(page, '/?go=zonen');
  const card = page.locator('[data-swim-strokes]');
  await expect(card).toBeVisible();
  for (const k of ['crawl', 'breast', 'pull']) await expect(card.locator(`tr[data-stroke="${k}"]`)).toHaveCount(1);
  await expect(card.locator('tr[data-stroke="crawl"] td').nth(1)).toHaveText(/^\d:\d\d\/100 m$|^–$/);
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
});
