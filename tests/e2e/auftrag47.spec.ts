/* Auftrag 47: Schnellantworten im Coach beim Hochscrollen ausblenden, eine Nachricht pro Einheit, Werte mit Bedeutung, Rad-Wiederholung in km. */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open, TODAY, squeezedText, narrowText } from './helpers';

const chat = (n = 24) => (d: any) => { d.coachMsgs = d.coachMsgs || {}; for (let i = 0; i < n; i++) d.coachMsgs['m' + i] = { id: 'm' + i, at: Date.now() - (n - i) * 60000, date: TODAY, kind: 'info', from: 'coach', text: `Nachricht ${i}: kurzer Text zum Lesen.` }; };
/** Was sieht und trifft man? Oberkante der deckenden Fläche, Schnellantworten, Eingabefeld, Zähler, Tab-Leiste */
const read = (page: Page) => page.evaluate(() => {
  const el = (s: string) => document.querySelector(s) as HTMLElement; const dock = el('[data-coach-dock]'), q = el('[data-quick]'), inp = el('.composer'), tab = el('.tabbar'), note = el('.dock-note');
  const cs = getComputedStyle(q), bf = getComputedStyle(dock, '::before'); const m = /matrix\([^)]*,\s*([-\d.]+)\)$/.exec(bf.transform);
  const ib = inp.getBoundingClientRect(), tb = tab.getBoundingClientRect(), db = dock.getBoundingClientRect(), nb = note.getBoundingClientRect();
  // zwischen Eingabefeld und Tab-Leiste darf nur die Leiste selbst liegen (nichts scheint durch)
  const hits: string[] = []; for (let y = ib.top + 2; y < tb.top; y += 4) { const h = document.elementsFromPoint(6, y); if (!h.some(x => x === dock || dock.contains(x)) && !document.documentElement.classList.contains('quick-off')) hits.push(String(y)); }
  return { shown: cs.visibility === 'visible' && +cs.opacity > 0.95, gone: cs.visibility === 'hidden' && +cs.opacity < 0.05, solidTop: db.top + (m ? +m[1] : 0), inpTop: ib.top, inpOk: ib.bottom <= tb.top + 1 && ib.height > 20, noteOk: nb.bottom <= tb.top + 1 && nb.height > 0,
    dockH: db.height, docH: document.documentElement.scrollHeight, bg: bf.backgroundColor, hits, qh: q.offsetHeight };
});
const wheel = async (page: Page, dy: number) => { await page.mouse.move(195, 300); for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, dy / 4); await page.waitForTimeout(40); } await page.waitForTimeout(450); };

test('Coach: hochscrollen → Schnellantworten weg und mehr Platz, unten → wieder da; nichts springt', async ({ page }, info) => {
  await seed(page, { extra: chat() }); await open(page, '/?go=coach'); await page.waitForTimeout(400);
  const a = await read(page); expect(a.shown).toBe(true); expect(a.inpOk && a.noteOk).toBe(true); expect(a.hits).toEqual([]);
  // die letzte Nachricht ist ganz lesbar
  expect(await page.evaluate(() => { const l = document.querySelectorAll('.feed .msg'); return l[l.length - 1].getBoundingClientRect().bottom <= document.querySelector('[data-coach-dock]')!.getBoundingClientRect().top + 1; })).toBe(true);
  await page.screenshot({ path: info.outputPath('unten.png') });
  await wheel(page, -500);
  const b = await read(page); expect(b.gone).toBe(true); expect(b.inpOk && b.noteOk).toBe(true); expect(b.bg).toMatch(/^rgb\(/);
  expect(b.solidTop - a.solidTop, 'Platz gewonnen').toBeGreaterThanOrEqual(a.qh); expect(b.solidTop).toBeLessThanOrEqual(b.inpTop);
  expect([b.dockH, b.docH], 'kein Sprung').toEqual([a.dockH, a.docH]);
  // im frei gewordenen Platz trifft ein Tipp die Nachricht, nicht die Leiste
  expect(await page.evaluate(y => !document.elementFromPoint(195, y)?.closest('[data-coach-dock]'), a.solidTop + 12)).toBe(true);
  await page.screenshot({ path: info.outputPath('hoch.png') });
  // ein Stück nach unten: noch weg; ganz unten: wieder da
  await wheel(page, 120); expect((await read(page)).gone).toBe(true);
  await wheel(page, 3000); const c = await read(page); expect(c.shown).toBe(true); expect(c.solidTop).toBe(a.solidTop); expect(c.hits).toEqual([]);
});

test('Coach: Eingabefeld antippen zeigt die Schnellantworten; Neuzeichnen, Tab-Wechsel und „Bewegung reduzieren“', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page, { extra: chat() }); await open(page, '/?go=coach'); await page.waitForTimeout(300);
  await wheel(page, -500); expect((await read(page)).gone).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-quick]')!).transitionDuration.split(',').every(x => parseFloat(x) === 0) || getComputedStyle(document.querySelector('[data-quick]')!).transitionProperty === 'none')).toBe(true);
  await page.locator('#coach-in').click(); await page.waitForTimeout(300); expect((await read(page)).shown).toBe(true);
  await page.locator('#coach-in').blur(); await wheel(page, -300); expect((await read(page)).gone).toBe(true);
  // anderer Tab und zurück: unten, alles da
  await page.locator('.tabbar [data-tab="heute"]').click(); await page.waitForTimeout(300); await page.locator('.tabbar [data-tab="coach"]').click(); await page.waitForTimeout(500);
  expect((await read(page)).shown).toBe(true);
});

test('Coach: wenige Nachrichten (nichts zu scrollen) → Schnellantworten bleiben', async ({ page }) => {
  await seed(page, { extra: (d: any) => { d.coachMsgs = {}; } }); await open(page, '/?go=coach'); await wheel(page, 3000); expect((await read(page)).shown).toBe(true);
});

test('eine Nachricht pro Einheit: Bewertung mit „aktualisiert“, Neuigkeiten erst beim Antippen, keine zweite Karte', async ({ page }) => {
  const at = Date.now() - 3600000;
  await seed(page, { extra: (d: any) => { d.coachMsgs = {
    r: { id: 'msg-review-x1', at, date: TODAY, kind: 'session', from: 'coach', sport: 'swim', title: 'Bewertung: Schwimmen', text: 'Di 01.12.: 42 min, 1000 m.\n\n👍 Gut: gleichmäßig geschwommen und danach noch locker ausgeschwommen.', resultText: 'x', updated: at + 60000, refs: { sessionId: 'x1' } },
    n: { id: 'msg-swimrate-' + TODAY, at: at + 30000, date: TODAY, kind: 'adjust', from: 'coach', title: 'Schwimmen an dein Tempo angepasst', text: 'Du schwimmst etwa 2:39 min pro 100 m.', folded: 'msg-review-x1' } }; } });
  await open(page, '/?go=coach');
  const m = page.locator('.feed .msg[data-id="msg-review-x1"], .feed .msg', { hasText: '42 min, 1000 m' }).first();
  await expect(m).toBeVisible(); await expect(m.locator('[data-updated]')).toHaveText('aktualisiert'); await expect(page.locator('.feed')).not.toContainText('an dein Tempo angepasst'); await expect(m).not.toContainText(/Korrigiert|Neu bewertet/);
  await expect(m.locator('[data-msg-more] .mt')).toBeHidden(); await m.locator('[data-msg-more] summary').click(); await expect(m).toContainText('gleichmäßig geschwommen');
  expect(await squeezedText(page)).toEqual([]); expect(await narrowText(page)).toEqual([]);
});
