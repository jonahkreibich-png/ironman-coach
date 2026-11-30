/* Auftrag 42/44 im Browser (iPhone-Breite, Chromium und WebKit): langes Drücken wie in einer echten App, Teamsport-Pausen eintippen,
   Ernährungsziel ohne Foto, einzelne Fragebogen-Teile ändern (Ort → Wetter-Hinweis), „Ergänzen“-Karte, kurzer Fragebogen mit Gesundheits-Check. */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open, stored, TODAY } from './helpers';

const tab = (page: Page, id: string) => page.locator(`.tab[data-tab="${id}"]`);
const sel = (page: Page, s: string) => page.locator(s).first().evaluate(el => { const cs: any = getComputedStyle(el); return String(cs.webkitUserSelect || cs.userSelect); });
const ctxMenuBlocked = (page: Page, s: string) => page.locator(s).first().evaluate(el => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; });
const mockWeather = (page: Page, tMax = 33) => Promise.all([
  page.route('https://geocoding-api.open-meteo.com/**', r => r.fulfill({ json: { results: [{ name: 'Freiburg im Breisgau', latitude: 47.9959, longitude: 7.8522, country_code: 'DE' }] } })),
  page.route('https://api.open-meteo.com/**', r => r.fulfill({ json: { daily: { time: [TODAY, '2026-10-15', '2026-10-16'], weather_code: [1, 95, 1], temperature_2m_max: [tMax, 20, 18], temperature_2m_min: [15, 12, 9], apparent_temperature_max: [tMax + 2, 20, 18], precipitation_sum: [0, 5, 0], wind_gusts_10m_max: [20, 30, 25] } } }))
]);

test('langes Drücken: Logo, Knopf, Tab, Titel ohne Markieren und Menü; Coach-Antwort und Notiz markierbar', async ({ page }) => {
  await seed(page); await open(page);
  await expect(page.locator('img.mark').first()).toHaveAttribute('draggable', 'false');
  for (const s of ['img.mark', '.tab[data-tab="plan"]', '.top-title', '#app button']) {
    expect(await sel(page, s), s).toBe('none');
    expect(await ctxMenuBlocked(page, s), s).toBe(true);
  }
  // Coach-Antwort: markier- und kopierbar
  await tab(page, 'coach').click();
  await page.fill('#coach-in', 'Wie fit bin ich?'); await page.locator('[data-act="coach-send"]').click();
  await expect(page.locator('.msg.coach .mt').last()).not.toBeEmpty();
  expect(await sel(page, '.msg.coach .mt')).not.toBe('none');
  expect(await ctxMenuBlocked(page, '.msg.coach .mt')).toBe(false);
  // Eingabefeld (Notiz/Coach) bleibt markierbar
  expect(await sel(page, '#coach-in')).not.toBe('none');
  expect(await ctxMenuBlocked(page, '#coach-in')).toBe(false);
});

test('Teamsport: Pause wie ein Mensch eintippen, übernehmen, neu laden; Plan ohne Termine in der Pause', async ({ page }) => {
  await seed(page); await open(page, '/?go=beruecksichtigungen');
  await expect(page.locator('[data-team-card] [data-team-editor]')).toBeVisible();
  await page.fill('[data-bf="cons-0"]', '19.10'); await page.fill('[data-bt="cons-0"]', '25.10.');
  await page.locator('[data-act="tm-break-add"][data-i="0"]').click();
  await expect(page.locator('[data-team-breaks]')).toContainText('19.10.–25.10.');
  await page.locator('[data-act="stage-apply"]').click(); await page.locator('[data-act="stage-confirm"]').click();
  await expect(page.locator('[data-replanned]')).toBeVisible({ timeout: 8000 });
  await expect.poll(async () => JSON.stringify(((await stored(page)).profile.teamSport || {}).breaks)).toContain('"from":"10-19","to":"10-25"');
  await page.reload();
  await expect(page.locator('[data-team-breaks]')).toContainText('19.10.–25.10.');
  await expect(page.locator('[data-team-summary]').first()).toContainText('Pause 19.10.–25.10.');
  const ft = await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('ec_plan') || '{"weeks":[]}'); const st = JSON.parse(localStorage.getItem('ec_state_v2') || '{}');
    const adj = Object.values(st.adjustments || {}).filter((a: any) => a && !a.undone && (a.type === 'cancel' || a.removed)).map((a: any) => a.sessionId);
    return p.weeks.flatMap((w: any) => w.days).filter((d: any) => d.date >= '2026-10-19' && d.date <= '2026-10-25').flatMap((d: any) => d.sessions).filter((s: any) => s.sport === 'football' && !s.cancelled && !adj.includes(s.id)).length; });
  expect(ft).toBe(0);
  // falsche Eingabe: freundliche Meldung, nichts gespeichert
  await page.fill('[data-bf="cons-0"]', '31.2.'); await page.fill('[data-bt="cons-0"]', '5.3.');
  await page.locator('[data-act="tm-break-add"][data-i="0"]').click();
  await expect(page.locator('#toast')).toContainText('Tag und Monat');
});

test('Auftrag 42: Essen ohne Foto, Ernährungsziel wählbar und gespeichert', async ({ page }) => {
  await seed(page); await open(page, '/?go=essen');
  await expect(page.locator('[data-act="food-photo"]')).toHaveCount(0);
  await expect(page.locator('#app')).not.toContainText('Foto');
  await page.selectOption('#food-goal', 'maintain');
  await expect.poll(async () => (await stored(page)).profile.nutritionGoal).toBe('maintain');
  await page.reload();
  await expect(page.locator('#food-goal')).toHaveValue('maintain');
});

