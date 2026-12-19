/* Auftrag 49: Test-Einheiten wie ein Mensch – „So läuft der Test“ oben, Kopf „Test“ statt Zone, Test-Teile im Ablauf mit eigenen
   Ergebnis-Feldern (eintippen, neu laden, gleiche Zahl), Ergebnis-Karte nach dem Abhaken mit Vergleich, Rückgängig und Übernehmen.
   Dazu Vorschlag Y: Zeile der Extra-Einheit im Plan mit „Gemacht: …“. */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open, openPlanSession, stored, TODAY } from './helpers';
import * as W from '../../shared/workouts';

const ctx = { runThrSec: 330, lthrRun: 172, css: 120, crawl100: 140, breast100: 150, pool: 25 } as any;
const unit = (id: string, spec: any) => { const b = W.build(spec); return { id, sport: spec.sport, title: b.title, plannedMinutes: b.plannedMinutes, description: b.description, spec: b.spec, hard: true }; };
const sheet = (page: Page) => page.locator('#sheetPanel');

async function seed49(page: Page) {
  await seed(page, { extra: (d: any) => {
    const days = d.plan.weeks.flatMap((w: any) => w.days);
    const day = days.find((x: any) => x.date === TODAY);
    day.sessions = [unit('kc49', W.swimCheck(ctx, null)), unit('lt49', W.runTest(ctx))];
    // früherer Kraul-Check zum Vergleich
    const prev = days.find((x: any) => x.date < TODAY && x.date >= '2026-09-20');
    prev.sessions = [...prev.sessions, unit('kc48', W.swimCheck(ctx, null))];
    d.sessions = { ...(d.sessions || {}), kc48: { completed: true, metrics: { longestCrawl: '75', crawl25: '0:40', breast200: '4:30' } } };
    d.customWorkouts = { [TODAY]: [{ id: 'cx49', sport: 'run', title: 'Lauf mit Freunden', plannedMinutes: 45, completed: true, metrics: { min: '45', km: '8' }, source: 'manual' }] };
  } });
}
async function typeField(page: Page, key: string, raw: string) {
  const el = sheet(page).locator(`[data-test-results] #fd-${key}`);
  await el.click(); await el.fill(''); await el.pressSequentially(raw, { delay: 5 }); await el.blur();
}

