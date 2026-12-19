/* Auftrag 54 (6): Design Runde 2 – Prüfer für die Entwürfe A „Ruhig“, B „Sportlich“, C „Kompakt“ (und Bisher, wo es um Inhalte geht),
   iPhone SE (375 × 667) und iPhone 15 Pro (393 × 852), hell und dunkel, in WebKit:
   - Heute: Bereitschaft groß oben (Ring ≥ 88 px über der Einheit), die Zahl nicht noch einmal im Text, Titel ohne Wortbruch
   - Plan: „3 von 7“ statt „3/7“, Stunden der Woche nur einmal (Kopf), nicht noch im Dashboard
   - Scores: höchstens 3 Achsenwerte, kein „unbekannt –“, kein „Antippen zeigt …“, keine „Pkt.“
   - Einheit: Kopf „Geplant … m“ = Summe des Ablaufs (Fehlerart W6 für den Plan)
   - überall: nichts ragt heraus, nichts gequetscht oder überdeckt, Texte (BAD_TEXT), Fachwörter (auch „CTL 29 / 95“, „Belastung 0,74“) */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, squeezedText, TODAY } from './helpers';
import { overflow, overlaps, badText, screenText, jargon, useNewLook, brokenRanges } from './pruefer';

const DEVICES = [['SE', 375, 667], ['15 Pro', 393, 852]] as const;

/** Wörter, die mitten im Wort umbrechen (Silbentrennung oder Zeichenbruch) */
async function brokenWords(page: Page, sel: string): Promise<string[]> {
  return page.evaluate((s) => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll(s)) as HTMLElement[]) {
      if (!el.offsetParent) continue;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const txt = n.textContent || ''; const re = /\S{4,}/g; let m: RegExpExecArray | null;
        while ((m = re.exec(txt))) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); const tops = new Set(Array.from(r.getClientRects()).map(x => Math.round(x.top))); if (tops.size > 1) out.push(`„${m[0]}“ bricht um`); }
      }
    }
    return out;
  }, sel);
}
const hoursIn = (t: string) => (t.match(/\b\d+,\d h\b|\b\d+ h \d+ min\b/g) || []).length;

