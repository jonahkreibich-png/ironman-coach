/* Auftrag 55: Design-System „B neu“ (docs/design/system.md) – Prüfer für ganze Fehlerarten (docs/fehlerarten.md):
   A17 Regeln des Design-Systems auf jedem Hauptbildschirm (Schriftgrößen, Abstände, Ecken, keine Rahmen, Kontrast, Tippflächen, Titel einzeilig),
       iPhone SE und iPhone 15 Pro, hell und dunkel, in WebKit; mit Gegenprobe (der Prüfer findet jede Regelverletzung)
   A16 Coach öffnet mit der ersten neuen Nachricht unter dem Kopf (alle Varianten); großer Titel wandert beim Scrollen in den Kopf
   Dazu die neuen Teile: Baukasten #/design (hell und dunkel), Heute (Ring, Einheit groß, „Eintragen“, „Etwas nicht okay?“, ein Hinweis-Banner),
   Einheit (große Zahlen vorher, Geplant und Gemacht nebeneinander, jede Zahl einmal). */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { TODAY, narrowText, squeezedText } from './helpers';
import { seedAll, useNewLook, designRules, coachAnchor, covered, openAll, brokenWords, doubleMarker, brokenRanges, misalignedFields, cutCaptions, screenText, badText } from './pruefer';

const DEVICES = [['SE', 375, 667], ['15 Pro', 393, 852]] as const;
const app = async (page: Page) => { await expect(page.locator('#app')).not.toBeEmpty(); };
const SCREENS: [string, (page: Page) => Promise<void>][] = [
  ['Heute', async p => { await p.goto('/?go=heute'); await app(p); }],
  ['Plan', async p => { await p.goto('/?go=plan'); await app(p); }],
  ['Einheit', async p => { await p.goto('/?go=heute'); await app(p); await p.locator('[data-act="sess-open"]').first().click(); await expect(p.locator('#sheetPanel [data-kopf]')).toBeVisible(); }],
  ['Einheit gemacht', async p => { await p.goto('/?go=heute'); await app(p); await p.locator('[data-act="sess-open"][data-sid="w4-ou"]').first().click(); await expect(p.locator('#sheetPanel [data-kopf]')).toBeVisible(); }],
  // ausgefallen: zwei Knöpfe nebeneinander („Erledigt“ / „Doch nicht ausgefallen“) – dort brach „Erledigt“ mitten im Wort (A18)
  ['Einheit ausgefallen', async p => { await p.goto('/?go=heute'); await app(p); await p.locator('[data-act="sess-open"][data-sid="f-run"]').first().click(); await p.locator('#sheetPanel [data-act="sess-skip"]').click(); await expect(p.locator('#sheetPanel [data-act="sess-skip"]')).toHaveAttribute('aria-pressed', 'true'); }],
  ['Fortschritt', async p => { await p.goto('/?go=fortschritt'); await app(p); }],
  ['Trends', async p => { await p.goto('/?go=fortschritt'); await app(p); await openAll(p); await p.locator('details[data-fold="trends"]').scrollIntoViewIfNeeded(); }],
  ['Coach', async p => { await p.goto('/?go=coach'); await app(p); }],
  ['Mehr', async p => { await p.goto('/?go=mehr'); await app(p); }],
  ['Blatt Morgenwerte', async p => { await p.goto('/?go=heute'); await app(p); await p.locator('.top [data-act="checkin-open"]').click(); await expect(p.locator('#sheetPanel #ck-hrv')).toBeVisible(); }],
  ['Bausteine', async p => { await p.goto('/#/design'); await expect(p.locator('[data-ds-page]')).toBeVisible(); }]
];

for (const [scr, open] of SCREENS) for (const [dev, w, h] of DEVICES) for (const dark of [false, true]) {
  test(`A17 Design-Regeln B neu: ${scr}, iPhone ${dev}, ${dark ? 'dunkel' : 'hell'}`, { tag: '@nur-webkit' }, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    await seedAll(page); await useNewLook(page);
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('data-look', 'neu');
    const found = [...await designRules(page), ...await covered(page), ...await brokenWords(page), ...await doubleMarker(page), ...await misalignedFields(page), ...await cutCaptions(page)];
    expect(found).toEqual([]);
  });
}

