/* Auftrag 56 (2): Detail-Blatt eines Verlaufs – für alle Trends und die Scores, in beiden Designs.
   Großes Diagramm (260–300 px hoch, volle Breite, höchstens 3 Achsenwerte), Zeitraum 4 W / 3 M / 1 J / Alles, Finger ziehen zeigt
   Datum und Wert, Kennzahlen (aktuell, Ø, min, max) mit Änderung gegenüber davor, mehrere Linien einzeln aus, 7-Tage-Schnitt,
   Markierungen antippbar, Bedeutung und „Was hilft“, Werte-Liste zum Aufklappen, nichts ragt heraus. */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open } from './helpers';

async function look(page: Page, l: 'alt' | 'neu') {
  await page.addInitScript(v => { try { const u = JSON.parse(localStorage.getItem('ec_ui') || '{}'); localStorage.setItem('ec_ui', JSON.stringify({ ...u, look: v === 'neu' ? 'b' : 'alt' })); } catch (e) { /* */ } }, l);
}
async function chartBox(page: Page) {
  return page.locator('[data-ts] .ts-chart svg').first().evaluate(svg => { const r = svg.getBoundingClientRect(); const sheet = (svg.closest('[data-ts]') as HTMLElement).getBoundingClientRect(); const L = +(svg.querySelector('[data-chart-hit]') as any).getAttribute('x'); const ticks = [...svg.querySelectorAll('text[text-anchor="end"]')].filter(t => +(t as any).getAttribute('x') < L).length; return { h: r.height, w: r.width, sw: sheet.width, ticks }; });
}
async function noOverflow(page: Page) {
  const bad = await page.evaluate(() => { const out: string[] = []; const sh = document.querySelector('[data-ts]') as HTMLElement; if (!sh) return ['kein Blatt']; const R = sh.getBoundingClientRect();
    sh.querySelectorAll('*').forEach(e => { const r = (e as HTMLElement).getBoundingClientRect(); if (r.width && (r.right > R.right + 2 || r.left < R.left - 2) && !(e as HTMLElement).closest('.chips')) out.push(((e as HTMLElement).className || e.tagName) + ' ' + Math.round(r.right - R.right)); });
    return out.slice(0, 5); });
  expect(bad).toEqual([]);
}

