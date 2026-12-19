/* Auftrag 52, Teil 5: Anzeige-Prüfer für die Design-Angleichungen, auf den 6 Hauptbildschirmen (Heute, Plan, Einheit, Coach, Scores, Mehr),
   iPhone SE und iPhone 15 Pro, hell und dunkel. Prüft ganze Fehlerarten (docs/fehlerarten.md D1–D3), nicht nur die gefundenen Stellen:
   D1 sichtbarer Text unter 11 px (vorher „VON 100“ im Bereit-Ring mit 9 px),
   D2 Symbol mit 0 px Breite, das nur eine Lücke lässt (vorher Sport-Symbol im Kopf der Einheit),
   D3 Aufklapp-Zeile ohne Pfeil (vorher „Details“ im Scores-Fenster, eigenes <details> statt more()),
   D4 Tippfläche unter 44 × 44 px (Auftrag 53, AP; vorher 47 Stellen, z. B. „Ich bin krank“ 36 px, Anstrengung 1–10 27 px breit). */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open } from './helpers';
import { useNewLook } from './pruefer';

const SCREENS: [string, string, string?][] = [
  ['Heute', '/?go=heute'], ['Plan', '/?go=plan'], ['Einheit', '/?go=heute', '[data-act="sess-open"]'], ['Coach', '/?go=coach'],
  ['Scores', '/?go=fortschritt', '[data-act="score-open"]'], ['Mehr', '/?go=mehr']
];
const DEVICES: [string, number, number][] = [['iPhone SE', 375, 667], ['iPhone 15 Pro', 393, 852]];

async function designIssues(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const sh = document.getElementById('sheet');
    const root = sh && !sh.hidden ? document.getElementById('sheetPanel')! : document.getElementById('app')!;
    const name = (e: Element) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '');
    for (const e of root.querySelectorAll('*')) {
      const r = e.getBoundingClientRect(); if (!r.width && !r.height) continue;
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
      const txt = [...e.childNodes].filter(n => n.nodeType === 3).map(n => (n.textContent || '').trim()).join('');
      if (txt && r.width > 0 && parseFloat(cs.fontSize) < 10.9) out.push(`D1 ${parseFloat(cs.fontSize).toFixed(1)} px: ${name(e)} „${txt.slice(0, 30)}“`);
      if (e.matches('.ic') && e.querySelector('svg') && r.width < 4 && r.height > 0) out.push(`D2 Symbol ${Math.round(r.width)} px breit in ${name(e.parentElement!)}`);
      // D4 (Auftrag 53, AP): Tippfläche unter 44 × 44 px (Knöpfe, Schalter, Aufklapp-Zeilen; Links im Fließtext ausgenommen)
      if (e.matches('button, [data-act], summary, input[type=checkbox], input[type=radio], select') && !e.matches('.term') && !e.closest('p, .msg .body, li > span') && r.width > 0 && (r.height < 43.5 || r.width < 43.5))
        out.push(`D4 Tippfläche ${Math.round(r.width)}×${Math.round(r.height)} px: ${e.getAttribute('data-act') || name(e)} „${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 20)}“`);
    }
    for (const s of root.querySelectorAll('details > summary')) {
      const r = s.getBoundingClientRect(); if (!r.width) continue;
      const d = s.parentElement!;
      if (d.matches('.fold, .more') && !s.querySelector('.chev, svg')) out.push(`D3 Aufklapp-Zeile ohne Pfeil: „${(s.textContent || '').trim().slice(0, 30)}“`);
    }
    return [...new Set(out)];
  });
}

// Auftrag 55: Bisher und „B neu“ (A und C entfernt; Ersatz: auftrag55-design.spec.ts, A17 je Bildschirm)
for (const look of ['alt', 'b'] as const) for (const [dev, w, h] of DEVICES) for (const mode of ['light', 'dark'] as const) {
  test(`Design-Prüfer ${dev} ${mode === 'dark' ? 'dunkel' : 'hell'}${look !== 'alt' ? `, Entwurf ${look.toUpperCase()}` : ''}: keine Mini-Schrift, keine leeren Symbole, Aufklappen mit Pfeil, Tippflächen 44 px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ colorScheme: mode });
    await seed(page);
    if (look !== 'alt') await useNewLook(page, look);
    const found: string[] = [];
    for (const [nm, url, opener] of SCREENS) {
      await open(page, url);
      if (opener) { await page.locator(opener).first().click(); await expect(page.locator('#sheetPanel')).toBeVisible(); }
      // aufgeklappte Teile mitprüfen
      await page.evaluate(() => { const sh = document.getElementById('sheet'); const root = sh && !sh.hidden ? document.getElementById('sheetPanel')! : document.getElementById('app')!; root.querySelectorAll('details').forEach(d => { (d as HTMLDetailsElement).open = true; }); });
      for (const x of await designIssues(page)) found.push(`${nm}: ${x}`);
    }
    expect(found).toEqual([]);
  });
}

/* Gegenprobe: der Prüfer erkennt die drei Fehlerarten wirklich */
test('Design-Prüfer Gegenprobe: erkennt Mini-Schrift, leeres Symbol und Aufklappen ohne Pfeil', async ({ page }) => {
  await seed(page);
  await open(page, '/?go=mehr');
  await page.evaluate(() => {
    const app = document.getElementById('app')!;
    app.insertAdjacentHTML('beforeend', '<div style="font-size:9px">Mini</div><div style="display:flex;gap:8px"><span class="ic" style="width:0;overflow:hidden"><svg width="10" height="10"></svg></span><b>x</b></div><details class="more"><summary>Ohne Pfeil</summary><div>y</div></details><button data-act="x-klein" style="min-height:0;height:28px;width:28px;padding:0">k</button>');
  });
  const f = await designIssues(page);
  expect(f.some(x => x.startsWith('D1'))).toBe(true);
  expect(f.some(x => x.startsWith('D2'))).toBe(true);
  expect(f.some(x => x.startsWith('D3'))).toBe(true);
  expect(f.some(x => x.startsWith('D4') && x.includes('x-klein'))).toBe(true);
});
