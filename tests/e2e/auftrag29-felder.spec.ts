/* Auftrag 29, Punkt 2: jedes Eingabefeld wie ein Mensch testen.
   Wert eintippen (Komma, Punkt, Einheit, typische Varianten) → Feld verlassen → App neu laden → steht derselbe Wert da?
   → gespeicherter Wert, Liste (Zeile der Einheit), Coach-Kontext (dieselben Funktionen wie Coach/Bewertung) zeigen dieselbe Zahl.
   Dazu: Nachtragen (erst abhaken, später Werte), Ändern bestehender Werte, ungültige Eingaben (Meldung, alter Wert bleibt, nichts still
   umgewandelt). Felder kommen aus shared/fields.ts – ein neues Feld läuft automatisch mit und braucht einen Eintrag in VALUES. */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open, openPlanSession, stored, reveal, TODAY } from './helpers';
import { SPORT_FIELDS } from '../../shared/fields';
import { fieldsFor } from '../../shared/partfields';
import { inputDisplay } from '../../shared/validate';
import { valueFacts } from '../../shared/coach/claims';
import { doneItems, valsOf, ivEvalOf } from '../../shared/coach/review';
import { actualMetrics } from '../../shared/results';
import { STROKES, STROKE_PARTS, strokeKey } from '../../shared/strokes';

/* je Feld: Eingabe wie ein Mensch, erwartete Anzeige nach dem Neuladen, erwarteter gespeicherter Wert, dann eine Änderung */
const VALUES: Record<string, [string, string, string, string?, string?]> = {
  // key: [Eingabe, Anzeige, gespeichert, geänderte Eingabe, Anzeige danach]
  min: ['1:05', '65', '65', '62 min', '62'], km: ['10,5 km', '10,5', '10.5', '10.6', '10,6'], meters: ['1.500', '1500', '1500', '1,6 km', '1600'],
  hr: ['152 bpm', '152', '152', '149', '149'], maxHr: ['171', '171', '171'], decoupling: ['3 %', '3', '3', '-2,1', '-2,1'], efficiency: ['1,3', '1,3', '1.3'],
  cadence: ['164 spm', '164', '164'], maxCadence: ['110', '110', '110'], vertRatio: ['8,7 %', '8,7', '8.7'], vo2max: ['54,6', '54,6', '54.6'], cardioRecovery: ['45', '45', '45'],
  ascent: ['86 m', '86', '86'], strideLen: ['102', '102', '1.02', '1,05 m', '105'], gct: ['270 ms', '270', '270'], power: ['216 W', '216', '216', '220', '220'], maxPower: ['612', '612', '612'],
  np: ['205', '205', '205'], speed: ['27,4 km/h', '27,4', '27.4'], temp: ['-3 °C', '-3', '-3'], carbs: ['60 g', '60', '60'], fluid: ['0,75 l', '750', '750'],
  spl: ['12,7', '12,7', '12.7'], rate: ['20,8', '20,8', '20.8'], dps: ['1,97 m', '1,97', '1.97'], longestCrawl: ['75 m', '75', '75', '100', '100'], longestPull: ['75', '75', '75'],
  crawlShare: ['46 %', '46', '46'], swolf: ['38', '38', '38'], sprints: ['12', '12', '12']
};
/* Auftrag 39: Pace in EINEM Feld, Ziffern ohne Doppelpunkt: [Eingabe, Anzeige, gespeichert] */
const PACE: Record<string, [string, string, string]> = { pace: ['601', '6:01', '6:01'], pace100: ['2,27', '2:27', '2:27'], paceBreast: ['2.55', '2:55', '2:55'] };
/* Auftrag 56 (5): Felder je Lage – je Teil ein Testwert, der für jede Lage plausibel ist (bestehende Kraul-/Brust-Felder behalten ihre Werte) */
const STROKE_VALUE: Record<string, [string, string, string]> = { M: ['400 m', '400', '400'], Dps: ['1,4 m', '1,4', '1.4'], Spl: ['17', '17', '17'], Rate: ['31', '31', '31'], Swolf: ['48', '48', '48'], Hr: ['141 bpm', '141', '141'] };
for (const [sk] of STROKES) for (const p of STROKE_PARTS) {
  const k = strokeKey(sk, p.part); if (VALUES[k] || PACE[k]) continue;
  if (p.kind === 'pace') PACE[k] = ['3,05', '3:05', '3:05']; else VALUES[k] = STROKE_VALUE[p.part];
}
const TEXT: Record<string, string> = { shoe: 'Pegasus 40', technique: 'Atmung, Beine sinken ab', aids: 'Pull Buoy' };
const SPORTS = ['run', 'bike', 'swim', 'strength', 'football'] as const;