test('A18 Gegenprobe: der Prüfer findet ein mitten im Wort getrenntes Wort, aber keine Silbentrennung mit Strich', async ({ page }) => {
  await seedAll(page); await page.goto('/?go=heute'); await app(page);
  await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<button class="btn" style="display:block;width:40px;padding:0;overflow-wrap:anywhere;white-space:normal">Erledigt</button><p lang="de" style="width:90px;hyphens:auto;-webkit-hyphens:auto">Trainingsdashboard</p>'; document.getElementById('app')!.prepend(d); });
  const found = (await brokenWords(page)).join('\n');
  expect(found).toMatch(/Wort getrennt: „Erledigt“/);
  expect(found).not.toMatch(/Trainingsdashboard/);
});

test('A19 Gegenprobe: der Prüfer findet eine Aufklapp-Zeile mit Browser-Pfeil und eigenem Pfeil, aber nicht die ohne Browser-Pfeil', async ({ page }) => {
  await seedAll(page); await page.goto('/?go=heute'); await app(page);
  await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<details class="probe-a"><summary>Mit zwei Pfeilen<span class="chev">v</span></summary><p>x</p></details><details class="more probe-b"><summary>Nur eigener Pfeil<span class="chev">v</span></summary><p>x</p></details><style>.probe-c > summary::before, .probe-d > summary::before { content: "+ "; } .probe-c > summary { list-style: none; } .probe-c > summary::-webkit-details-marker { display: none; }</style><details class="probe-c"><summary>Mit Vorsatz<span class="chev">v</span></summary><p>x</p></details><details class="probe-d"><summary>Vorsatz und Browser-Pfeil<span class="chev">v</span></summary><p>x</p></details>'; document.getElementById('app')!.prepend(d); });
  const found = (await doubleMarker(page)).join('\n');
  expect(found).toMatch(/Zwei Pfeile: probe-a/);
  expect(found).not.toMatch(/probe-b/);
  // Auftrag 57 (Fehlerart T33): ein eigener Vorsatz (::before) ist kein Browser-Pfeil, mit Browser-Pfeil bleibt er ein Befund
  expect(found).not.toMatch(/probe-c/);
  expect(found).toMatch(/Zwei Pfeile: probe-d/);
});

test('A2 Gegenprobe (Auftrag 57, Fehlerart T33): die Einheit im Feld ist keine leere Einheit, eine Einheit allein im Text schon', async ({ page }) => {
  await seedAll(page); await page.goto('/?go=heute'); await app(page);
  await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<div class="fld"><label for="probe-km">Strecke</label><span class="inp-u"><span class="u" aria-hidden="true">km</span><input class="inp" id="probe-km"></span></div><p>bpm</p>'; document.getElementById('app')!.prepend(d); });
  const found = badText(await screenText(page)).join('\n');
  expect(found).not.toMatch(/„km“/);
  expect(found).toMatch(/leere Einheit: „bpm“/);
});

test('A11 Gegenprobe (Auftrag 55): der Prüfer findet eine Zahl, die von ihrer Einheit getrennt ist, aber nicht die zusammengehaltene', async ({ page }) => {
  await seedAll(page); await page.goto('/?go=heute'); await app(page);
  await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<p style="font:16px monospace;width:10ch;hyphens:none">abcdef 67 ms</p><p style="font:16px monospace;width:10ch;hyphens:none">abcdef <span class="nr">68 ms</span></p>'; document.getElementById('app')!.prepend(d); });
  const found = (await brokenRanges(page)).join('\n');
  expect(found).toMatch(/„67 ms“ bricht um/);
  expect(found).not.toMatch(/68 ms/);
});

test('A11 Gegenprobe (Auftrag 56): ein Wert allein in zu schmaler Spalte („26 von / 100“) wird gefunden, derselbe Wert in breiter Spalte nicht', async ({ page }) => {
  await seedAll(page); await page.goto('/?go=heute'); await app(page);
  await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<div style="font:16px monospace;width:7ch"><b>26 von 100</b></div><div style="font:16px monospace;width:14ch"><b>27 von 100</b></div><div style="font:16px monospace;width:7ch"><b>52 Schläge/min</b></div>'; document.getElementById('app')!.prepend(d); });
  const found = (await brokenRanges(page)).join('\n');
  expect(found).toMatch(/„26 von 100“ bricht um/);
  expect(found).toMatch(/„52 Schläge\/min“ bricht um/);
  expect(found).not.toMatch(/27 von 100/);
});