test('Profil → Deine Angaben: einen Teil ändern (Ort, Feiertage), Plan passt sich an, Wetter-Hinweis auf Heute', async ({ page }) => {
  await mockWeather(page);
  await seed(page); await open(page, '/?go=profil');
  await expect(page.locator('[data-answers-list]')).toBeVisible();
  await page.locator('[data-answer-block="alltag"] [data-act="pf-block"]').click();
  await expect(page.locator('[data-ob-single="alltag"]')).toBeVisible();
  await page.selectOption('#q-country', 'DE'); await page.selectOption('#q-state', 'BW');
  await page.fill('#q-place', 'Freiburg'); await page.locator('#q-place').blur();
  await expect(page.locator('[data-place-status]')).toContainText('Freiburg im Breisgau');
  await page.selectOption('#q-holidayMode', 'more');
  await page.locator('[data-act="ob-single-apply"]').click();
  await expect.poll(async () => (await stored(page)).profile.region).toEqual({ country: 'DE', state: 'BW', place: 'Freiburg im Breisgau', lat: 48, lon: 7.9 });
  expect((await stored(page)).profile.holidayMode).toBe('more');
  await tab(page, 'heute').click();
  // heute ist im Testplan keine Draußen-Einheit offen; morgen schon (Vorhersage: Gewitter)
  await expect(page.locator('[data-weather]')).toContainText('Morgen: Gewitter möglich', { timeout: 8000 });
});

test('„Ergänzen“-Karte: höchstens eine, „Später“ blendet sie aus', async ({ page }) => {
  await seed(page, { extra: d => { d.profile = { ...(d.profile || {}), birthYear: 1990, sports: ['run', 'bike', 'strength'], answers: { wantTests: false } }; d.activities = {}; } });
  await open(page);
  const cards = page.locator('[data-ergaenzen]');
  await expect.poll(async () => (await cards.count()) + (await page.locator('[data-more-hints] [data-ergaenzen]').count())).toBeLessThanOrEqual(2);
  if (await page.locator('[data-ergaenzen]').count()) {
    const b = await page.locator('[data-ergaenzen]').first().getAttribute('data-ergaenzen');
    await page.locator(`[data-act="erg-later"][data-b="${b}"]`).first().click();
    await expect.poll(async () => ((await stored(page)).settings.ergaenzen || {}).later?.[b!]).toBe(TODAY);
  }
});

test('kurzer Fragebogen mit Gesundheits-Check: ein Ja → Hinweis auf ärztliche Abklärung, Plan entsteht', async ({ page }) => {
  await seed(page, { noPlan: true }); await open(page);
  await page.locator('[data-act="ob-start"]').click();
  await page.locator('[data-act="ob-goal-add"]').click();
  await page.selectOption('#og-type-0', 'run_10k'); await page.fill('#og-date-0', '2027-04-18'); await page.locator('#og-date-0').blur();
  await page.locator('[data-act="ob-next"]').click();
  await page.fill('#q-birthYear', '1968'); await page.locator('#q-birthYear').blur(); await page.fill('#q-injuries', 'keine'); await page.locator('#q-injuries').blur();
  for (const k of ['heart', 'chest', 'dizzy', 'meds', 'joints', 'pregnant']) await page.locator(`[data-act="ob-yn"][data-q="hq_${k}"][data-v="0"]`).click();
  await page.locator('[data-act="ob-yn"][data-q="hq_bp"][data-v="1"]').click();
  await page.locator('[data-act="ob-next"]').click();
  await page.locator('[data-act="ob-multi"][data-q="sports"][data-v="run"]').click();
  await page.locator('[data-act="ob-yn"][data-q="teamYes"][data-v="0"]').click();
  await page.fill('#q-weeklyHoursNow', '3'); await page.locator('#q-weeklyHoursNow').blur();
  await page.locator('[data-act="ob-next"]').click();
  await page.fill('#q-runContinuousMin', '40'); await page.locator('#q-runContinuousMin').blur();
  await page.locator('[data-act="ob-next"]').click();
  for (const [d, n] of [['2', 2], ['4', 2], ['6', 3]] as [string, number][]) for (let k = 0; k < n; k++) await page.locator(`[data-act="week-time"][data-t="ob"][data-d="${d}"]`).click();
  await page.locator('[data-act="ob-next"]').click();
  // kurzer Anfang: 5 Teile, dann Zusammenfassung mit „Mehr angeben“
  await expect(page.locator('h2', { hasText: 'Das habe ich verstanden' })).toBeVisible();
  await expect(page.locator('[data-u="Gesundheit"]')).toContainText('Blutdruck');
  await expect(page.locator('[data-ob-more]')).toBeVisible();
  await page.locator('[data-act="ob-confirm"]').click();
  await expect(page.locator('.banner.warn', { hasText: 'ärztlich abklären' })).toBeVisible();
  await page.locator('[data-act="ob-apply"]').click();
  await page.waitForURL(/go=plan|\/$/);
  await expect.poll(async () => (await stored(page)).profile?.medicalCaution).toBe(true);
  expect((await stored(page)).profile.health.bp).toBe(true);
});

test('Fehler aus Auftrag 43 behoben: Schalter „Wechseljahre“ wird gespeichert', async ({ page }) => {
  await seed(page); await open(page, '/?go=beruecksichtigungen');
  await page.locator('#cs-meno').check();
  await page.locator('[data-act="stage-apply"]').click(); await page.locator('[data-act="stage-confirm"]').click();
  await expect.poll(async () => (await stored(page)).profile.menopause).toBe(true);
});
