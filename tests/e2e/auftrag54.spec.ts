/* Auftrag 54, Teil 1:
   1a (W6/F6) Extra-Einheit mit Abschnitten: Plan-Zeile zeigt die Summe der Abschnitte (kein „?“), keine falsche Rückfrage
   1b (A8)    Minuten als mm:ss, nie „22,5 min“
   1d          ausgelassene Einheit im aufgeklappten Tag: eine graue Zeile ohne Beschreibung; Titel nicht mitten im Wort umgebrochen */
import { test, expect } from './storage-harness';
import { seed, open, TODAY, narrowText } from './helpers';
import { badText } from '../helpers/anzeige-regeln';

// Stand der Extra-Einheit vom 15.12. (Nutzer 1, nachgestellt): Gesamtstrecke getippt, Dauer noch aus dem ersten Abschnitt (7 min)
const extra = () => ({ id: 'a54-extra', sport: 'run', title: 'Laufintervalle', completed: true, source: 'manual', date: TODAY, plannedMinutes: 7, plannedKm: 6,
  metrics: { km: '6', min: '7', hr: '152', sections: [{ part: 'warm', min: '7', km: '1.2', hr: '140' }, { part: 'main', min: '22.5', km: '3.9', hr: '165' }, { part: 'cool', min: '6.9', km: '0.9', hr: '135' }] },
  metricsSrc: { km: 'manual', min: 'sections', hr: 'sections', sections: 'manual' }, metricsManual: { km: true } });

test('Plan: Extra mit Abschnitten zeigt 36:24 min statt „?“, ausgelassene Einheit nur eine graue Zeile', async ({ page }, info) => {
  await seed(page, { extra: (d: any) => {
    d.customWorkouts = { ...(d.customWorkouts || {}), [TODAY]: [...((d.customWorkouts || {})[TODAY] || []), extra()] };
    d.sessions['w4-mi-kraft'] = { completed: false, skipped: true };
  } });
  await open(page, '/?go=plan');
  const day = page.locator(`.cday.open[data-day="${TODAY}"]`);
  await expect(day).toBeVisible();
  const txt = await day.innerText();
  expect(txt).toContain('36:24');
  expect(txt).not.toMatch(/(^|\s)\?(\s|$)/m);
  expect(txt).not.toContain('Meintest du');
  expect(badText(txt)).toEqual([]);
  // ausgelassen: eine Zeile, grau, ohne Dauer und Beschreibung
  const off = day.locator('.pr-off[data-off]');
  await expect(off).toHaveCount(1);
  await expect(off).toContainText('Kraft');
  await expect(off.locator('[data-what]')).toHaveCount(0);
  const box = (await off.boundingBox())!;
  expect(box.height).toBeLessThan(52);
  // Schwimm-Titel bricht nicht mitten im Wort, kein gequetschter Text
  expect(await narrowText(page)).toEqual([]);
  const broken = await day.locator('.pr.wo .pr-t').evaluateAll(els => els.map(e => e.textContent || '').filter(t => /\w-\n|­/.test(t)));
  expect(broken).toEqual([]);
  await day.screenshot({ path: info.outputPath('plan-tag.png') });
});

test('Ausgelassene Zeile öffnet beim Antippen die Einheit', async ({ page }) => {
  await seed(page, { extra: (d: any) => { d.sessions['w4-mi-kraft'] = { completed: false, skipped: true }; } });
  await open(page, '/?go=plan');
  const off = page.locator(`.cday.open[data-day="${TODAY}"] .pr-off[data-off]`);
  await expect(off).toHaveCount(1);
  await off.click();
  await expect(page.locator('#sheetPanel')).toBeVisible();
  await expect(page.locator('#sheetPanel')).toContainText('Kraft');
});
