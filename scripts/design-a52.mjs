// Auftrag 52, Teil 5: Bildschirmfotos der 6 Hauptbildschirme auf iPhone SE (375×667) und iPhone 15 Pro (393×852), hell und dunkel,
// mit erfundenen Demo-Daten. Dazu eine Design-Messung je Bildschirm (Schriftgrößen, Ecken-Radien, Abstände, zu kleine Tippflächen,
// abgeschnittener Text), damit Vorher/Nachher vergleichbar ist.
// Voraussetzung: npm run build und ein laufender Test-Server (node scripts/test-server.mjs 4180).
// Aufruf: node scripts/design-a52.mjs docs/design/a52-vorher
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { makeDemo } from '../fixtures/demo.mjs';

const out = process.argv[2] || 'docs/design/a52-nachher';
const BASE = 'http://localhost:4180';
const TODAY = '2026-10-14';
fs.mkdirSync(out, { recursive: true });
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
const report = {};
for (const [dev, w, h] of DEVICES) {
  for (const theme of ['light', 'dark']) {
    for (const [name, url, open] of SCREENS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: theme, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
      const page = await ctx.newPage();
      await page.clock.setFixedTime(new Date(`${TODAY}T07:30:00+02:00`));
      await page.addInitScript(([p, s]) => { localStorage.clear(); localStorage.setItem('ec_plan', p); localStorage.setItem('ec_state_v2', s); localStorage.setItem('ec_ui', JSON.stringify({ seenRelease: '9.9.9' })); }, [JSON.stringify(plan), JSON.stringify(state)]);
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
await browser.close();
fs.writeFileSync(path.join(out, 'messung.json'), JSON.stringify({ today: TODAY, screens: report }, null, 1));
console.log('Bilder:', fs.readdirSync(out).filter(f => f.endsWith('.png')).length);