test('Kraul-Check: Anleitung A/B/C, Kopf „Test“, Felder im Ablauf, Ergebnis-Karte mit Vergleich, Rückgängig und Übernehmen', async ({ page }) => {
  test.setTimeout(120000);
  await seed49(page); await open(page, '/?go=plan'); await openPlanSession(page, 'kc49');
  // vorher: So läuft der Test
  const box = sheet(page).locator('[data-test-box]');
  await expect(box).toContainText('So läuft der Test');
  await expect(box.locator('[data-test-part]')).toHaveCount(3);
  await expect(box.locator('[data-test-part="A"]')).toContainText('max. am Stück');
  await expect(sheet(page).locator('[data-kopf-plan]')).toContainText(/· Test$/); await expect(sheet(page).locator('[data-kopf-plan]')).not.toContainText(/Z\d|Zone/);
  // Anleitung ohne Klammer-Reste
  expect(await sheet(page).locator('[data-guide-top]').innerText()).not.toMatch(/\(\(|\(a\)|undefined/);
  // Ablauf: Test-Teile mit eigenen Feldern, nicht noch einmal unter Gesamtwerte
  const res = sheet(page).locator('[data-test-results]');
  await expect(res.locator('[data-test-fields]')).toHaveCount(3);
  await expect(res).toContainText('Wie weit am Stück?');
  await expect(sheet(page).locator('[data-fields] #fd-longestCrawl')).toHaveCount(0);
  await typeField(page, 'longestCrawl', '150 m'); await expect(res.locator('#fd-longestCrawl')).toHaveValue('150');
  await typeField(page, 'crawl25', '36'); await expect(res.locator('#fd-crawl25')).toHaveValue('0:36');
  await typeField(page, 'spl', '21'); await expect(res.locator('#fd-spl')).toHaveValue('21');
  await typeField(page, 'breast200', '420'); await expect(res.locator('#fd-breast200')).toHaveValue('4:20');
  // abhaken → Ergebnis-Karte
  await sheet(page).locator('[data-act="sess-toggle"][data-sid="kc49"]').first().click();
  const card = sheet(page).locator('[data-test-card]');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Wie weit am Stück?'); await expect(card).toContainText('150 m');
  await expect(card.locator('[data-test-compare]')).toContainText('75 m → 150 m (75 m besser)');
  await expect(card).toHaveAttribute('data-status', 'applied');
  await expect(card.locator('[data-test-changes]')).toContainText(/Kraul am Stück (?:\d+ → )?150 m/);
  // neu laden: Werte, Karte und Profil bleiben
  await expect.poll(async () => (await stored(page)).sessions.kc49?.metrics?.breast200).toBe('4:20');
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty(); await openPlanSession(page, 'kc49');
  await expect(sheet(page).locator('[data-test-results] #fd-longestCrawl')).toHaveValue('150');
  await expect(sheet(page).locator('[data-test-card]')).toHaveAttribute('data-status', 'applied');
  expect((await stored(page)).profile.skills.swimCrawlM).toBe(150);
  const before = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ec_state_v2') || '{}'); const e = (s.profile.testLog || []).find((x: any) => x.id === 'kc49'); return e ? e.before.skills.swimCrawlM ?? null : 'kein Eintrag'; });
  // Rückgängig → alte Werte, „Übernehmen“ bietet sie wieder an
  await sheet(page).locator('[data-act="test-undo"]').click();
  await expect(sheet(page).locator('[data-test-card]')).toHaveAttribute('data-status', 'undone');
  await expect.poll(async () => (await stored(page)).profile.skills.swimCrawlM ?? null).toBe(before);
  await sheet(page).locator('[data-act="test-apply"]').click();
  await expect(sheet(page).locator('[data-test-card]')).toHaveAttribute('data-status', 'applied');
  await expect.poll(async () => (await stored(page)).profile.skills.swimCrawlM).toBe(150);
});

test('Lauftest: Teil A mit Pace und Puls, fehlende Werte genannt', async ({ page }) => {
  test.setTimeout(90000);
  await seed49(page); await open(page, '/?go=plan'); await openPlanSession(page, 'lt49');
  await expect(sheet(page).locator('[data-test-box] [data-test-part]')).toHaveCount(1);
  await typeField(page, 'testPace', '440'); await expect(sheet(page).locator('[data-test-results] #fd-testPace')).toHaveValue('4:40');
  await sheet(page).locator('[data-act="sess-toggle"][data-sid="lt49"]').first().click();
  await expect(sheet(page).locator('[data-test-missing]')).toContainText('Ø Puls der letzten 20 min');
  await typeField(page, 'testHr', '175');
  await expect(sheet(page).locator('[data-test-card]')).toContainText('Schwellen');
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty(); await openPlanSession(page, 'lt49');
  await expect(sheet(page).locator('[data-test-results] #fd-testHr')).toHaveValue('175');
  await expect(sheet(page).locator('[data-test-results] #fd-testPace')).toHaveValue('4:40');
});

test('Vorschlag Y: Extra-Einheit im Plan mit „Gemacht: 8 km · 5:38/km“, 45 min rechts', async ({ page }) => {
  await seed49(page); await open(page, '/?go=plan');
  const row = page.locator('[data-act="custom-open"][data-cid="cx49"]');
  if (!(await row.count())) await page.locator(`.cday-h[data-date="${TODAY}"]`).click();
  // Auftrag 54 (1d): die Dauer steht rechts in der Zeile und nicht noch einmal hinter „Gemacht:“
  await expect(row.locator('[data-extra-done]')).toHaveText('Gemacht: 8,0 km · 5:38/km');
  await expect(row.locator('.pr-m')).toHaveText('45 min');
});