// Auftrag 55: nur noch „B neu“ (Jonahs Wahl); die Entwürfe A und C sind entfernt, ihre Prüfungen ersetzt durch auftrag55-design.spec.ts (A17, je Bildschirm)
for (const look of ['b'] as const) for (const [dev, w, h] of DEVICES) for (const dark of [false, true]) {
  test(`Auftrag 54 Entwurf ${look.toUpperCase()} neu, iPhone ${dev}, ${dark ? 'dunkel' : 'hell'}: Ring oben, Titel, Plan-Kopf, Achsen, Summen`, { tag: '@nur-webkit' }, async ({ page }) => {
    test.setTimeout(240000);
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    await seed(page);
    await useNewLook(page, look);
    const found: string[] = [];
    const general = async (at: string) => {
      for (const x of [...await overflow(page), ...await squeezedText(page), ...await overlaps(page), ...await brokenRanges(page)]) found.push(`${at}: ${x}`);
      const text = await screenText(page);
      for (const x of [...badText(text), ...await jargon(page, at)]) found.push(`${at}: ${x}`);
      if (/Antippen zeigt|unbekannt\s*–|\d+ Pkt\./.test(text)) found.push(`${at}: alter Text („Antippen zeigt …“, „unbekannt –“ oder „Pkt.“)`);
      return text;
    };
    // Heute
    await page.goto('/?go=heute'); await expect(page.locator('#app')).not.toBeEmpty();
    await expect(page.locator('html')).toHaveAttribute('data-variant', look);
    const ring = page.locator('[data-ampel-top] .ring').first();
    await expect(ring).toBeVisible();
    const rb = (await ring.boundingBox())!; if (rb.width < 88) found.push(`Heute: Ring nur ${Math.round(rb.width)} px`);
    const hero = page.locator('[data-sess-card]').first();
    if (await hero.count()) { const hb = (await hero.boundingBox())!; if (hb.y < rb.y) found.push('Heute: Ring nicht über der Einheit'); }
    const score = ((await ring.locator('.rv b').textContent()) || '').trim();
    const line = (await page.locator('[data-ampel-top] .k-line').textContent()) || '';
    if (/^\d+$/.test(score) && new RegExp(`\\b${score}\\s*/\\s*100`).test(line)) found.push(`Heute: Zahl ${score} steht noch einmal im Text`);
    for (const x of await brokenWords(page, '[data-sess-card] .k-title, .lt')) found.push(`Heute: ${x}`);
    await general('heute');
    // Plan
    await page.goto('/?go=plan'); await expect(page.locator('#app')).not.toBeEmpty();
    const wk = (await page.locator('[data-week-count]').first().innerText()).replace(/\s+/g, ' ');
    if (!/\d+ von \d+/.test(wk)) found.push(`Plan: Wochenkopf „${wk}“ statt „x von y“`);
    const sumTxt = (await page.locator('.wk-sum').first().innerText()) + '\n' + ((await page.locator('.plan-dashboard').first().innerText().catch(() => '')) || '');
    // dieselbe Stundenzahl der Woche (z. B. „5,9 h“ oder „5 h 53 min“) nur einmal
    const hv = /(\d+),(\d) h/.exec(wk); const n = hv ? sumTxt.split(hv[0]).length - 1 + hoursIn(sumTxt.replace(/\b\d+,\d h\b/g, '').split('\n').filter(l => /geplant|Aktiv/i.test(l)).join('\n')) : 0;
    if (n > 1) found.push(`Plan: Stunden der Woche ${n}× statt einmal`);
    await general('plan');
    // Einheit (Schwimmen mit Ablauf): Kopf = Summe
    const swim = page.locator('[data-act="sess-open"]').filter({ hasText: /Schwimm/ }).first();
    const any = (await swim.count()) ? swim : page.locator('[data-act="sess-open"]').first();
    if (await any.count()) {
      await any.click(); await expect(page.locator('#sheetPanel')).toBeVisible();
      for (const x of await brokenWords(page, '#sheetPanel .sheet-h h2')) found.push(`Einheit: ${x}`);
      const st = await screenText(page);
      const head = /Geplant:\s*[^\n]*?([\d.]+) m\b/.exec(st); const sum = /Summe:\s*(?:ca\. )?([\d.]+) m\b/.exec(st);
      if (head && sum && head[1] !== sum[1]) found.push(`Einheit: Kopf ${head[1]} m, Summe ${sum[1]} m`);
      await general('einheit');
      await page.keyboard.press('Escape');
    }
    // Einheit mit Puls-Bereich im großen Kopf (Fehlerart A11: „137-“ / „150 bpm“)
    const hr = page.locator('[data-act="sess-open"]').filter({ hasText: /bpm/ }).first();
    if (await hr.count()) {
      await expect(page.locator('#sheet')).toBeHidden();
      await hr.click(); await expect(page.locator('#sheetPanel')).toBeVisible();
      await general('einheit-puls');
      await page.keyboard.press('Escape');
    }
    // Fortschritt und Score
    await page.goto('/?go=fortschritt'); await expect(page.locator('#app')).not.toBeEmpty();
    await general('fortschritt');
    const so = page.locator('[data-act="score-open"]').first();
    if (await so.count()) {
      await so.click(); await expect(page.locator('#sheetPanel')).toBeVisible();
      const ticks = await page.locator('#sheetPanel svg').evaluateAll(svgs => svgs.map(s => s.querySelectorAll('text[text-anchor="end"]').length));
      ticks.forEach((n, i) => { if (n > 3) found.push(`Score-Diagramm ${i + 1}: ${n} Achsenwerte`); });
      await general('score');
      await page.keyboard.press('Escape');
    }
    // Coach
    await page.goto('/?go=coach'); await expect(page.locator('#app')).not.toBeEmpty();
    await general('coach');
    expect([...new Set(found)]).toEqual([]);
  });
}

// Inhalte gelten auch für „Bisher“: Fachwörter im Fortschritt-Kopf, höchstens 3 Achsenwerte
test('Auftrag 54 Bisher: Fortschritt ohne „CTL 29 / 95“, Score-Diagramm mit höchstens 3 Achsenwerten', { tag: '@nur-webkit' }, async ({ page }) => {
  await seed(page);
  await page.goto('/?go=fortschritt'); await expect(page.locator('#app')).not.toBeEmpty();
  expect(await jargon(page, 'fortschritt')).toEqual([]);
  const so = page.locator('[data-act="score-open"]').first();
  if (await so.count()) { await so.click(); const ticks = await page.locator('#sheetPanel svg').evaluateAll(svgs => svgs.map(s => s.querySelectorAll('text[text-anchor="end"]').length)); expect(ticks.every(n => n <= 3)).toBe(true); }
  void TODAY;
});