async function seedFields(page: Page) {
  await seed(page, { extra: (d: any) => {
    const day = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.date === TODAY);
    for (const sp of SPORTS) day.sessions.push({ id: 'f-' + sp, sport: sp, title: 'Feldtest ' + sp, plannedMinutes: 60, ...(sp === 'football' ? { fixed: true } : {}) });
    d.profile = { ...(d.profile || {}), powerMeter: true, sports: ['swim', 'bike', 'run', 'strength', 'football'], teamSport: { name: 'Fußball', trainingDays: [3], trainingMinutes: 90, gameDays: [], gameMinutes: 90 } };
  } });
}
const sheet = (page: Page) => page.locator('#sheetPanel');
async function openSession(page: Page, sp: string) {
  await openPlanSession(page, 'f-' + sp);
  await expect(sheet(page).locator(`[data-fields="${sp}"]`)).toBeVisible();
  // „Weitere Werte“ aufklappen
  await page.evaluate(() => document.querySelectorAll('#sheetPanel [data-fields] details').forEach(d => { (d as HTMLDetailsElement).open = true; }));
  // Auftrag 56 (5): Schwimmen – weitere Lagen über „+ Lage“ dazunehmen (wie ein Mensch), danach wieder aufklappen
  for (let i = 0; i < 6 && await sheet(page).locator('[data-act="stroke-add"]').count(); i++) {
    await sheet(page).locator('[data-act="stroke-add"]').first().click();
    await page.evaluate(() => document.querySelectorAll('#sheetPanel [data-fields] details').forEach(d => { (d as HTMLDetailsElement).open = true; }));
  }
}
async function typeField(page: Page, key: string, raw: string) {
  const el = sheet(page).locator(`#fd-${key}`);
  await el.click(); await el.fill(''); await el.pressSequentially(raw, { delay: 5 }); await el.blur();
}
const ctxOf = (state: any, plan: any) => ({ today: TODAY, now: Date.now(), state, baseWeeks: plan.weeks, planMeta: plan.meta || {}, profile: state.profile, goals: [] } as any);

for (const sp of SPORTS) {
  test(`Auftrag 29 Felder ${sp}: erst abhaken, dann Werte nachtragen, neu laden, überall dieselbe Zahl, ändern, ungültig`, async ({ page }) => {
    test.setTimeout(120000);
    await seedFields(page); await open(page, '/?go=plan');
    const defs = SPORT_FIELDS[sp].filter(f => !f.test);
    const nums = defs.filter(f => f.kind === 'num'), paces = defs.filter(f => f.kind === 'pace'), texts = defs.filter(f => f.kind === 'text');
    for (const f of nums) expect(VALUES[f.key], `Feld ${sp}.${f.key} braucht einen Testwert in VALUES`).toBeTruthy();
    // 1. erst abhaken (ohne Werte)
    await openSession(page, sp); await page.keyboard.press('Escape');
    await page.locator(`[data-act="sess-toggle"][data-sid="f-${sp}"]`).first().click();
    await openSession(page, sp);
    expect((await stored(page)).sessions['f-' + sp]?.completed).toBe(true);
    // 2. Werte nachtragen
    for (const f of nums) { await typeField(page, f.key, VALUES[f.key][0]); await expect(sheet(page).locator(`#fd-${f.key}`), `${sp}.${f.key} direkt nach der Eingabe`).toHaveValue(VALUES[f.key][1]); }
    for (const f of paces) { await typeField(page, f.key, PACE[f.key][0]); await expect(sheet(page).locator(`#fd-${f.key}`)).toHaveValue(PACE[f.key][1]); }
    for (const f of texts) { await sheet(page).locator(`#fd-${f.key}`).fill(TEXT[f.key] || 'Text'); await sheet(page).locator(`#fd-${f.key}`).blur(); }
    // 3. neu laden: dieselben Werte
    await expect.poll(async () => (await stored(page)).sessions['f-' + sp]?.metrics?.[nums[nums.length - 1]?.key || 'min']).toBeTruthy();
    await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
    await openSession(page, sp);
    for (const f of nums) await expect(sheet(page).locator(`#fd-${f.key}`), `${sp}.${f.key} nach dem Neuladen`).toHaveValue(VALUES[f.key][1]);
    for (const f of paces) await expect(sheet(page).locator(`#fd-${f.key}`)).toHaveValue(PACE[f.key][1]);
    for (const f of texts) await expect(sheet(page).locator(`#fd-${f.key}`)).toHaveValue(TEXT[f.key] || 'Text');
    // 4. gespeichert, Liste, Coach-Kontext: dieselbe Zahl
    const st = await stored(page); const plan = await page.evaluate(() => JSON.parse(localStorage.getItem('ec_plan') || '{}'));
    const rec = st.sessions['f-' + sp];
    for (const f of nums) expect(String(rec.metrics[f.key]), `${sp}.${f.key} gespeichert`).toBe(VALUES[f.key][2]);
    for (const f of paces) expect(rec.metrics[f.key]).toBe(PACE[f.key][2]);
    const ctx = ctxOf(st, plan);
    const done = doneItems(ctx, TODAY, TODAY).find(d => d.key === 'f-' + sp)!;
    expect(done, 'Einheit im Coach-Kontext').toBeTruthy();
    const am = actualMetrics(done.st, done.act); const v: any = valsOf(done);
    if (VALUES.min && nums.some(f => f.key === 'min')) { expect(+am.min).toBe(65); expect(v.min).toBe(65); }
    if (nums.some(f => f.key === 'hr')) { expect(v.hr).toBe(152); expect(valueFacts(ctx).items.find(x => x.date === TODAY && x.sport === sp)?.v.hr).toBe(152); }
    if (sp === 'run') { expect(v.dec).toBe(3); expect(v.km).toBe(10.5); }
    if (sp === 'swim') expect(v.meters).toBe(1500);
    // Zeile der Einheit in der Liste
    await page.keyboard.press('Escape');
    const row = page.locator(`[data-act="sess-open"][data-sid="f-${sp}"]`).first();
    await expect(row).toBeVisible();
    // 5. ändern
    await openSession(page, sp);
    for (const f of nums) if (VALUES[f.key][3]) { await typeField(page, f.key, VALUES[f.key][3]!); await expect(sheet(page).locator(`#fd-${f.key}`)).toHaveValue(VALUES[f.key][4]!); }
    // 6. ungültig: Meldung, der bisherige Wert bleibt (auch nach dem Neuladen), nichts still umgewandelt
    if (nums.some(f => f.key === 'hr')) {
      await typeField(page, 'hr', '400');
      await expect(page.locator('.toast').last()).toContainText(/unrealistisch/);
      await expect(sheet(page).locator('#fd-hr')).toHaveValue('149');
      await typeField(page, 'hr', '150 kg');
      await expect(sheet(page).locator('#fd-hr')).toHaveValue('149');
    }
    if (sp === 'run') { await typeField(page, 'strideLen', '10'); await expect(sheet(page).locator('#fd-strideLen')).toHaveValue('105'); }
    await page.reload(); await expect(page.locator('#app')).not.toBeEmpty(); await openSession(page, sp);
    for (const f of nums) if (VALUES[f.key][3]) await expect(sheet(page).locator(`#fd-${f.key}`), `${sp}.${f.key} nach Änderung und Neuladen`).toHaveValue(VALUES[f.key][4]!);
    if (nums.some(f => f.key === 'hr')) await expect(sheet(page).locator('#fd-hr')).toHaveValue('149');
  });
}

