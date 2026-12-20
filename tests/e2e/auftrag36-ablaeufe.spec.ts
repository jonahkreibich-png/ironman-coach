/* Auftrag 36: weitere echte Abläufe per Klick – Kraft „Wie letztes Mal“ (Übungen und Gewichte übernehmen, ein Gewicht ändern, neu laden),
   Kraft-Score aus den Übungen, Gesamt-Form „Warum?“ (Frische und Leistungs-Scores zählen nicht doppelt), Prognose mit ehrlichem Hinweis,
   wenn Schwelle und VO2max der Uhr weit auseinanderliegen. */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open, openPlanSession, stored, TODAY, YESTERDAY } from './helpers';
import { strengthProgress } from '../../shared/strength';
import * as C from '../../shared/core';

const EX = [{ name: 'Kniebeuge', sets: 3, reps: '8', kg: 40 }, { name: 'Ausfallschritt', sets: 3, reps: '10', kg: 10 }, { name: 'Unterarmstütz', sets: 3, reps: '45 s', kg: null }, { name: 'Rudern am Band', sets: 3, reps: '12', kg: null }, { name: 'Liegestütz', sets: 3, reps: '10', kg: null }];
async function seedStrength(page: Page, withLast = true) {
  await seed(page, { extra: (d: any) => {
    const days = d.plan.weeks.flatMap((w: any) => w.days);
    days.find((x: any) => x.date === YESTERDAY).sessions.push({ id: 'k-gestern', sport: 'strength', title: 'Kraft Ganzkörper', plannedMinutes: 40 });
    days.find((x: any) => x.date === TODAY).sessions.push({ id: 'k-heute', sport: 'strength', title: 'Kraft Ganzkörper', plannedMinutes: 40 });
    d.sessions = { ...(d.sessions || {}), ...(withLast ? { 'k-gestern': { completed: true, metrics: { min: '40', exercises: EX }, metricsSrc: { min: 'manual', exercises: 'manual' } } } : {}), 'k-heute': { completed: true, metrics: { min: '40' }, metricsSrc: { min: 'manual' } } };
    d.profile = { ...(d.profile || {}), weightKg: 72, sports: [...new Set([...((d.profile || {}).sports || []), 'strength'])] };
  } });
}
const sheet = (page: Page) => page.locator('#sheetPanel');

test('Kraft: „Wie letztes Mal“ übernimmt Übungen und Gewichte, ein Gewicht ändern, neu laden', async ({ page }) => {
  await seedStrength(page); await open(page, '/?go=plan');
  await openPlanSession(page, 'k-heute');
  const btn = sheet(page).locator('[data-act="fd-ex-last"]');
  await expect(btn).toContainText('Wie letztes Mal (13.10.: 5 Übungen mit Gewichten)');
  await btn.click();
  await expect(page.locator('#toast')).toContainText('vom 13.10. übernommen');
  // Auftrag 37: Übungen als Liste im Ablauf, Antippen öffnet das Fenster der Übung
  await expect(sheet(page).locator('.ab-ex').first()).toContainText('40 kg');
  await sheet(page).locator('.ab-ex').first().locator('.ab-row').click();
  const kg = page.locator('#subPanel #ex-0-kg');
  await expect(kg).toHaveValue('40');
  await kg.fill('42,5'); await kg.blur();
  // Auftrag 48: Anstrengung je Übung – eintippen wie ein Mensch, ungültig wird abgelehnt
  const rpe = page.locator('#subPanel #ex-0-rpe');
  await rpe.click(); await rpe.pressSequentially('12', { delay: 5 }); await rpe.blur();
  await expect(page.locator('#toast')).toContainText('Anstrengung');
  await rpe.fill(''); await rpe.pressSequentially('9', { delay: 5 }); await rpe.blur();
  await page.locator('#sub [data-act="sub-close"].btn').click();
  await expect.poll(async () => (await stored(page)).sessions['k-heute']?.metrics?.exercises?.[0]?.kg).toBe(42.5);
  await expect.poll(async () => (await stored(page)).sessions['k-heute']?.metrics?.exercises?.[0]?.rpe).toBe(9);
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await openPlanSession(page, 'k-heute');
  await expect(sheet(page).locator('.ab-ex').nth(4)).toContainText('Liegestütz');
  await expect(sheet(page).locator('.ab-ex').first()).toContainText('42,5 kg · Anstrengung 9');
  await sheet(page).locator('.ab-ex').first().locator('.ab-row').click();
  await expect(page.locator('#subPanel #ex-0-rpe')).toHaveValue('9');
  // Steigerung: sehr hart (9) → beim nächsten Mal gleich lassen
  const st = await stored(page);
  const hist = [{ date: TODAY, id: 'k-heute', exercises: st.sessions['k-heute'].metrics.exercises, rpe: null }];
  const step = strengthProgress(hist, C.addDays(TODAY, 3), 'x', null).find(x => x.dir)!;
  expect(step.dir).toBe('stay'); expect(step.why).toContain('Anstrengung 9');
});