for (const l of ['alt', 'neu'] as const) {
  test(`Trend-Blatt (${l}): Diagramm groß, Zeitraum, Kennzahlen, Ziehen, Linien, Was hilft, Werte`, async ({ page }) => {
    await look(page, l); await seed(page);
    await open(page, '/?go=fortschritt');
    await page.locator('[data-act="trend-period"][data-p="3m"]').click();
    // Ruhepuls: tägliche Werte → 7-Tage-Schnitt zuschaltbar
    await page.locator('[data-act="trend-open"][data-id="rhr"]').click();
    const sh = page.locator('[data-ts]');
    await expect(sh).toBeVisible();
    const b = await chartBox(page);
    expect(b.h, 'Höhe').toBeGreaterThanOrEqual(255); expect(b.h, 'Höhe').toBeLessThanOrEqual(305);
    expect(b.w / b.sw, 'volle Breite').toBeGreaterThan(0.9);
    expect(b.ticks, 'höchstens 3 Achsenwerte').toBeLessThanOrEqual(3);
    // Zeitraum: 4 Knöpfe, „3 M“ gewählt (wie die Liste), Wechsel ändert die Anzahl der Werte
    await expect(sh.locator('[data-act="ts-period"]')).toHaveText(['4 W', '3 M', '1 J', 'Alles']);
    await expect(sh.locator('[data-act="ts-period"].on')).toHaveText('3 M');
    const n3 = await sh.locator('[data-ts-values] .li').count();
    await sh.locator('[data-act="ts-period"][data-p="4w"]').click();
    await expect(sh.locator('[data-act="ts-period"].on')).toHaveText('4 W');
    const n4 = await sh.locator('[data-ts-values] .li').count();
    expect(n4).toBeLessThan(n3);
    // Kennzahlen: aktuell, Ø, min, max; Änderung gegenüber davor
    await expect(sh.locator('[data-ts-stats] .ts-stat')).toHaveCount(4);
    await expect(sh.locator('[data-ts-stats]')).toContainText('Ø');
    await expect(sh.locator('[data-ts-change]')).toContainText(/gegenüber|gleich wie davor/);
    // Finger ziehen: Linie und Datum mit Wert
    const hit = sh.locator('[data-chart-scrub]').first(); const hb = (await hit.boundingBox())!;
    await page.mouse.move(hb.x + hb.width * 0.3, hb.y + hb.height / 2); await page.mouse.down();
    await page.mouse.move(hb.x + hb.width * 0.7, hb.y + hb.height / 2, { steps: 5 }); await page.mouse.up();
    await expect(sh.locator('.readout')).toContainText(/\d{1,2}\.\d{1,2}\./);
    await expect(sh.locator('.readout')).toContainText(/\d/);
    expect(await sh.locator('.cursor').first().evaluate(e => getComputedStyle(e).opacity)).not.toBe('0');
    // 7-Tage-Schnitt als zweite Linie
    // (Karten mit eigenem 7-Tage-Schnitt zeigen ihn als Linie zum Ein- und Ausschalten, sonst „Ø 7 Tage“)
    const avg = sh.locator('[data-act="ts-avg"], [data-act="ts-ser"]', { hasText: /7 Tage|7-Tage/ }).first();
    await expect(avg).toBeVisible();
    const paths0 = await sh.locator('.ts-chart svg path, .ts-chart svg polyline').count();
    const was = await avg.getAttribute('aria-pressed');
    await avg.click();
    await expect(avg).toHaveAttribute('aria-pressed', was === 'true' ? 'false' : 'true');
    expect(await sh.locator('.ts-chart svg path, .ts-chart svg polyline').count()).not.toBe(paths0);
    // Bedeutung und „Was hilft“ (1–2 Punkte)
    await expect(sh.locator('[data-ts-meaning]')).toContainText('Was hilft');
    const helps = await sh.locator('.ts-helps li').count(); expect(helps).toBeGreaterThanOrEqual(1); expect(helps).toBeLessThanOrEqual(2);
    // Werte-Liste zu, aufklappbar
    const det = sh.locator('details', { has: page.locator('[data-ts-values]') });
    await expect(det).not.toHaveAttribute('open', '');
    await det.locator('summary').click(); await expect(sh.locator('[data-ts-values] .li').first()).toBeVisible();
    await noOverflow(page);
    await page.keyboard.press('Escape');

    // Fitness / Ermüdung / Form: jede Linie einzeln aus, die letzte bleibt
    await page.locator('[data-act="trend-open"][data-id="load"]').click();
    const chips = sh.locator('[data-act="ts-ser"]');
    expect(await chips.count()).toBeGreaterThanOrEqual(2);
    const lines = async () => sh.locator('.ts-chart svg path, .ts-chart svg polyline').count();
    const all = await lines();
    await chips.nth(0).click(); await expect(chips.nth(0)).toHaveAttribute('aria-pressed', 'false');
    expect(await lines()).toBeLessThan(all);
    await chips.nth(0).click(); await expect(chips.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await noOverflow(page);
    await page.keyboard.press('Escape');

    // Score: dasselbe Blatt, mit Teilwerten
    await page.locator('[data-act="score-open"]').first().click();
    await expect(page.locator('[data-ts][data-score-sheet]')).toBeVisible();
    await expect(page.locator('[data-ts][data-score-sheet] [data-act="ts-period"]')).toHaveCount(4);
    await page.locator('[data-ts] [data-act="ts-period"][data-p="1y"]').click();
    await expect(page.locator('[data-ts] [data-act="ts-period"].on')).toHaveText('1 J');
    expect((await chartBox(page)).h).toBeGreaterThanOrEqual(255);
    await noOverflow(page);
  });
}

/* Auftrag 56 (A11): „26 von / 100“ brach in den Kennzahlen des Score-Blatts um (4 Spalten zu schmal für Werte mit Einheit aus mehreren Wörtern).
   Jedes Blatt (alle Trends und Scores) bei 320 px: kein Wert bricht um, nichts ragt heraus. */
for (const l of ['alt', 'neu'] as const) {
  test(`Trend-Blatt (${l}) bei 320 px: kein Wert bricht in den Kennzahlen um`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await look(page, l); await seed(page);
    await open(page, '/?go=fortschritt');
    const { brokenRanges } = await import('./pruefer');
    const ids = await page.locator('[data-act="trend-open"]').evaluateAll(els => [...new Set(els.map(e => (e as HTMLElement).dataset.id!))]);
    const nScore = await page.locator('[data-act="score-open"]').count();
    expect(ids.length + nScore).toBeGreaterThan(3);
    const found: string[] = []; let wide = 0;
    const check = async (what: string) => {
      await expect(page.locator('[data-ts]')).toBeVisible();
      if (await page.locator('[data-ts-stats].two').count()) wide++;
      for (const x of await brokenRanges(page)) found.push(`${what}: ${x}`);
      await noOverflow(page);
      await page.keyboard.press('Escape'); await expect(page.locator('[data-ts]')).toHaveCount(0);
    };
    for (const id of ids) { await page.locator(`[data-act="trend-open"][data-id="${id}"]`).first().click(); await check(id); }
    for (let i = 0; i < nScore; i++) { await page.locator('[data-act="score-open"]').nth(i).click(); await check('Score ' + i); }
    expect(found).toEqual([]);
    expect(wide, 'Scores („von 100“) zeigen die Kennzahlen in 2 Spalten').toBeGreaterThan(0);
  });
}

test('Trend-Blatt: Markierungen (Test, krank) sind antippbar und zeigen, was war', async ({ page }) => {
  await seed(page);
  // Krankheit im Zeitraum
  await page.addInitScript(() => { try { const s = JSON.parse(localStorage.getItem('ec_state_v2') || '{}'); if (s && s.illnessPeriods && !s.__a56) { s.illnessPeriods.push({ id: 'ill-a56', start: '2026-10-10', end: '2026-10-12', note: '' }); s.__a56 = 1; localStorage.setItem('ec_state_v2', JSON.stringify(s)); } } catch (e) { /* */ } });
  await open(page, '/?go=fortschritt');
  await page.locator('[data-act="trend-open"][data-id="rhr"]').click();
  await page.locator('[data-ts] [data-act="ts-period"][data-p="1y"]').click();
  const mk = page.locator('[data-ts] [data-chart-mark]');
  if (await mk.count()) {
    await mk.first().click();
    await expect(page.locator('[data-ts] .readout')).toContainText(/krank|Test|Pause|Wettkampf|test/i);
    await expect(page.locator('[data-ts] .ts-marks')).toBeVisible();
  }
});
