/* Auftrag 51, Schritt 4: Watt-Messung je Radart (genau / ungenau / keine) in der Ausrüstung.
   Wie ein Mensch: auswählen, übernehmen, neu laden, gleicher Wert; gilt ab heute; frühere Fahrten erst nach Vorschau und Bestätigung.
   Alte Angaben (powerMeter/trainerType) werden ohne Änderung der Daten gelesen. */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open, stored, openPlanSession, TODAY } from './helpers';

const ride = (id: string, date: string, w: number) => ({ id, source: 'healthfit', sources: ['healthfit'], sport: 'bike', date, startMs: Date.parse(date + 'T06:00:00Z'), name: 'Rennrad Runde', bikeType: 'road', indoor: false, min: 90, km: 45, avgHr: 140, avgPower: w, speedKmh: 30, laps: [], intervals: null });
const days = (n: number) => new Date(Date.parse(TODAY + 'T12:00:00Z') - n * 86400000).toISOString().slice(0, 10);
async function seedWatt(page: Page, prof: any = {}) {
  await seed(page, { extra: d => {
    d.profile = { ...(d.profile || {}), sports: ['run', 'bike', 'swim'], bikes: ['road', 'trainer'], powerMeter: false, trainerType: 'basic', ...prof };
    d.activities = { ...(d.activities || {}), ...Object.fromEntries([3, 10, 17, 24].map(n => [`act-w${n}`, ride(`act-w${n}`, days(n), 190 + n)])) };
  } });
}
// wie ein Mensch: Mehr → Ausrüstung
async function gear(page: Page) { await open(page, '/?go=mehr'); await page.locator('[data-act="go-sub"][data-sub="ausruestung"]').first().click(); await expect(page.locator('.view[data-view="ausruestung"]')).not.toBeEmpty(); }
const sel = (page: Page, k: string) => page.locator(`#cs-pw-${k}`);
async function apply(page: Page) {
  await page.locator('[data-act="stage-apply"]').first().click();
  await page.locator('[data-act="stage-confirm"]').click();
  await expect(page.locator('[data-act="stage-apply"]')).toHaveCount(0);
  // erst gespeichert, dann neu laden (WebKit schreibt später; ein Mensch würde vorher gefragt)
  await expect(page.locator('#storage-status')).toHaveAttribute('data-status', 'saved');
}

test('alte Angaben: Rennrad ohne Wattmesser = ungenau, einfache Rolle = ungenau; nichts wird beim Öffnen geschrieben', async ({ page }) => {
  await seedWatt(page);
  await gear(page);
  await expect(page.locator('[data-watt-card]')).toBeVisible();
  await expect(sel(page, 'road')).toHaveValue('rough');
  await expect(sel(page, 'indoor')).toHaveValue('rough');
  await expect(sel(page, 'gravel')).toHaveCount(0);
  const st = await stored(page);
  expect(st.profile.power).toBeUndefined();
});

test('umstellen: auswählen, übernehmen, neu laden – gleicher Wert; gilt ab heute, alte Felder mitgeschrieben', async ({ page }) => {
  await seedWatt(page);
  await gear(page);
  await sel(page, 'road').selectOption('exact');
  await apply(page);
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  if (!(await sel(page, 'road').count())) await gear(page);
  await expect(sel(page, 'road')).toHaveValue('exact');
  await expect(sel(page, 'indoor')).toHaveValue('rough');
  const p = (await stored(page)).profile;
  expect(p.powerMeter).toBe(true);
  expect(p.power.road.map((e: any) => [e.mode, e.from, !!e.auto])).toEqual([['rough', '', true], ['exact', TODAY, false]]);
  // Rolle auf „keine“: alte Angabe für ältere App-Stände bleibt „einfache Rolle“
  await sel(page, 'indoor').selectOption('none');
  await apply(page);
  expect((await stored(page)).profile.trainerType).toBe('basic');
  await expect(sel(page, 'indoor')).toHaveValue('none');
});

test('frühere Fahrten: erst Vorschau (Anzahl, Score bzw. FTP), Abbrechen ändert nichts, Bestätigen gilt rückwirkend', async ({ page }) => {
  await seedWatt(page, { thresholds: undefined });
  await gear(page);
  await sel(page, 'road').selectOption('exact');
  await apply(page);
  const past = page.locator('[data-act="pw-past"][data-k="road"]');
  await expect(past).toBeVisible();
  await past.click();
  const pv = page.locator('[data-watt-preview]');
  await expect(pv).toContainText('4 frühere Fahrten');
  await expect(pv).toContainText('genau');
  await page.locator('[data-act="pw-past-no"]').click();
  await expect(pv).toHaveCount(0);
  expect((await stored(page)).profile.power.road.length).toBe(2);
  await past.click();
  await page.locator('[data-act="pw-past-go"]').click();
  await expect(page.locator('.toast').last()).toContainText('neu bewertet');
  const p = (await stored(page)).profile;
  expect(p.power.road).toEqual([{ mode: 'exact', from: '' }]);
  await expect(page.locator('[data-act="pw-past"][data-k="road"]')).toHaveCount(0);
});

test('nur E-Bike: eine Zeile „Rad draußen“ (gleiche Zuordnung wie die Rechnung)', async ({ page }) => {
  await seedWatt(page, { bikes: ['ebike'] });
  await gear(page);
  await expect(page.locator('[data-watt]')).toHaveCount(1);
  await expect(page.locator('[data-watt="road"]')).toContainText('Rad draußen');
});

/* Einheit: bei „genau“ sind Ø Watt und max. Watt da; bei „keine“ (für dieses Rad) nicht; eingetippte Watt bleiben nach dem Neuladen */
async function seedRide(page: Page, mode: 'exact' | 'none') {
  await seed(page, { extra: (d: any) => {
    const day = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.date === TODAY);
    day.sessions.push({ id: 'w-bike', sport: 'bike', title: 'Rennrad locker', plannedMinutes: 60 });
    d.profile = { ...(d.profile || {}), sports: ['run', 'bike', 'swim'], bikes: ['road'], powerMeter: false, power: { road: [{ mode, from: '' }] } };
  } });
}
async function openRide(page: Page) {
  await open(page, '/?go=plan'); await openPlanSession(page, 'w-bike');
  await expect(page.locator('#sheetPanel [data-fields="bike"]')).toBeVisible();
  await page.evaluate(() => document.querySelectorAll('#sheetPanel [data-fields] details').forEach(d => { (d as HTMLDetailsElement).open = true; }));
}
test('Einheit: „genau“ zeigt Watt-Felder (eintippen, neu laden, gleich), „keine“ blendet sie aus', async ({ page }) => {
  await seedRide(page, 'exact'); await openRide(page);
  const pw = page.locator('#sheetPanel #fd-power');
  await expect(pw).toBeVisible();
  await pw.click(); await pw.fill(''); await pw.pressSequentially('215 W', { delay: 5 }); await pw.blur();
  await expect(pw).toHaveValue('215');
  await expect(page.locator('#storage-status')).toHaveAttribute('data-status', 'saved');
  await page.reload(); await openRide(page);
  await expect(page.locator('#sheetPanel #fd-power')).toHaveValue('215');
});
test('Einheit mit Watt-Messung „keine“: keine Watt-Felder', async ({ page }) => {
  await seedRide(page, 'none'); await openRide(page);
  await expect(page.locator('#sheetPanel #fd-min')).toBeVisible();
  for (const k of ['power', 'maxPower', 'np']) await expect(page.locator(`#sheetPanel #fd-${k}`)).toHaveCount(0);
});