test('Auftrag 29 Felder: Schrittlänge 102 springt nicht mehr auf 1 (gemeldeter Fehler)', async ({ page }) => {
  await seedFields(page); await open(page, '/?go=plan'); await openSession(page, 'run');
  await typeField(page, 'strideLen', '102');
  await expect(sheet(page).locator('#fd-strideLen')).toHaveValue('102');
  await expect(sheet(page).locator('label[for="fd-strideLen"]')).toContainText('cm');
  expect((await stored(page)).sessions['f-run'].metrics.strideLen).toBe('1.02');
  // ungültig nach gültigem Zwischenstand („1“ auf dem Weg zu „1000“): der Wert von vorher bleibt, nicht „1“
  await typeField(page, 'strideLen', '1000');
  await expect(sheet(page).locator('#fd-strideLen')).toHaveValue('102');
  expect((await stored(page)).sessions['f-run'].metrics.strideLen).toBe('1.02');
});

test('Auftrag 29 Felder: Extra-Einheit Schwimmen erst ohne Werte, dann Minuten → Dauer in Plan und Tageskopf (kein „?“)', async ({ page }) => {
  await seedFields(page); await open(page, '/?go=plan');
  await page.locator(`.cday-add[data-date="${TODAY}"]`).click();
  await page.locator('#ca-sport').selectOption('swim');
  await page.locator('[data-act="custom-save"]').click();
  await expect(page.locator('#sheet')).toBeHidden();
  const row = page.locator('[data-act="custom-open"]').first();
  await expect(row).toContainText('?');
  await row.click();
  await typeField(page, 'min', '43'); await typeField(page, 'meters', '1000');
  await page.keyboard.press('Escape');
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  if (!(await page.locator('[data-act="custom-open"]').count())) await page.locator(`.cday-h[data-date="${TODAY}"]`).click();
  await expect(page.locator('[data-act="custom-open"]').first()).toContainText('43');
  await expect(page.locator(`#day-${TODAY} .cday-m`)).not.toContainText('?');
  const c = (await stored(page)).customWorkouts[TODAY].find((w: any) => w.sport === 'swim');
  expect(c.metrics.min).toBe('43'); expect(c.plannedMinutes).toBe(43);
});

