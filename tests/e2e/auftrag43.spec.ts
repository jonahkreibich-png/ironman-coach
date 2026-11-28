/* Auftrag 43: Zuletzt jeder Art mit „+1“, Extra-Einheiten in der Wochenleiste, höchstens 2 Hinweis-Karten (C), Plan-Änderungen je Einheit (D),
   Coach-Plan-Nachrichten je Woche (E), gesperrte Karten unten (F), ohne Eintrag „?“ (H), Sprache/Einheiten ausgeblendet (A, B),
   Test-Art und Wechseljahre (Eingabe, neu laden, gespeichert), Mitteilungen „Inhalte ausblenden“, Steigerung in der Warum-Zeile. */
import { test, expect } from './storage-harness';
import { seed, open, stored, openPlanSession, TODAY, YESTERDAY } from './helpers';

const addD = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

test('Zuletzt: Extra-Einheit am Abend vor der Plan-Einheit am Morgen, „+1“; Punkt in der Wochenleiste', async ({ page }) => {
  await seed(page, { extra: (d: any) => {
    const day = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.date === YESTERDAY);
    const s = day.sessions.find((x: any) => x.sport !== 'rest') || (day.sessions.push({ id: 'y1', sport: 'run', title: 'Lockerer Lauf', plannedMinutes: 40 }), day.sessions[day.sessions.length - 1]);
    d.sessions = { ...(d.sessions || {}), [s.id]: { completed: true, time: '07:00', metrics: { min: 40 } } };
    d.customWorkouts = { ...(d.customWorkouts || {}), [YESTERDAY]: [{ id: 'xa', sport: 'bike', title: 'Abendrunde', completed: true, time: '19:30', metrics: { min: 50 } }] };
    for (const k of Object.keys(d.sessions)) if (k !== s.id) { const dd = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.sessions.some((y: any) => y.id === k)); if (dd && dd.date >= TODAY) delete d.sessions[k]; }
  } });
  await open(page, '/?go=heute');
  const row = page.locator('.li', { hasText: 'Zuletzt:' }).first();
  await expect(row).toContainText('Abendrunde +1');
  await expect(row).toContainText('19:30');
  await expect(page.locator('.week .wd i[data-extra]').first()).toBeAttached();
});

test('Heute: höchstens 2 Hinweis-Karten, Rest unter „Weitere Hinweise“', async ({ page }) => {
  await seed(page, { extra: (d: any) => {
    // offene Einheiten der letzten 7 Tage (Wochenfrage) + Laufschuh über 600 km (Pflege) + Verbindung abgelaufen
    const days = d.plan.weeks.flatMap((w: any) => w.days).filter((x: any) => x.date < TODAY && x.date >= addD(TODAY, -6));
    for (const x of days) for (const s of x.sessions) if (d.sessions) delete d.sessions[s.id];
    d.settings = { ...(d.settings || {}), shoe: { name: 'Alt', since: '2025-01-01', km0: 900 } };
  } });
  await open(page, '/?go=heute');
  const top = await page.evaluate(() => ['[data-conn-issue]', '[data-week-ask]', '[data-notify-offer]', '[data-care-hints]'].reduce((n, k) => n + Array.from(document.querySelectorAll(k)).filter(e => !e.closest('[data-more-hints]')).length, 0));
  expect(top).toBeLessThanOrEqual(2);
  const more = page.locator('[data-more-hints]');
  if (await more.count()) { await more.locator('summary').click(); await expect(more.locator('.body')).toBeVisible(); }
});