test('Kraft-Score: mit Übungen Umfang, Abdeckung und Steigerung; ohne Übungen ehrlich „nur Regelmäßigkeit bekannt“', async ({ page }) => {
  await seedStrength(page); await open(page, '/?go=fortschritt');
  await page.locator('[data-act="score-open"][data-sport="strength"]').click();
  await expect(sheet(page).locator('[data-part="cover"]')).toContainText('Abdeckung Triathlon');
  await expect(sheet(page).locator('[data-part="cover"]')).toContainText('5 von 5 Bereichen');
  await expect(sheet(page).locator('[data-part="vol"]')).toBeVisible();
});
test('Kraft-Score ohne Übungen: Hinweis, wie man mit wenig Aufwand mehr einträgt', async ({ page }) => {
  await seedStrength(page, false); await open(page, '/?go=fortschritt');
  await page.locator('[data-act="score-open"][data-sport="strength"]').click();
  await expect(sheet(page)).toContainText('Nur Regelmäßigkeit bekannt');
  await expect(sheet(page)).toContainText('Wie letztes Mal');
});

test('Gesamt-Form „Warum?“: zählt die Belastung, Frische und Leistungs-Scores nicht doppelt', async ({ page }) => {
  await seed(page); await open(page, '/?go=fortschritt');
  const why = page.locator('[data-form-why]');
  await why.locator('summary').click();
  await expect(why).toContainText('Zählt: deine Trainingsbelastung');
  await expect(why).toContainText('Frische'); await expect(why).toContainText('zählt nicht mit');
  await expect(why).not.toContainText('TSB'); // Auftrag 55: kein internes Kürzel
  await expect(why).toContainText('sonst würde Leistung doppelt zählen');
});

/* Auftrag 56 (3): die VO2max der Uhr wird nicht mehr mit der Schwelle verglichen – die Basis nennt, woraus die Schwelle stammt */
test('Prognose: Schwelle nur hochgerechnet (VO2max der Uhr weit weg) → Basis „hochgerechnet“, keine VO2max, Lauftest-Vorschlag', async ({ page }) => {
  await seed(page, { extra: (d: any) => {
    d.profile = { ...(d.profile || {}), sports: [...new Set([...((d.profile || {}).sports || []), 'run'])], thresholds: { ...((d.profile || {}).thresholds || {}), thresholdPaceRunSec: 339, source: 'Trend aus deinen Einheiten (04.11.)', estimated: [], vo2max: 57.5 } };
    d.trend = [...(d.trend || []), { date: YESTERDAY, vo2max: 57.5 }];
    d.goals = { 'g-10': { id: 'g-10', type: 'run_10k', name: '10 km Frühjahr', date: '2027-03-14', priority: 'A' } };
  } });
  await open(page, '/?go=fortschritt');
  const src = page.locator('[data-sources]').first();
  await expect(src).toContainText(/^Laufen: Schwelle \d:\d\d\/km/);
  await expect(src).not.toContainText('VO2max');
  await expect(page.locator('[data-prognosis]').first()).not.toContainText('VO2max');
  await expect(page.locator('[data-missing]').first()).toContainText('30-min-Test');
});