test('Auftrag 29 Felder: „+“ am Tag legt eine Extra-Einheit an genau diesem Tag an', async ({ page }) => {
  await seedFields(page); await open(page, '/?go=plan');
  const days = page.locator('.cday-add'); expect(await days.count()).toBeGreaterThanOrEqual(7);
  const date = await days.nth(2).getAttribute('data-date');
  await days.nth(2).click();
  await page.locator('#ca-sport').selectOption('bike'); await page.locator('#ca-title').fill('Rolle extra');
  await typeField(page, 'min', '45'); await typeField(page, 'km', '20');
  await page.locator('[data-act="custom-save"]').click();
  const c = (await stored(page)).customWorkouts[date!];
  expect(c && c[0].title).toBe('Rolle extra'); expect(c[0].metrics.min).toBe('45'); expect(c[0].plannedMinutes).toBe(45);
  // Auftrag 30: der doppelte Knopf unten ist weg, das „+“ am Tag bleibt
  await expect(page.locator('[data-act="custom-add"]:not(.cday-add)')).toHaveCount(0);
  await expect(page.locator('.cday-add[data-act="custom-add"]').first()).toBeAttached();
});

test('Auftrag 29 Felder: Morgenwerte mit Einheiten, neu laden, ungültig', async ({ page }) => {
  await seedFields(page); await open(page, '/?go=werte');
  await page.locator(`[data-act="checkin-open"][data-date="${TODAY}"]`).last().click();
  const cases: [string, string, string, number][] = [['sleepHours', '7:30', '7,5', 7.5], ['hrv', '61 ms', '61', 61], ['restingHR', '52 bpm', '52', 52], ['bodyTemp', '-0,2', '-0,2', -0.2], ['spo2', '97,5 %', '97,5', 97.5], ['breathingRate', '14,5', '14,5', 14.5], ['deepSleep', '1 h 20', '80', 80]];
  for (const [k, raw] of cases) { const el = page.locator('#ck-' + k); await el.fill(''); await el.pressSequentially(raw); await el.blur(); }
  await expect.poll(async () => (await stored(page)).trend.find((x: any) => x.date === TODAY)?.deepSleep).toBe(80);
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await page.locator(`[data-act="checkin-open"][data-date="${TODAY}"]`).last().click();
  for (const [k, , show] of cases) await expect(page.locator('#ck-' + k)).toHaveValue(show);
  const p = (await stored(page)).trend.find((x: any) => x.date === TODAY);
  for (const [k, , , val] of cases) expect(p[k], k + ' ' + JSON.stringify(p)).toBe(val);
  await page.locator('#ck-hrv').fill('2000'); await page.locator('#ck-hrv').blur();
  await expect(page.locator('.toast').last()).toContainText(/HFV/);
  await expect(page.locator('#ck-hrv')).toHaveValue('61');
});

test('Auftrag 29 Felder: Profil (Größe in m oder cm, Gewicht), Essen, neu laden', async ({ page }) => {
  await seedFields(page); await open(page, '/?go=profil');
  await page.locator('#pf-h').fill('1,80 m'); await page.locator('#pf-h').blur();
  await page.locator('#pf-w').fill('72,5 kg'); await page.locator('#pf-w').blur();
  await page.locator('#pf-birth').fill('197'); await page.locator('#pf-birth').blur();
  await expect(page.locator('.toast').last()).toContainText(/Geburtsjahr/);
  await expect.poll(async () => (await stored(page)).profile?.heightCm).toBe(180);
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await expect(page.locator('#pf-h')).toHaveValue('180'); await expect(page.locator('#pf-w')).toHaveValue('72,5'); // Auftrag 51: Zahlenfelder mit Grenzen zeigen deutsches Komma
  const prof = (await stored(page)).profile; expect(prof.heightCm).toBe(180); expect(prof.weightKg).toBe(72.5); expect(prof.birthYear).not.toBe(197);
  await page.goto('/?go=essen'); await expect(page.locator('#app')).not.toBeEmpty();
  const kcal = page.locator('#fe-kcal'); if (await kcal.count()) {
    await kcal.fill('2.400'); await kcal.blur(); await page.locator('#fe-protein').fill('120 g'); await page.locator('#fe-protein').blur();
    await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
    await expect(page.locator('#fe-kcal')).toHaveValue('2400'); await expect(page.locator('#fe-protein')).toHaveValue('120');
  }
});

test('Auftrag 29: Normalized Power nur mit echten Wattdaten (nicht bei einfacher Rolle), mit Lexikon-Verweis', async ({ page }) => {
  await seedFields(page); await open(page, '/?go=plan'); await openSession(page, 'bike');
  await expect(sheet(page).locator('#fd-np')).toBeVisible();
  await expect(sheet(page).locator('label[for="fd-np"] [data-act="lex"]')).toBeAttached();
  await sheet(page).locator('#fd-indoor').selectOption('basic');
  await page.evaluate(() => document.querySelectorAll('#sheetPanel [data-fields] details').forEach(d => { (d as HTMLDetailsElement).open = true; }));
  await expect(sheet(page).locator('#fd-np')).toHaveCount(0);
});

/* Auftrag 29/30 → 38: die Knöpfe „Wie geplant gemacht“ / „Anders gemacht“ gibt es nicht mehr (der Ablauf ist der einzige Ort). Früher
   eingetragene Änderungen zählen weiter (Titel, „geplant: …“, Coach, Dauer) und stehen als Hinweis da, den man entfernen kann. */
