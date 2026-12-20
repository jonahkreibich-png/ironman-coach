/* Auftrag 56: Durchgang durch alle Bildschirme – beide Designs („Bisher“, „B neu“), iPhone SE, 15 Pro und Pro Max, hell und dunkel,
   in drei Zuständen: wie geöffnet, alles aufgeklappt (Hinweise, Details) und mit langen Titeln. Je Bildschirm laufen alle Anzeige-Prüfer
   (docs/fehlerarten.md): ragt heraus, Überdeckung (Knöpfe und Text), Bausteine (A21 Symbol zu groß, A22 leer/unsichtbar, A23 Kennzahl),
   verdeckt (A16), getrennte Wörter (A18), zwei Pfeile (A19), Zahl/Einheit getrennt (A11), Felder versetzt und Beschriftung abgeschnitten (A17).
   Ohne Angaben: Demo-Nutzer mit allen Sportarten (läuft im Pflichtlauf). Mit A56_DATA=<datei mit { plan, state }> (z. B. Kopie der echten
   Daten, nie im Repository) und A56_OUT=<ordner>: dieselben Prüfungen mit diesen Daten, je Bildschirm ein ganzes Bild und bericht.json.
   Aufruf echte Daten: A56_DATA=scratch/a56/u1.json A56_OUT=docs/design/a56 A56_TODAY=2026-12-20 npx playwright test auftrag56-durchgang --project=webkit-iphone */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { seedAll, useNewLook, openAll, overflow, overlaps, textOverlaps, blockRules, covered, brokenWords, doubleMarker, brokenRanges, misalignedFields, cutCaptions, TABS, SUBS } from './pruefer';

const DATA = process.env.A56_DATA ? JSON.parse(fs.readFileSync(process.env.A56_DATA, 'utf8')) : null;
const OUT = process.env.A56_OUT || '';
const DAY = process.env.A56_TODAY || '';
const DEVICES = (DATA ? [['se', 375, 667], ['15pro', 393, 852], ['promax', 430, 932]] : [['se', 375, 667], ['promax', 430, 932]]) as [string, number, number][];
const LONG = ' mit Technik-Blöcken und lockerem Ausklang am Ende';
const app = async (page: Page) => { await expect(page.locator('#app')).not.toBeEmpty(); };
const go = async (p: Page, url: string) => { await p.goto(url); await app(p); await p.waitForTimeout(250); };
type Screen = [string, (p: Page) => Promise<boolean>];
const sheetOf = async (p: Page, tab: string, sel: string) => { await go(p, '/?go=' + tab); const el = p.locator(sel).first(); if (!(await el.count())) return false; await el.click(); await p.waitForTimeout(400); return true; };
const SCREENS: Screen[] = [
  ...TABS.map(t => [t, async (p: Page) => { await go(p, '/?go=' + t); return true; }] as Screen),
  ...SUBS.filter(s => s !== 'onboarding' && !/^\d/.test(s)).map(s => ['mehr-' + s, async (p: Page) => { await go(p, '/?go=' + s); return true; }] as Screen),
  ['einheit', p => sheetOf(p, 'heute', '#app [data-act="sess-open"]')],
  ['einheit-plan', p => sheetOf(p, 'plan', '#app [data-act="sess-open"]')],
  ['morgenwerte', p => sheetOf(p, 'heute', '[data-act="checkin-open"]')],
  ['trend', async p => { await go(p, '/?go=fortschritt'); await openAll(p); const el = p.locator('#app [data-act="trend-open"]').first(); if (!(await el.count())) return false; await el.click(); await p.waitForTimeout(400); return true; }],
  // Auftrag 56 (2): Detail-Blatt eines Trends mit mehreren Linien und eines Scores (Zeitraum, Kennzahlen, Diagramm, Was hilft)
  ['trend-linien', async p => { await go(p, '/?go=fortschritt'); await openAll(p); const el = p.locator('#app [data-act="trend-open"][data-id="load"]').first(); if (!(await el.count())) return false; await el.click(); await p.waitForTimeout(400); return true; }],
  ['score', async p => { await go(p, '/?go=fortschritt'); const el = p.locator('#app [data-act="score-open"]').first(); if (!(await el.count())) return false; await el.click(); await p.waitForTimeout(600); return true; }],
  ['bausteine', async p => { await p.goto('/?ds=1#/design');  // eigene Adresse: sonst bleibt ein offenes Blatt (nur der Hash ändert sich)
     await expect(p.locator('[data-ds-page]')).toBeVisible(); return true; }]
];

