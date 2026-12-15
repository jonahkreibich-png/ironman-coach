// Auftrag 53, Punkt 3: Vorher/Nachher des Design-Vorschlags. Gleiche Demo-Daten und Bildschirme wie Auftrag 52 (6 Hauptbildschirme,
// iPhone SE 375×667 und iPhone 15 Pro 393×852, hell und dunkel). „vorher“ = bisheriges Design, „nachher“ = neues Design (look=neu).
// Dazu eine Vergleichsdatei mit den 6 wichtigsten Bildern nebeneinander (vergleich.png) und die Design-Messung je Bildschirm.
// Voraussetzung: npm run build und ein laufender Test-Server (node scripts/test-server.mjs 4180).
// Aufruf: node scripts/design-a53.mjs docs/design/a53
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { makeDemo } from '../fixtures/demo.mjs';

const root = process.argv[2] || 'docs/design/a53';
const BASE = 'http://localhost:4180';
const TODAY = '2026-10-14';
const demo = makeDemo(TODAY);
const plan = demo.plan; const state = { ...demo }; delete state.plan;

const DEVICES = [['se', 375, 667], ['15pro', 393, 852]];
const SCREENS = [
  ['heute', '/?go=heute'], ['plan', '/?go=plan'], ['einheit', '/?go=heute', '[data-act="sess-open"]'], ['coach', '/?go=coach'],
  ['scores', '/?go=fortschritt', '[data-act="score-open"]'], ['mehr', '/?go=mehr']
];

/* Messung im Browser: was auf dem sichtbaren Bildschirm uneinheitlich ist */
function measure() {
  const sh = document.getElementById('sheet'); const root = sh && !sh.hidden ? document.getElementById('sheetPanel') : document.getElementById('app');
  const els = [...root.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  const fonts = {}, radii = {}, pads = {}, small = [], cut = [];
  for (const e of els) {
    const cs = getComputedStyle(e);
    const hasText = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (hasText) fonts[cs.fontSize] = (fonts[cs.fontSize] || 0) + 1;
    if (e.matches('.card, .btn, button, .pill, .banner, .li, input, select, textarea, details.more')) {
      const r = cs.borderTopLeftRadius; if (r !== '0px') radii[r] = (radii[r] || 0) + 1;
    }
    if (e.matches('.card')) pads[cs.paddingTop + ' ' + cs.paddingLeft] = (pads[cs.paddingTop + ' ' + cs.paddingLeft] || 0) + 1;
    if (e.matches('button, a[href], [data-act], summary, input[type=checkbox], input[type=radio]')) {
      const r = e.getBoundingClientRect();
      if (r.height < 32 || r.width < 32) small.push(((e.getAttribute('data-act') || e.tagName.toLowerCase()) + ' ' + Math.round(r.width) + '×' + Math.round(r.height)));
    }
    if (hasText && cs.overflow === 'hidden' && e.scrollWidth > e.clientWidth + 1 && cs.textOverflow !== 'ellipsis') cut.push((e.className || e.tagName) + ': ' + e.textContent.trim().slice(0, 40));
  }
  return { fonts, radii, cardPadding: pads, smallTargets: [...new Set(small)].slice(0, 12), cutText: cut.slice(0, 8), pageWider: document.documentElement.scrollWidth > window.innerWidth + 1 };
}

const browser = await chromium.launch();
for (const look of ['alt', 'neu']) {
const out = path.join(root, look === 'alt' ? 'vorher' : 'nachher'); fs.mkdirSync(out, { recursive: true });
const report = {};
for (const [dev, w, h] of DEVICES) {
  for (const theme of ['light', 'dark']) {
    for (const [name, url, open] of SCREENS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: theme, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
      const page = await ctx.newPage();
      await page.clock.setFixedTime(new Date(`${TODAY}T07:30:00+02:00`));
      await page.addInitScript(([p, s, L]) => { localStorage.clear(); localStorage.setItem('ec_plan', p); localStorage.setItem('ec_state_v2', s); localStorage.setItem('ec_ui', JSON.stringify({ seenRelease: '9.9.9', look: L })); }, [JSON.stringify(plan), JSON.stringify(state), look]);
      await page.goto(BASE + url);
      await page.waitForSelector('#app > *');
      await page.waitForTimeout(300);
      if (open) { await page.locator(open).first().click(); await page.waitForTimeout(400); }
      await page.screenshot({ path: path.join(out, `${name}-${dev}-${theme}.png`), fullPage: false });
      if (theme === 'light') report[`${name}-${dev}`] = await page.evaluate(measure);
      await ctx.close();
    }
  }
}
fs.writeFileSync(path.join(out, 'messung.json'), JSON.stringify({ today: TODAY, look, screens: report }, null, 1));
console.log(look, 'Bilder:', fs.readdirSync(out).filter(f => f.endsWith('.png')).length);
}
/* Vergleich: die 6 wichtigsten Bilder (iPhone 15 Pro, hell) vorher | nachher nebeneinander in einer Datei */
const MAIN6 = ['heute', 'plan', 'einheit', 'coach', 'scores', 'mehr'];
const img = (look, n) => 'data:image/png;base64,' + fs.readFileSync(path.join(root, look, n + '-15pro-light.png')).toString('base64');
const html = '<html><body style="margin:0;background:#e9ecef;font:600 22px system-ui"><div style="display:grid;grid-template-columns:repeat(6,393px);gap:16px;padding:16px">'
  + MAIN6.map(n => '<div style="text-align:center">' + n + ' · vorher</div>').join('') + MAIN6.map(n => '<img src="' + img('vorher', n) + '" style="width:393px;border-radius:18px">').join('')
  + MAIN6.map(n => '<div style="text-align:center">' + n + ' · nachher</div>').join('') + MAIN6.map(n => '<img src="' + img('nachher', n) + '" style="width:393px;border-radius:18px">').join('')
  + '</div></body></html>';
const vp = await browser.newPage({ viewport: { width: 6 * 393 + 7 * 16, height: 2 * 852 + 140 } });
await vp.setContent(html); await vp.waitForTimeout(300);
await vp.screenshot({ path: path.join(root, 'vergleich.png'), fullPage: true });
await browser.close();
console.log('Vergleich:', path.join(root, 'vergleich.png'));