test('Plan: Änderungen je Einheit mit Netto-Unterschied; ohne Eintrag grau mit „?“', async ({ page }) => {
  await seed(page, { extra: (d: any) => {
    const days = d.plan.weeks.flatMap((w: any) => w.days);
    const fut = days.find((x: any) => x.date > TODAY && x.sessions.some((s: any) => s.sport === 'run' && s.plannedMinutes >= 40));
    const s = fut.sessions.find((x: any) => x.sport === 'run' && x.plannedMinutes >= 40);
    const t0 = Date.parse(TODAY + 'T06:00:00Z');
    d.adjustments = { ...(d.adjustments || {}),
      'a1': { id: 'a1', group: 'g1', type: 'modify', sessionId: s.id, set: { plannedMinutes: s.plannedMinutes - 10 }, what: `${s.title}: ${s.plannedMinutes} → ${s.plannedMinutes - 10} min`, reason: 'Ampel gelb', createdAt: t0, date: TODAY },
      'a2': { id: 'a2', group: 'g2', type: 'modify', sessionId: s.id, set: { plannedMinutes: s.plannedMinutes - 20 }, what: `${s.title}: ${s.plannedMinutes - 10} → ${s.plannedMinutes - 20} min`, reason: 'wenig Zeit', createdAt: t0 + 1, date: TODAY } };
    // Einheit vor 25 Tagen ohne Eintrag
    const old = days.find((x: any) => x.date <= addD(TODAY, -22) && x.sessions.some((y: any) => y.sport !== 'rest'));
    if (old) for (const y of old.sessions) if (d.sessions) delete d.sessions[y.id];
    (d as any).__s = { id: s.id, min: s.plannedMinutes };
  } });
  await open(page, '/?go=plan');
  await page.locator('[data-act="plan-adjustments"]').click();
  const row = page.locator('[data-adj-sess]').first();
  await expect(row.locator('[data-adj-net]')).toHaveText(/(\d+) → (\d+) min/);
  const txt = await row.locator('[data-adj-net]').innerText();
  const [, a, b] = /(\d+) → (\d+) min/.exec(txt)!; expect(+a - +b).toBe(20);
  await expect(row).toContainText('2 Schritte');
  await row.locator('[data-act="adj-undo"]').click();
  await expect(page.locator('[data-adj-sess]').first().locator('[data-adj-net]')).toHaveText('zurückgenommen');
  // ohne Eintrag: frühere Woche öffnen
  await page.goto('/?go=plan'); await expect(page.locator('#app')).not.toBeEmpty();
  const n = await page.evaluate(() => document.querySelectorAll('.wkc').length); expect(n).toBeGreaterThan(0);
  for (let i = 0; i < 4 && !(await page.locator('[data-unknown]').count()); i++) { const prev = page.locator('.wkc.on').locator('xpath=preceding-sibling::button[1]'); if (!(await prev.count())) break; await prev.click(); const days = page.locator('.cday-h'); for (let k = 0; k < await days.count(); k++) { await days.nth(k).click(); if (await page.locator('[data-unknown]').count()) break; } }
  await expect(page.locator('[data-unknown]').first()).toHaveText('?');
  await expect(page.locator('[data-unknown]').first()).toHaveAttribute('aria-label', 'ohne Eintrag');
});

test('Coach: mehrere Plan-Anpassungen einer Woche zusammengefasst', async ({ page }) => {
  await seed(page, { extra: (d: any) => {
    const now = Date.parse(TODAY + 'T06:00:00+02:00');
    d.coachMsgs = { ...(d.coachMsgs || {}),
      'p1': { id: 'p1', at: now - 3600e3, date: TODAY, kind: 'adjust', from: 'coach', title: 'Plan angepasst', text: 'Lauf am Freitag kürzer.' },
      'p2': { id: 'p2', at: now - 1800e3, date: TODAY, kind: 'adjust', from: 'coach', title: 'Test verschoben', text: 'Radtest auf Samstag.' },
      'p3': { id: 'p3', at: now - 600e3, date: TODAY, kind: 'adjust', from: 'coach', title: 'Woche leichter', text: 'Diese Woche 15 % weniger.' } };
  } });
  await open(page, '/?go=coach');
  const g = page.locator('[data-plan-week]').first();
  await expect(g.locator('summary')).toContainText('3 Plan-Anpassungen diese Woche');
  if (!(await g.getAttribute('open'))) await g.locator('summary').click();
  await expect(g).toContainText('Radtest auf Samstag');
});

