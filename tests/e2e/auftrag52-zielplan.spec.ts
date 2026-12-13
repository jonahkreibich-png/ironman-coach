/* Auftrag 52, Teil 2: Plan richtet sich nach dem nächsten A/B-Ziel. Passt der Plan nicht (z. B. Laufqualität erst ab einem festen Datum),
   zeigt Heute eine Karte mit Vorschau. Nichts ändert sich still: erst „Übernehmen“ ändert Wochenaufbau und Plan. */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open, stored, TODAY, narrowText } from './helpers';
import { defaultProfile } from '../../shared/profile';
import { generatePlan } from '../../shared/plangen';

const P: any = { ...defaultProfile(), sex: 'm', weightKg: 72, birthYear: 2008, experienceYears: 11, weeklyHours: 15, sports: ['swim', 'bike', 'run', 'strength', 'football'], teamSportName: 'Fußball',
  teamSport: { name: 'Fußball', trainingDays: [1], trainingMinutes: 90, gameDays: [5], gameMinutes: 90, seasonFrom: null, seasonTo: '2027-10-31' },
  thresholds: { ...defaultProfile().thresholds, thresholdPaceRunSec: 300, lthrRun: 172, ftp: 230, cssSec: 105 },
  weekPattern: { slots: [
    { dow: 2, sport: 'swim', role: 'swim' }, { dow: 3, sport: 'bike', role: 'key', min: [60, 90], restEvery: 2, pin: true },
    { dow: 4, sport: 'run', role: 'easy', min: [40, 50], pin: true, qualityFrom: '2027-01-11' }, { dow: 6, sport: 'swim', role: 'swim' },
    { dow: 6, sport: 'bike', role: 'long' }, { dow: 0, sport: 'run', role: 'long', tempoFrom: '2027-01-11', pin: true }],
    targets: [], hoursByPhase: { base: [6.5, 8], build: [8, 9], specific: [8, 9] }, recoveryRest: [3, 0], longRunStep: 10 } };
const GOALS: any = { hm: { id: 'hm', type: 'run_half', name: 'Halbmarathon', date: '2027-02-07', priority: 'B', targetTimeSec: 6600 }, ironman: { id: 'ironman', type: 'tri_long', name: 'Ironman', date: '2027-08-01', priority: 'A' } };
const PLAN = generatePlan({ profile: P, goals: Object.values(GOALS), today: TODAY, currentWeeklyHours: 12 }).plan;

async function seedGoal(page: Page) {
  await seed(page, { extra: (d: any) => { d.plan = PLAN; d.profile = P; d.goals = GOALS; d.adjustments = {}; } });
}
const card = (p: Page) => p.locator('[data-goal-offer]');

test('Ziel-Vorschlag: Karte mit Vorschau, „Übernehmen“ ändert Wochenaufbau und Plan, bleibt nach dem Neuladen', async ({ page }, info) => {
  await seedGoal(page); await open(page, '/');
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('b').first()).toHaveText('Plan auf Halbmarathon ausrichten');
  await expect(card(page)).toContainText('Bisher: Wochen ohne Qualität für dein Ziel');
  await card(page).locator('[data-goal-preview] summary').click();
  await expect(card(page).locator('[data-goal-variant="plan"]')).toContainText('Lauf-Qualität bis 7.2.: 6 → 10');
  await expect(card(page).locator('[data-goal-variant="run3"]')).toContainText('ersetzt Fußball keinen Lauf');
  expect(await narrowText(page)).toEqual([]);
  await card(page).screenshot({ path: info.outputPath('ziel-vorschlag.png') });
  // vorher steht noch das feste Datum im Wochenaufbau
  expect((await stored(page)).profile.weekPattern.slots.find((s: any) => s.dow === 4).qualityFrom).toBe('2027-01-11');
  await card(page).locator('[data-act="gp-yes"][data-k="plan"]').click();
  await expect(page.locator('#toast')).toContainText('Plan auf dein Ziel ausgerichtet');
  await expect(card(page)).toHaveCount(0);
  const st = await stored(page);
  expect(st.profile.weekPattern.slots.find((s: any) => s.dow === 4).qualityFrom).toBeUndefined();
  expect(st.profile.weekPattern.slots.find((s: any) => s.dow === 0).tempoFrom).toBeUndefined();
  expect(st.profile.weekPattern.slots).toHaveLength(6); // kein 3. Lauf ohne eigene Wahl
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await expect(card(page)).toHaveCount(0);
});

test('Ziel-Vorschlag: „Nicht jetzt“ blendet aus, nichts ändert sich, bleibt nach dem Neuladen weg', async ({ page }) => {
  await seedGoal(page); await open(page, '/');
  await card(page).locator('[data-act="gp-no"]').click();
  await expect(card(page)).toHaveCount(0);
  const st = await stored(page);
  expect(st.profile.weekPattern.slots.find((s: any) => s.dow === 4).qualityFrom).toBe('2027-01-11');
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await expect(card(page)).toHaveCount(0);
});

test('Ziel-Vorschlag: „Mit 3. Lauf“ trägt den zusätzlichen Lauf in den Wochenaufbau ein', async ({ page }) => {
  await seedGoal(page); await open(page, '/');
  await card(page).locator('[data-act="gp-yes"][data-k="run3"]').click();
  await expect(card(page)).toHaveCount(0);
  const slots = (await stored(page)).profile.weekPattern.slots;
  expect(slots.filter((s: any) => s.sport === 'run')).toHaveLength(3);
});

test('Ziel-Vorschlag: schmaler Bildschirm (iPhone SE) ohne abgeschnittenen Text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seedGoal(page); await open(page, '/');
  await card(page).locator('[data-goal-preview] summary').click();
  expect(await narrowText(page)).toEqual([]);
  const box = await card(page).boundingBox(); expect(box!.width).toBeLessThanOrEqual(320);
});