test('Gegenprobe (Auftrag 55): schmaler Text mit Zahl und Einheit wird gefunden, ein Satz aus Text und .nr-Hüllen nicht stückweise, gleiche Raster-Spalten nicht', async ({ page }) => {
  await seedAll(page); await page.goto('/?go=heute'); await app(page);
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.innerHTML = '<div style="white-space:pre-line;width:300px">So 22.11.: <span class="nr">83 min</span>, <span class="nr">11 km</span>,\nPuls 141\nok\nmüde\nleicht</div>'
      + '<div style="width:40px">Lauf <span class="nr">10 km</span> locker im Grundbereich</div>'
      + '<div class="card"><div style="display:grid;grid-template-columns:1fr 1fr"><div>Gleiche Spalte mit <span class="nr">12:41 h</span>, wenn du den Plan durchziehst</div><div>rechts</div></div></div>'
      + '<div class="card"><div style="display:grid;grid-template-columns:1fr 4fr"><div>Gequetschte Spalte mit <span class="nr">12 km</span> und noch mehr Text</div><div>rechts</div></div></div>';
    document.querySelector('main')!.prepend(d);
  });
  const narrow = (await narrowText(page)).join('\n');
  expect(narrow).toMatch(/„Lauf 10 km locker/);
  expect(narrow).not.toMatch(/So 22\.11\./);
  const squeezed = (await squeezedText(page)).join('\n');
  expect(squeezed).toMatch(/Gequetschte Spalte/);
  expect(squeezed).not.toMatch(/Gleiche Spalte/);
});

test('A17 Gegenprobe Felder: der Prüfer findet zwei Felder einer Zeile auf verschiedener Höhe', async ({ page }) => {
  // Auftrag 56: ohne eigenes display:flex richtet die App-Regel (.fgrid > .fld als Subgrid) die Probe selbst aus – dann gäbe es nichts zu finden
  await seedAll(page); await page.goto('/?go=heute'); await app(page);
  await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<div class="fgrid" style="display:grid;grid-template-columns:1fr 1fr;align-items:start"><div class="fld" style="display:flex;flex-direction:column"><label>Eine sehr lange Beschriftung über zwei Zeilen hinweg</label><input></div><div class="fld" style="display:flex;flex-direction:column"><label>Kurz</label><input></div></div><div class="fgrid" style="display:grid;grid-template-columns:1fr 1fr"><div class="fld"><label>Links</label><input></div><div class="fld"><label>Rechts</label><input></div></div>'; document.getElementById('app')!.prepend(d); });
  const found = (await misalignedFields(page)).join('\n');
  expect(found).toMatch(/Felder nicht auf einer Linie: „Eine sehr lange/);
  expect(found).not.toMatch(/Links/);
});

test('A17 Gegenprobe Beschriftung: der Prüfer findet ein abgeschnittenes Ring-Etikett', async ({ page }) => {
  await seedAll(page); await useNewLook(page); await page.goto('/?go=heute'); await app(page);
  await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<div class="ring"><div class="rv"><div><b>78</b><span style="display:block;max-width:40px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Bereitschaft</span></div></div></div><div class="ring"><div class="rv"><div><b>7</b><span>von 9</span></div></div></div>'; document.getElementById('app')!.prepend(d); });
  const found = (await cutCaptions(page)).join('\n');
  expect(found).toMatch(/abgeschnitten: „Bereitschaft“/);
  expect(found).not.toMatch(/von 9/);
});

test('A17 Gegenprobe: der Prüfer findet Schrift, Abstand, Ecke, Rahmen, Kontrast, Tippfläche und umbrechenden Titel', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await seedAll(page); await useNewLook(page);
  await page.goto('/?go=heute'); await app(page);
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.innerHTML = `<div class="card" id="bad" style="padding:6px;border:1px solid #888;border-radius:10px"><span style="font-size:14px">klein</span><span style="color:#ccc;background:#fff">blass</span><button data-act="x" style="height:30px;width:120px">kurz</button><div class="k-title" style="white-space:normal;width:60px">Ein sehr langer Titel bricht um</div></div>`;
    document.getElementById('app')!.prepend(d);
  });
  const found = (await designRules(page)).join('\n');
  for (const re of [/Schriftgröße 14/, /Abstand innen 6/, /Ecke 10/, /Rahmen/, /Kontrast/, /Tippfläche 120 × 30/, /Titel (umbricht|abgeschnitten)/]) expect(found).toMatch(re);
});

