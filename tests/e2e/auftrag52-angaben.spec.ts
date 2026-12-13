/* Auftrag 52 (Nachtrag 3): Widersprüche in den eigenen Angaben auf Heute – eine Frage auf einmal, Vorschau, nichts still ändern.
   Nutzer 1 nachgestellt (Rennrad im Fragebogen, Profil nur Gravelbike; Häufigkeit; Kraul 25 m im Schwerpunkt, gemessen 100 m). */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open, stored, narrowText } from './helpers';

const P = { sports: ['swim', 'bike', 'run', 'strength'], bikes: ['gravel', 'trainer'], freq: { swim: [2, 2], bike: [2, 2], run: [2, 3], strength: [2, 2] },
  answers: { bikes: ['road', 'gravel', 'trainer'], freq: { bike: [3, 3], strength: [3, 3] } }, skills: { swimCrawl: 'some', swimCrawlM: 100 },
  focus: ['Schwimmen ist die Schwäche: Kraul wird neu gelernt (aktuell 25 m am Stück), sonst Brust.'],
  weekPattern: { slots: [{ dow: 2, sport: 'swim', role: 'swim' }, { dow: 2, sport: 'strength', role: 'full' }, { dow: 3, sport: 'bike', role: 'key' }, { dow: 4, sport: 'run', role: 'easy' },
    { dow: 5, sport: 'bike', role: 'easy' }, { dow: 6, sport: 'swim', role: 'swim' }, { dow: 6, sport: 'bike', role: 'long' }, { dow: 0, sport: 'run', role: 'long' }] } };
async function seedP(page: Page) { await seed(page, { extra: (d: any) => { d.profile = { ...(d.profile || {}), ...P }; } }); }
const card = (p: Page) => p.locator('[data-doubt]');

test('Angaben: drei Fragen nacheinander, Vorschau, Übernehmen ändert genau das, bleibt nach dem Neuladen', async ({ page }, info) => {
  await seedP(page); await open(page, '/');
  await expect(card(page)).toHaveAttribute('data-doubt', 'bikes');
  await expect(card(page).locator('b').first()).toHaveText('Rennrad schon da?');
  await expect(card(page).locator('[data-doubt-preview="add"]')).toContainText('→ Rennrad, Gravelbike');
  expect(await narrowText(page)).toEqual([]);
  await card(page).screenshot({ path: info.outputPath('angaben-rad.png') });
  await card(page).locator('[data-act="pd-opt"][data-k="add"]').click();
  await expect(card(page)).toHaveAttribute('data-doubt', 'freq');
  expect((await stored(page)).profile.bikes).toEqual(['road', 'gravel', 'trainer']);
  await expect(card(page)).toContainText('Wochenaufbau: Rad 3×, Kraft 1×');
  await card(page).locator('[data-act="pd-opt"][data-k="wp"]').click();
  await expect(card(page)).toHaveAttribute('data-doubt', 'focus');
  expect((await stored(page)).profile.freq).toMatchObject({ bike: [3, 3], strength: [1, 1], run: [2, 3] });
  await expect(card(page).locator('[data-doubt-preview="fix"]')).toContainText('aktuell 100 m am Stück');
  await card(page).locator('[data-act="pd-opt"][data-k="fix"]').click();
  await expect(card(page)).toHaveCount(0);
  expect((await stored(page)).profile.focus[0]).toContain('aktuell 100 m am Stück');
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await expect(card(page)).toHaveCount(0);
});

test('Angaben: „Noch nicht“ ändert nichts und fragt nach dem Neuladen nicht wieder', async ({ page }) => {
  await seedP(page); await open(page, '/');
  await card(page).locator('[data-act="pd-opt"][data-k="ok"]').click();
  await expect(card(page)).toHaveAttribute('data-doubt', 'freq');
  expect((await stored(page)).profile.bikes).toEqual(['gravel', 'trainer']);
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await expect(card(page)).toHaveAttribute('data-doubt', 'freq');
});

test('Angaben: schmaler Bildschirm (iPhone SE) ohne abgeschnittenen Text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seedP(page); await open(page, '/');
  await expect(card(page)).toBeVisible();
  expect(await narrowText(page)).toEqual([]);
});