async function seedAnders(page: Page, changed: any, metrics: any = {}) {
  await seed(page, { extra: (d: any) => {
    const day = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.date === TODAY);
    day.sessions.push({ id: 'a30-bike', sport: 'bike', title: 'Rad-Intervalle 2×12 min Sweet Spot', plannedMinutes: 75, hard: true, zone: 'Zone 3' });
    d.sessions = { ...(d.sessions || {}), 'a30-bike': { completed: true, asPlanned: false, changed, metrics, metricsManual: Object.fromEntries(Object.keys(metrics).map(k => [k, true])) } };
  } });
  await open(page, '/?go=plan');
}
async function rowText(page: Page, sid: string) {
  await stored(page); // erst gesichert, dann neu laden
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  if (!(await page.locator(`[data-act="sess-open"][data-sid="${sid}"]`).count())) await page.locator(`.cday-h[data-date="${TODAY}"]`).click();
  return (await page.locator(`[data-act="sess-open"][data-sid="${sid}"]`).first().textContent()) || '';
}
const ctxMin = async (page: Page, sid: string) => { const st = await stored(page); const plan = await page.evaluate(() => JSON.parse(localStorage.getItem('ec_plan') || '{}')); const d = doneItems(ctxOf(st, plan), TODAY, TODAY).find(x => x.key === sid); return d ? { title: d.title, min: valsOf(d).min } : null; };