test('Mehr: Sprache und Einheiten ausgeblendet; Test-Art und Wechseljahre speichern und nach Neuladen gleich', async ({ page }) => {
  await seed(page, { extra: (d: any) => { d.profile = { ...(d.profile || {}), sex: 'f', sports: ['run', 'bike', 'swim'], powerMeter: true }; } });
  await open(page, '/?go=mehr');
  await expect(page.locator('.mrow[data-sub="sprache"]')).toHaveCount(0);
  await expect(page.locator('.mrow[data-sub="einheiten"]')).toHaveCount(0);
  await open(page, '/?go=zonen');
  await expect(page.locator('[data-test-kind]')).toBeVisible();
  await page.locator('#tk-bike').selectOption('2x8');
  await page.locator('#tk-swim').selectOption('t30');
  await expect.poll(async () => ((await stored(page)).profile || {}).testVariants).toMatchObject({ bike: '2x8', swim: 't30' });
  await page.reload(); await expect(page.locator('#tk-bike')).toHaveValue('2x8'); await expect(page.locator('#tk-swim')).toHaveValue('t30');
});

test('Krafteinheit: Steigerung nach dem letzten Mal (Demo-Nutzer: erst Wiederholungen)', async ({ page }) => {
  await seed(page, { extra: (d: any) => {
    const days = d.plan.weeks.flatMap((w: any) => w.days);
    const prev = days.find((x: any) => x.date === YESTERDAY); const fut = days.find((x: any) => x.date > TODAY);
    prev.sessions.push({ id: 'k-prev', sport: 'strength', title: 'Kraft 30 min', plannedMinutes: 30 });
    fut.sessions.push({ id: 'k-next', sport: 'strength', title: 'Kraft 30 min', plannedMinutes: 30, spec: { sport: 'strength', kind: 'strength', ctx: {}, steps: [{ part: 'warm', min: 5 }, { part: 'main', min: 25 }], exercises: [{ name: 'Kniebeuge', sets: 3, reps: '8' }] } });
    d.sessions = { ...(d.sessions || {}), 'k-prev': { completed: true, rpe: 7, metrics: { min: 30, exercises: [{ name: 'Kniebeuge', sets: 3, reps: '8', kg: 60 }] } } };
  } });
  await open(page, '/?go=plan');
  await openPlanSession(page, 'k-next');
  const box = page.locator('#sheetPanel [data-strength-steps]');
  await expect(box).toContainText('Kniebeuge: 3 × 9 mit 60 kg (zuletzt 3 × 8 mit 60 kg)');
  await expect(box).toContainText('erst eine Wiederholung mehr');
});

test('VoiceOver: jeder Knopf und jedes Eingabefeld hat einen Namen (alle Haupt-Tabs)', async ({ page }) => {
  await seed(page);
  const bad: string[] = [];
  for (const tab of ['heute', 'plan', 'coach', 'fortschritt', 'mehr', 'zonen', 'beruecksichtigungen', 'ausruestung']) {
    await open(page, '/?go=' + tab);
    await page.waitForTimeout(150);
    bad.push(...await page.evaluate((tb) => {
      const out: string[] = [];
      const name = (el: Element) => (el.getAttribute('aria-label') || el.getAttribute('title') || (el as HTMLElement).innerText || '').trim() || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()) || (el.closest('label')?.textContent || '').trim() || el.getAttribute('placeholder') || '';
      for (const el of Array.from(document.querySelectorAll('#app button, #app input:not([type=hidden]), #app select, #app textarea, #app [role=button]'))) {
        const h = el as HTMLElement; if (!h.offsetParent) continue;
        if (!name(el)) out.push(`${tb}: ${el.tagName.toLowerCase()}.${h.className} ${h.dataset.act || ''}`);
      }
      return out;
    }, tab));
  }
  expect(bad).toEqual([]);
});