for (const look of ['alt', 'b'] as const) test(`A16 Coach (${look === 'alt' ? 'Bisher' : 'B neu'}): die erste neue Nachricht beginnt beim Öffnen unter dem Kopf`, async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  // 14 Nachrichten (mehr als ein Bildschirm), die letzten 3 ungelesen: der Coach öffnet an der ersten ungelesenen
  await seedAll(page, d => { const now = Date.now(); d.coachMsgs = Object.fromEntries(Array.from({ length: 14 }, (_, i) => { const id = 'msg-a55-' + i;
    return [id, { id, at: now - (14 - i) * 3600e3, date: TODAY, kind: i % 3 ? 'info' : 'adjust', from: 'coach', title: 'Hinweis ' + (i + 1), text: 'Kurzer Text zur Woche. Zweiter Satz mit etwas mehr Inhalt, damit die Karte zwei Zeilen hat.', unread: i >= 11 }]; })); });
  if (look === 'b') await useNewLook(page);
  await page.goto('/?go=heute'); await app(page);
  await page.locator('.tabbar [data-tab="coach"]').click();
  await expect(page.locator('.feed [data-msg]').first()).toBeVisible();
  await page.waitForTimeout(300);
  expect(await coachAnchor(page)).toEqual([]);
});

test('Großer Titel: steht oben auf der Seite und wandert beim Scrollen klein in den Kopf', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await seedAll(page); await useNewLook(page);
  await page.goto('/?go=plan'); await app(page);
  await expect(page.locator('[data-lt] .lt')).toHaveText('Plan');
  await expect(page.locator('html')).not.toHaveAttribute('data-scrolled', /.*/);
  expect(await page.locator('.top-title').evaluate(e => +getComputedStyle(e).opacity)).toBeLessThan(0.1);
  await page.evaluate(() => window.scrollTo(0, 400)); await page.waitForTimeout(400);
  await expect(page.locator('html')).toHaveAttribute('data-scrolled', '');
  expect(await page.locator('.top-title').evaluate(e => +getComputedStyle(e).opacity)).toBeGreaterThan(0.9);
  // Heute: Datum klein über dem Titel, nicht noch einmal im Inhalt
  await page.goto('/?go=heute'); await app(page);
  const [y, m, d] = TODAY.split('-');
  await expect(page.locator('[data-lt] .lt-sub')).toContainText(`${d}.${m}.`);
  expect(await page.locator('#app').innerText()).not.toMatch(new RegExp(`${d}\\.${m}\\.${y}`));
});

test('Baukasten #/design: jeder Baustein hell und dunkel', async ({ page }) => {
  await seedAll(page); await useNewLook(page);
  await page.goto('/#/design');
  await expect(page.locator('[data-ds-page]')).toBeVisible();
  const parts = ['Karte', 'Kennzahl', 'Ring', 'Balken', 'Mini-Diagramm', 'Großes Diagramm', 'Listenzeile', 'Sport-Kachel', 'Knopf', 'Chip', 'Umschalter', 'Blatt', 'Hinweis-Banner', 'Leerzustand', 'Lade-Platzhalter'];
  for (const th of ['light', 'dark']) for (const p of parts) await expect(page.locator(`[data-ds-panel="${th}"] [data-ds-part="${p}"]`)).toHaveCount(1);
  const bg = (th: string) => page.locator(`[data-ds-panel="${th}"]`).evaluate(e => getComputedStyle(e).backgroundColor);
  expect(await bg('light')).not.toBe(await bg('dark'));
  // Blatt: Griff, Titel, Beschriftung über dem Feld, Hauptknopf
  await page.locator('[data-ds-panel="light"] [data-act="ds-sheet"]').click();
  await expect(page.locator('#sheetPanel .sheet-grip')).toBeVisible();
  // beide im selben Augenblick messen (das Blatt federt noch herein)
  const [labBottom, inpTop] = await page.evaluate(() => [document.querySelector('#sheetPanel label[for="ds-f1"]')!.getBoundingClientRect().bottom, document.querySelector('#sheetPanel #ds-f1')!.getBoundingClientRect().top]);
  expect(labBottom).toBeLessThanOrEqual(inpTop + 1);
  // auch über Mehr erreichbar
  await page.goto('/?go=mehr'); await app(page);
  await expect(page.locator('[data-act="go-sub"][data-sub="design"]')).toBeVisible();
});