test('Auftrag 38: keine Knöpfe „Wie geplant / Anders gemacht“; frühere Änderung zählt weiter, Hinweis entfernen', async ({ page }) => {
  test.setTimeout(90000);
  await seedAnders(page, { kind: 'easy', reason: 'tired' }, { min: '60' });
  await openPlanSession(page, 'a30-bike');
  await expect(sheet(page).locator('[data-as-planned], [data-act="fd-asplanned"], [data-act="fd-chg-kind"]')).toHaveCount(0);
  await expect(sheet(page).locator('[data-legacy-change]')).toContainText('Früher eingetragen: Lockerer, Grund: müde');
  await expect(sheet(page).locator('[data-planned-was]')).toContainText('Geplant: Rad-Intervalle 2×12 min zügig · Grund: müde'); // Auftrag 41: eine „Geplant“-Zeile im Kopf
  await page.keyboard.press('Escape');
  expect(await rowText(page, 'a30-bike')).toContain('Rad Zone 2 · 60 min');
  expect(await ctxMin(page, 'a30-bike')).toEqual({ title: 'Rad Zone 2 · 60 min', min: 60 });
  // Hinweis entfernen: es gilt wieder der Plan bzw. der Ablauf
  await openPlanSession(page, 'a30-bike');
  await sheet(page).locator('[data-act="fd-chg-clear"]').click();
  await expect(sheet(page).locator('[data-legacy-change]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect(await rowText(page, 'a30-bike')).toContain('Rad-Intervalle 2×12 min zügig'); // Auftrag 53: einfaches Wort im Titel
  const st = (await stored(page)).sessions['a30-bike'];
  expect(st.changed).toBeUndefined();
});

/* Auftrag 30: neues Feld „Startzeit“ beim Ziel (Strecke): eintippen wie ein Mensch, neu laden, ungültig → Meldung, alter Wert bleibt */
/* Auftrag 48: EINE Feldliste je Sportart für alle Teile (Abschnitte und Wiederholungen, shared/partfields). Jedes Feld unter
   „Weitere Werte“ wie ein Mensch: aufklappen, eintippen, neu laden, gespeicherter Wert, Gesamtwert der Einheit = Coach-Kontext.
   Ein neues Feld in PART_FIELDS braucht hier einen Testwert. [Eingabe, Anzeige, gespeichert] */
const PART_VALUES: Record<string, [string, string, string]> = {
  maxHr: ['171', '171', '171'], 'run.cad': ['164 spm', '164', '164'], 'bike.cad': ['88 rpm', '88', '88'], strideLen: ['102', '102', '1.02'], gct: ['270 ms', '270', '270'],
  power: ['216 W', '216', '216'], ascent: ['86 m', '86', '86'], np: ['205', '205', '205'], spl: ['12,7', '12,7', '12.7'], swolf: ['38', '38', '38'], hr: ['152 bpm', '152', '152'], rpe: ['7', '7', '7']
};
const PART_SPEC: Record<string, any> = {
  run: { steady: { sport: 'run', kind: 'easy', ctx: { runThrSec: 300, lthrRun: 170 }, steps: [{ part: 'warm', min: 10, zone: 1 }, { part: 'main', min: 40, zone: 2 }, { part: 'cool', min: 10, zone: 1 }] },
    iv: { sport: 'run', kind: 'intervals', ctx: { runThrSec: 300, lthrRun: 170 }, steps: [{ part: 'warm', min: 15, zone: 1 }, { part: 'main', reps: 4, min: 4, zone: 4, restMin: 2 }, { part: 'cool', min: 10, zone: 1 }] } },
  bike: { steady: { sport: 'bike', kind: 'easy', ctx: { lthrBike: 160, bikeKmh: 30 }, steps: [{ part: 'warm', min: 10, zone: 1 }, { part: 'main', min: 60, zone: 2 }, { part: 'cool', min: 10, zone: 1 }] },
    iv: { sport: 'bike', kind: 'sweetspot', ctx: { lthrBike: 160, bikeKmh: 30 }, steps: [{ part: 'warm', min: 15, zone: 1 }, { part: 'main', reps: 2, min: 8, zone: 3, restMin: 4 }, { part: 'cool', min: 10, zone: 1 }] } },
  swim: { steady: { sport: 'swim', kind: 'endurance', ctx: { css: 120 }, steps: [{ part: 'warm', m: 200, zone: 1, mode: 'easy' }, { part: 'main', m: 1000, zone: 2, mode: 'crawl' }, { part: 'cool', m: 100, zone: 1, mode: 'easy' }] },
    iv: { sport: 'swim', kind: 'css', ctx: { css: 120 }, steps: [{ part: 'warm', m: 200, zone: 1, mode: 'easy' }, { part: 'main', reps: 4, m: 100, zone: 3, mode: 'crawl', restSec: 20 }, { part: 'cool', m: 100, zone: 1, mode: 'easy' }] } }
};
async function seedParts(page: Page, sp: string) {
  await seed(page, { extra: (d: any) => {
    const day = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.date === TODAY);
    day.sessions = [{ id: 'p-' + sp, sport: sp, title: 'Teile ' + sp, plannedMinutes: 60, zone: 'Zone 2', spec: PART_SPEC[sp].steady },
      { id: 'q-' + sp, sport: sp, title: 'Intervalle ' + sp, plannedMinutes: 50, zone: 'Zone 4', hard: true, spec: PART_SPEC[sp].iv }];
    d.sessions = { ...(d.sessions || {}), ['p-' + sp]: { completed: true, metrics: {} }, ['q-' + sp]: { completed: true, metrics: {} } };
    d.profile = { ...(d.profile || {}), powerMeter: true };
    d.settings = { ...d.settings, lthrRun: 170, lthrBike: 160 };
  } });
}
const subP = (page: Page) => page.locator('#subPanel');
async function humanSub(page: Page, id: string, raw: string) {
  const el = await reveal(page, '#subPanel #' + id);
  if (await el.evaluate(e => e.tagName === 'SELECT')) { await el.selectOption(raw); await el.blur(); return; }
  await el.click(); await el.fill(''); await el.pressSequentially(raw, { delay: 5 }); await el.blur();
}
const partVal = (sp: string, id: string) => PART_VALUES[`${sp}.${id}`] || PART_VALUES[id];
async function openMain(page: Page, sp: string) {
  await openPlanSession(page, 'p-' + sp);
  await sheet(page).locator('button[data-key="sec:main"]').click();
  await expect(subP(page).locator('[data-ab-sheet="sec"][data-sec-part="main"]')).toBeVisible();
}
async function openRep0(page: Page, sp: string) {
  await openPlanSession(page, 'q-' + sp);
  await sheet(page).locator('[data-intervals] .ab-rep[data-iv-row="0"]').click();
  await expect(subP(page).locator('[data-ab-sheet="rep"][data-iv-row="0"]')).toBeVisible();
}
for (const sp of ['run', 'bike', 'swim'] as const) {
  test(`Auftrag 48 Teil-Felder ${sp}: Abschnitt – Hauptwerte oben, Weitere Werte aufklappen, eintippen, neu laden, Gesamtwert und Coach`, async ({ page }) => {
    test.setTimeout(150000);
    await seedParts(page, sp); await open(page, '/?go=plan');
    const defs = fieldsFor(sp, 'sec');
    // Reihenfolge oben: Strecke → Pace bzw. Tempo → Dauer
    await openMain(page, sp);
    const order = await subP(page).locator('[data-main-values] input').evaluateAll(els => els.map(e => (e as HTMLElement).dataset.f));
    expect(order.slice(0, 3)).toEqual(defs.filter(f => !f.more).slice(0, 3).map(f => f.sec));
    await expect(subP(page).locator('details[data-more-values]')).not.toHaveAttribute('open', '');
    // Dauer und Strecke, damit die Werte gewichtet in die Einheit gehen
    if (sp === 'swim') { await humanSub(page, 'sec-main-meters', '1000'); await humanSub(page, 'sec-main-min', '20'); }
    else { await humanSub(page, 'sec-main-km', sp === 'bike' ? '30' : '8'); await humanSub(page, 'sec-main-min', '60'); }
    const more = defs.filter(f => f.more);
    for (const f of more) {
      if (f.kind === 'text') { await humanSub(page, `sec-main-${f.sec}`, 'Beine schwer'); continue; }
      if (f.kind === 'select') { await humanSub(page, `sec-main-${f.sec}`, f.options![1][0]); continue; }
      const v = partVal(sp, f.id); expect(v, `Teil-Feld ${sp}.${f.id} braucht einen Testwert in PART_VALUES`).toBeTruthy();
      await humanSub(page, `sec-main-${f.sec}`, v[0]);
      await expect(subP(page).locator(`#sec-main-${f.sec}`), `${sp}.${f.id} direkt nach der Eingabe`).toHaveValue(v[1]);
    }
    await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
    await openMain(page, sp);
    // mit Werten bleibt „Weitere Werte“ offen
    await expect(subP(page).locator('details[data-more-values]')).toHaveAttribute('open', '');
    for (const f of more) {
      const want = f.kind === 'text' ? 'Beine schwer' : f.kind === 'select' ? f.options![1][0] : partVal(sp, f.id)[1];
      await expect(subP(page).locator(`#sec-main-${f.sec}`), `${sp}.${f.id} nach dem Neuladen`).toHaveValue(want);
    }
    const st = await stored(page); const plan = await page.evaluate(() => JSON.parse(localStorage.getItem('ec_plan') || '{}'));
    const rec = st.sessions['p-' + sp]; const row = rec.metrics.sections.find((r: any) => r.part === 'main');
    for (const f of more) if (f.kind === 'num') expect(String(row[f.sec]), `${sp}.${f.id} gespeichert`).toBe(partVal(sp, f.id)[2]);
    // Anzeige: Zeile des Hauptteils im Ablauf nennt die Auswahl (Lage/Hilfsmittel bzw. Untergrund)
    await page.locator('#sub [data-act="sub-close"].btn').click();
    for (const f of more) if (f.kind === 'select') await expect(sheet(page).locator('button[data-key="sec:main"]')).toContainText(f.options![1][1]);
    // Gesamtwerte der Einheit aus dem Ablauf = dieselbe Zahl im Feld der Einheit und im Coach-Kontext
    const d = doneItems(ctxOf(st, plan), TODAY, TODAY).find(x => x.key === 'p-' + sp)!; const v: any = valsOf(d); const am: any = actualMetrics(d.st, d.act);
    if (sp !== 'swim') { expect(v.cadence).toBe(+partVal(sp, 'cad')[2]); expect(v.ascent).toBe(86); }
    if (sp === 'run') { expect(inputDisplay('run', 'strideLen', am.strideLen)).toBe('102'); expect(String(am.gct)).toBe('270'); }
    if (sp === 'swim') { expect(v.spl).toBe(12.7); expect(String(am.swolf)).toBe('38'); }
  });

  test(`Auftrag 48 Teil-Felder ${sp}: Wiederholung – nur Pace tippen → Dauer, Strecke ändern → Dauer neu, Weitere Werte, neu laden`, async ({ page }) => {
    test.setTimeout(150000);
    await seedParts(page, sp); await open(page, '/?go=plan');
    await openRep0(page, sp);
    const defs = fieldsFor(sp, 'iv'); const ids = (k: string) => `iv-0-${k}`;
    const order = await subP(page).locator('[data-main-values] input').evaluateAll(els => els.map(e => (e as HTMLElement).dataset.f));
    expect(order.slice(0, 3)).toEqual(defs.filter(f => !f.more).slice(0, 3).map(f => f.iv));
    // Punkt 3b: nur die Pace bzw. das Tempo eintippen → Dauer gerechnet (grau), nichts blockiert
    const v0 = sp === 'swim' ? ['pace100', '1:50'] : sp === 'bike' ? ['speed', '30'] : ['pace', '4:30'];
    await humanSub(page, ids(v0[0]), v0[1]);
    const dur = subP(page).locator('#' + ids('sec')), dist = subP(page).locator('#' + ids('m'));
    await expect(dur).not.toHaveValue('');
    await expect(dist).not.toHaveValue('');
    // beide grau: eins aus dem Plan (Strecke beim Schwimmen, Dauer bei zeitgeplanten Läufen und Radeinheiten), das andere berechnet
    await expect(dur).toHaveClass(/calc/); await expect(dist).toHaveClass(/calc/);
    await expect(subP(page).locator('[data-calc]')).toHaveCount(1); await expect(subP(page).locator('[data-plan-val]')).toHaveCount(1);
    // Strecke ändern → Dauer neu gerechnet (Pace bleibt)
    const d2 = sp === 'swim' ? ['150', '2:45'] : sp === 'bike' ? ['5', '10:00'] : ['1000', '4:30'];
    await humanSub(page, ids('m'), d2[0]);
    await expect(dur).toHaveValue(d2[1]);
    await expect(subP(page).locator('#' + ids(v0[0]))).toHaveValue(v0[1]);
    // Weitere Werte
    const more = defs.filter(f => f.more);
    for (const f of more) {
      if (f.kind === 'text') { await humanSub(page, ids(f.iv), 'Beine schwer'); continue; }
      const v = partVal(sp, f.id); expect(v, `Teil-Feld ${sp}.${f.id} braucht einen Testwert in PART_VALUES`).toBeTruthy();
      await humanSub(page, ids(f.iv), v[0]);
      await expect(subP(page).locator('#' + ids(f.iv)), `${sp}.${f.id} direkt nach der Eingabe`).toHaveValue(v[1]);
    }
    await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
    await openRep0(page, sp);
    await expect(subP(page).locator('#' + ids('sec'))).toHaveValue(d2[1]);
    for (const f of more) await expect(subP(page).locator('#' + ids(f.iv)), `${sp}.${f.id} nach dem Neuladen`).toHaveValue(f.kind === 'text' ? 'Beine schwer' : partVal(sp, f.id)[1]);
    const st = await stored(page); const plan = await page.evaluate(() => JSON.parse(localStorage.getItem('ec_plan') || '{}'));
    const row = st.sessions['q-' + sp].metrics.intervals[0];
    for (const f of more) if (f.kind === 'num') expect(String(row[f.iv]), `${sp}.${f.id} gespeichert`).toBe(partVal(sp, f.id)[2]);
    // Coach-Kontext: Intervall-Auswertung kennt die Werte (Schrittfrequenz bzw. Trittfrequenz)
    const d = doneItems(ctxOf(st, plan), TODAY, TODAY).find(x => x.key === 'q-' + sp)!;
    const e: any = ivEvalOf(ctxOf(st, plan), d);
    if (sp !== 'swim') expect(e && e.work && e.work.cad).toBe(+partVal(sp, 'cad')[2]);
  });
}

test('Auftrag 48 Gesamtwerte: Strecke → Pace → Dauer, zwei eintippen, Dauer gerechnet (grau), Strecke ändern → Dauer neu', async ({ page }) => {
  test.setTimeout(90000);
  await seedFields(page); await open(page, '/?go=plan');
  await openSession(page, 'run'); await page.keyboard.press('Escape');
  await page.locator('[data-act="sess-toggle"][data-sid="f-run"]').first().click();
  await openSession(page, 'run');
  const order = await sheet(page).locator('[data-fields="run"] input[data-k]').evaluateAll(els => els.slice(0, 3).map(e => (e as HTMLElement).dataset.k));
  expect(order).toEqual(['km', 'pace', 'min']);
  await typeField(page, 'km', '10'); await typeField(page, 'pace', '500');
  await expect(sheet(page).locator('#fd-min')).toHaveValue('50');
  await expect(sheet(page).locator('#fd-min')).toHaveClass(/calc/);
  await typeField(page, 'km', '12');
  await expect(sheet(page).locator('#fd-min')).toHaveValue('60');
  await expect(sheet(page).locator('#fd-pace')).toHaveValue('5:00');
  await expect.poll(async () => (await stored(page)).sessions['f-run']?.metrics?.min).toBe('60');
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty(); await openSession(page, 'run');
  await expect(sheet(page).locator('#fd-min')).toHaveValue('60');
  const st = await stored(page); expect(st.sessions['f-run'].metricsSrc.min).toBe('calc');
  const plan = await page.evaluate(() => JSON.parse(localStorage.getItem('ec_plan') || '{}'));
  expect(valsOf(doneItems(ctxOf(st, plan), TODAY, TODAY).find(d => d.key === 'f-run')!).min).toBe(60);
  // Dauer selbst eintippen: Getipptes gewinnt
  await typeField(page, 'min', '62'); await expect(sheet(page).locator('#fd-min')).toHaveValue('62'); await expect(sheet(page).locator('#fd-min')).not.toHaveClass(/calc/);
});

test('Auftrag 30 Feld: Startzeit des Wettkampfs', async ({ page }) => {
  test.setTimeout(60000);
  await seed(page, { extra: (d: any) => { d.goals = { 'g-tri': { id: 'g-tri', type: 'tri_olympic', name: 'Olympische Distanz', date: '2027-07-04', priority: 'A', outcome: 'finish' } }; } });
  await open(page, '/?go=profil');
  const openCourse = async () => { await page.locator('[data-act="goal-open"][data-id="g-tri"]').click(); await page.evaluate(() => document.querySelectorAll('#sheetPanel details').forEach(d => { (d as HTMLDetailsElement).open = true; })); };
  await openCourse();
  const f = sheet(page).locator('#gc-st');
  await f.click(); await f.pressSequentially('7.30', { delay: 5 }); await f.blur();
  await expect(f).toHaveValue('07:30');
  await f.click(); await f.fill(''); await f.pressSequentially('25:99', { delay: 5 }); await f.blur();
  await expect(page.locator('.toast')).toContainText('Uhrzeit');
  await expect(f).toHaveValue('07:30');
  await sheet(page).locator('[data-act="goal-save"]').click();
  if (await page.locator('[data-act="stage-apply"]').count()) { await page.locator('[data-act="stage-apply"]').click(); const c = page.locator('[data-act="stage-confirm"]'); if (await c.count()) await c.click(); }
  await expect.poll(async () => ((await stored(page)).goals['g-tri'].course || {}).startTime).toBe('07:30');
  await page.reload(); await expect(page.locator('#app')).not.toBeEmpty();
  await openCourse();
  await expect(sheet(page).locator('#gc-st')).toHaveValue('07:30');
});
