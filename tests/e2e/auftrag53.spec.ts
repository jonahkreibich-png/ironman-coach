/* Auftrag 53, Punkt 1 (Fehlerart A1): Ausgelassenes verschwindet aus dem Heute-Tab. Es bleibt nur eine kleine Zeile
   „Ausgelassen: … · Rückgängig“, damit man ein falsches Antippen zurücknehmen kann. Wie ein Mensch: Einheit öffnen, „Fällt aus“. */
import { test, expect } from './storage-harness';
import { seed, open, stored, narrowText } from './helpers';

test('Heute: ausgelassene Einheit verschwindet, Zeile mit Rückgängig holt sie zurück, bleibt nach dem Neuladen', async ({ page }, info) => {
  await seed(page); await open(page, '/');
  const heroes = page.locator('.answer .session-hero [data-act="sess-open"]');
  const n = await heroes.count();
  expect(n).toBeGreaterThan(0);
  const sid = (await heroes.first().getAttribute('data-sid'))!;
  await heroes.first().click();
  await page.locator('#sheetPanel [data-act="sess-skip"]').click();
  await page.locator('#sheetPanel [data-act="sheet-close"]').first().click();
  await expect(page.locator(`.answer [data-act="sess-open"][data-sid="${sid}"]`)).toHaveCount(0);
  const line = page.locator(`[data-skipped-line="${sid}"]`);
  await expect(line).toBeVisible();
  await expect(line).toContainText('Ausgelassen:');
  expect((await stored(page)).sessions[sid].skipped).toBe(true);
  // Tippfläche „Rückgängig“ mindestens 44 px hoch
  const box = await line.locator('[data-act="sess-skip"]').boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(await narrowText(page)).toEqual([]);
  await page.locator('.answer').screenshot({ path: info.outputPath('ausgelassen.png') });
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await expect(page.locator(`[data-skipped-line="${sid}"]`)).toBeVisible();
  await page.locator(`[data-skipped-line="${sid}"] [data-act="sess-skip"]`).click();
  await expect(page.locator(`.answer [data-act="sess-open"][data-sid="${sid}"]`)).toHaveCount(1);
  await expect(page.locator(`[data-skipped-line="${sid}"]`)).toHaveCount(0);
  expect((await stored(page)).sessions[sid].skipped).toBe(false);
});

test('Heute: ist alles ausgelassen, steht „Heute nichts mehr geplant“ statt „Ruhetag“', async ({ page }) => {
  await seed(page); await open(page, '/');
  const ids = await page.locator('.answer .session-hero [data-act="sess-open"]').evaluateAll(els => els.map(e => (e as HTMLElement).dataset.sid!));
  for (const sid of ids) {
    await page.locator(`.answer [data-act="sess-open"][data-sid="${sid}"]`).click();
    await page.locator('#sheetPanel [data-act="sess-skip"]').click();
    await page.locator('#sheetPanel [data-act="sheet-close"]').first().click();
  }
  await expect(page.locator('.answer')).toContainText('Heute nichts mehr geplant');
  await expect(page.locator('.answer')).not.toContainText('Ruhetag');
  await expect(page.locator('[data-skipped-line]')).toHaveCount(ids.length);
});

/* Auftrag 53, Punkt 2: lange Ausfahrt Sa 3-mal hintereinander ausgelassen → einmal fragen; Streichen mit Vorschau und Rückgängig */
test('Heute: wiederholt Ausgelassenes – Frage mit Vorschau, Streichen, Rückgängig', async ({ page }, info) => {
  await seed(page, { extra: (d: any) => { for (const w of [1, 2, 3]) d.sessions[`w${w}-sa-bike`] = { completed: false, skipped: true }; } });
  await open(page, '/');
  let card = page.locator('[data-skip-ask="slot:6:bike"]');
  if (!(await card.isVisible())) await page.locator('[data-more-hints] > summary').click();
  await expect(card).toBeVisible();
  await expect(card.locator('b').first()).toHaveText('Lange Ausfahrt am Samstag?');
  await expect(card).toContainText('3-mal hintereinander ausgelassen');
  await card.locator('[data-skip-details] > summary').click();
  await expect(card.locator('[data-skip-preview="drop"]')).toContainText('Lange Ausfahrt am Samstag fällt weg');
  expect(await narrowText(page)).toEqual([]);
  await card.screenshot({ path: info.outputPath('wiederholt.png') });
  for (const b of await card.locator('button').all()) { const bb = await b.boundingBox(); if (bb) expect(bb.height).toBeGreaterThanOrEqual(43.5); }
  await card.locator('[data-act="sk-opt"][data-k="drop"]').click();
  await expect(page.locator('[data-skip-ask]')).toHaveCount(0);
  let st = await stored(page);
  const adj = Object.values(st.adjustments || {}).filter((a: any) => /^skiprep-6-bike/.test(a.id) && !a.undone);
  expect(adj.length).toBeGreaterThan(0);
  expect(adj.every((a: any) => a.type === 'cancel')).toBe(true);
  expect(st.profile.skipAsked['slot:6:bike']).toBeTruthy();
  await page.locator('#toast .toast-act').click();
  st = await stored(page);
  expect(Object.values(st.adjustments || {}).filter((a: any) => /^skiprep-6-bike/.test(a.id) && !a.undone)).toEqual([]);
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  card = page.locator('[data-skip-ask="slot:6:bike"]');
  if (!(await card.isVisible())) await page.locator('[data-more-hints] > summary').click();
  await expect(card).toBeVisible();   // Rückgängig: die Frage ist wieder offen
});