test('Heute B neu: Ring groß oben, Einheit als Karte mit höchstens 3 Kennzahlen, „Eintragen“ hakt ab und bleibt nach dem Neuladen', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await seedAll(page); await useNewLook(page);
  await page.goto('/?go=heute'); await app(page);
  const ring = await page.locator('[data-ampel-top] .ring').boundingBox(); expect(ring!.width).toBeGreaterThanOrEqual(120);
  const card = page.locator('[data-sess-card="iv-bike"]');
  await expect(card.locator('[data-metric]')).toHaveCount(3);
  await expect(card.locator('.k-title')).toHaveText(/Rad/);
  const first = await page.locator('[data-sess-card]').first().boundingBox();
  expect(ring!.y).toBeLessThan(first!.y);
  await card.locator('[data-act="sess-toggle"]').click();
  // Auftrag 57 (7): erledigt – Häkchen am Sport, kein „Erledigt“-Knopf mehr, Gemachtes als Kennzahlen
  await expect(card.locator('[data-done-mark]')).toBeVisible(); await expect(card.locator('[data-act="sess-toggle"]')).toHaveCount(0);
  await page.reload(); await app(page);
  await expect(page.locator('[data-sess-card="iv-bike"] [data-done-mark]')).toBeVisible();
  await expect(page.locator('[data-sess-card="iv-bike"] [data-act="sess-toggle"]')).toHaveCount(0);
  await expect(page.locator('[data-sess-card="iv-bike"] [data-done-line]')).toBeVisible();
});

test('Heute B neu: „Etwas nicht okay?“ führt zu krank, Schmerzen und Morgenwerten (dieselben Abläufe wie bisher)', async ({ page }) => {
  await seedAll(page); await useNewLook(page);
  await page.goto('/?go=heute'); await app(page);
  await expect(page.locator('[data-health]')).toHaveCount(0);
  await page.locator('[data-act="not-ok"]').click();
  await expect(page.locator('#sheetPanel [data-act="notok-pick"]')).toHaveCount(3);
  await page.locator('#sheetPanel [data-to="ill-start"]').click();
  await expect(page.locator('#sheet')).toBeHidden();
  await expect(page.locator('[data-act="ill-end"]')).toBeVisible();
});

test('Heute B neu: alle Hinweis-Karten stehen nur im einen Banner (aufklappbar, Knöpfe bleiben)', async ({ page }) => {
  await seedAll(page, (d: any) => { d.settings = { ...(d.settings || {}), shoe: { name: 'Testschuh', km: 900, since: '2025-01-01' } }; });
  await useNewLook(page);
  await page.goto('/?go=heute'); await app(page);
  const SEL = '[data-conn-issue], [data-week-ask], [data-skip-ask], [data-break-ask], [data-time-ask], [data-doubt], [data-notify-offer], [data-care-hints], [data-ergaenzen], [data-goal-offer], [data-test-fix], [data-weather]';
  const outside = await page.locator(`#app :is(${SEL})`).evaluateAll(l => l.filter(e => !e.closest('[data-more-hints]')).length);
  expect(outside).toBe(0);
  const n = await page.locator(`[data-more-hints] :is(${SEL})`).count();
  if (n) { await expect(page.locator('[data-more-hints] > summary.banner')).toHaveCount(1); await page.locator('[data-more-hints] > summary').click(); await expect(page.locator(`[data-more-hints] :is(${SEL})`).first()).toBeVisible(); }
});

test('Einheit B neu: vorher große Zahlen, nachher Geplant und Gemacht nebeneinander, jede Zahl einmal', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await seedAll(page); await useNewLook(page);
  await page.goto('/?go=heute'); await app(page);
  await page.locator('[data-sess-card="iv-bike"] [data-act="sess-open"]').click();
  await expect(page.locator('#sheetPanel [data-kopf] [data-metric]')).toHaveCount(3);
  await expect(page.locator('#sheetPanel [data-kopf] [data-metric]').first()).toContainText('45');
  await page.keyboard.press('Escape');
  await page.locator('[data-sess-card="w4-ou"] [data-act="sess-open"]').click();
  const vs = page.locator('#sheetPanel [data-vs]');
  await expect(vs).toBeVisible();
  await expect(vs.locator('[data-vs-plan]').first()).toHaveText(/60 min|1 h/);
  await expect(vs.locator('[data-vs-done]').first()).toContainText('40');
  const kopf = await page.locator('#sheetPanel [data-kopf]').innerText();
  expect(kopf.match(/\b40\b/g) || []).toHaveLength(1);
});