async function seedData(page: Page, look: string, long: boolean) {
  const plan = JSON.parse(JSON.stringify(DATA.plan));
  if (long) for (const w of plan.weeks || []) for (const d of w.days || []) for (const s of d.sessions || []) s.title = String(s.title || '') + LONG;
  if (DAY) { const off = new Date(`${DAY}T12:00:00Z`).toLocaleString('en', { timeZone: 'Europe/Berlin', timeZoneName: 'shortOffset' }).match(/GMT([+-]\d+)/)?.[1] || '+1'; await page.clock.setFixedTime(new Date(`${DAY}T07:30:00${off.startsWith('-') ? '-' : '+'}${String(Math.abs(+off)).padStart(2, '0')}:00`)); }
  await page.addInitScript(([p, s, L]) => {
    if (sessionStorage.getItem('__a56')) return;
    localStorage.clear(); localStorage.setItem('ec_plan', p); localStorage.setItem('ec_state_v2', s);
    localStorage.setItem('ec_ui', JSON.stringify({ seenRelease: '9.9.9', look: L })); sessionStorage.setItem('__a56', '1');
  }, [JSON.stringify(plan), JSON.stringify(DATA.state), look]);
}

for (const look of ['alt', 'b']) for (const [dev, w, h] of DEVICES) for (const dark of [false, true]) for (const state of ['zu', 'offen', 'lang'] as const) {
  test(`Durchgang ${look === 'b' ? 'B neu' : 'Bisher'}, ${dev}, ${dark ? 'dunkel' : 'hell'}, ${state === 'zu' ? 'wie geöffnet' : state === 'offen' ? 'alles aufgeklappt' : 'lange Titel'}: alle Bildschirme`, { tag: '@nur-webkit' }, async ({ page }) => {
    test.setTimeout(DATA ? 1800000 : 600000);
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    const found: string[] = []; const report: Record<string, string[]> = {};
    {
      if (DATA) await seedData(page, look, state === 'lang');
      else { await seedAll(page, state === 'lang' ? (d: any) => { for (const wk of d.plan.weeks) for (const dd of wk.days) for (const s of dd.sessions) s.title = String(s.title) + LONG; } : undefined); if (look === 'b') await useNewLook(page); }
      for (const [name, open] of SCREENS) {
        if (state === 'lang' && !['heute', 'plan', 'einheit', 'einheit-plan', 'coach'].includes(name)) continue;
        if (!(await open(page))) continue;
        if (state !== 'zu') await openAll(page);
        await page.waitForTimeout(150);
        const at = `${name} (${state})`;
        const main = (await page.locator('#sheet').isHidden()) && (await page.locator('#sub').isHidden());
        const f = [...await overflow(page), ...await overlaps(page), ...await textOverlaps(page), ...await blockRules(page), ...(main ? await covered(page) : []),
          ...await brokenWords(page), ...await doubleMarker(page), ...await brokenRanges(page), ...await misalignedFields(page), ...await cutCaptions(page)];
        for (const x of f) found.push(`${at}: ${x}`);
        if (OUT) {
          const file = `${look}-${name}-${state}-${dev}-${dark ? 'dunkel' : 'hell'}.png`;
          fs.mkdirSync(path.join(OUT, 'bilder'), { recursive: true });
          const H = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, innerHeight)); // sehr lange Seiten (Lexikon): die ersten 9000 px
          await page.screenshot({ path: path.join(OUT, 'bilder', file), fullPage: true, clip: { x: 0, y: 0, width: w, height: Math.min(H, 9000) } });
          report[file] = f;
        }
      }
    }
    if (OUT) { const rf = path.join(OUT, `bericht-${look}-${dev}-${dark ? 'dunkel' : 'hell'}-${state}.json`); fs.writeFileSync(rf, JSON.stringify(report, null, 1)); }
    expect([...new Set(found)].slice(0, 40)).toEqual([]);
  });
}
