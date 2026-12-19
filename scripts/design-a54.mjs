// Auftrag 54, Teil 6: Bilder der drei Design-Entwürfe A „Ruhig“, B „Sportlich“, C „Kompakt“ neben dem bisherigen Design.
// 5 Bildschirme (Heute, Plan, Einheit, Fortschritt, Coach) × iPhone SE und iPhone 15 Pro × hell und dunkel, in WebKit.
// Ergebnis: <ordner>/entwuerfe.png (15 Pro hell), entwuerfe-dunkel.png (15 Pro dunkel), entwuerfe-se.png (SE hell)
// und alle Einzelbilder unter <ordner>/bilder/.
// Daten: eine Datei mit { plan, state } (z. B. eine Kopie der echten Daten) oder „demo“ für die Demo-Daten.
// Echte Daten nie in das öffentliche Repository: docs/design/a54/ steht in .gitignore (Entscheidung 882).
// Voraussetzung: npm run build und ein laufender Test-Server (node scripts/test-server.mjs 4180, anderer Port über PORT=…).
// Aufruf: node scripts/design-a54.mjs <daten.json|demo> [ordner] [heute]
import fs from 'node:fs';
import path from 'node:path';
import { webkit } from '@playwright/test';
import { makeDemo } from '../fixtures/demo.mjs';

const [src = 'demo', root = 'docs/design/a54', todayArg] = process.argv.slice(2);
const TODAY = todayArg || (src === 'demo' ? '2026-10-14' : new Date().toISOString().slice(0, 10));
let plan, state;
if (src === 'demo') { const d = makeDemo(TODAY); plan = d.plan; state = { ...d }; delete state.plan; }
else ({ plan, state } = JSON.parse(fs.readFileSync(src, 'utf8')));

const BASE = 'http://localhost:' + (process.env.PORT || 4180);
const LOOKS = [['alt', 'Bisher'], ['a', 'A Ruhig'], ['b', 'B Sportlich'], ['c', 'C Kompakt']];
const DEVICES = [['se', 375, 667], ['15pro', 393, 852]];
const SCREENS = [
  ['heute', 'Heute', '/?go=heute'],
  ['plan', 'Plan', '/?go=plan'],
  ['einheit', 'Einheit', '/?go=heute', ['[data-act="sess-open"]']],
  ['fortschritt', 'Fortschritt', '/?go=fortschritt'],
  ['coach', 'Coach', '/?go=coach']
];
const out = path.join(root, 'bilder'); fs.mkdirSync(out, { recursive: true });
const off = new Date(`${TODAY}T12:00:00Z`).toLocaleString('en', { timeZone: 'Europe/Berlin', timeZoneName: 'shortOffset' }).match(/GMT([+-]\d+)/)?.[1] || '+1';
const tz = (off.startsWith('-') ? '-' : '+') + String(Math.abs(+off)).padStart(2, '0') + ':00';

const browser = await webkit.launch();
for (const [look] of LOOKS) for (const [dev, w, h] of DEVICES) for (const theme of ['light', 'dark']) for (const [name, , url, open] of SCREENS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: theme, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(`${TODAY}T07:30:00${tz}`));
  await page.addInitScript(([p, s, L]) => {
    if (sessionStorage.getItem('__a54')) return;
    localStorage.clear(); localStorage.setItem('ec_plan', p); localStorage.setItem('ec_state_v2', s);
    localStorage.setItem('ec_ui', JSON.stringify({ seenRelease: '9.9.9', look: L })); sessionStorage.setItem('__a54', '1');
  }, [JSON.stringify(plan), JSON.stringify(state), look]);
  await page.goto(BASE + url);
  await page.waitForSelector('#app > *');
  await page.waitForTimeout(500);
  if (open) {
    let el = page.locator(open[0]).first();
    if (!(await el.count())) { await page.goto(BASE + '/?go=plan'); await page.waitForTimeout(400); el = page.locator(open[0]).first(); }
    if (await el.count()) { await el.click(); await page.waitForTimeout(500); }
  }
  await page.screenshot({ path: path.join(out, `${look}-${name}-${dev}-${theme}.png`) });
  await ctx.close();
}

/* Übersicht: eine Zeile je Design, eine Spalte je Bildschirm */
async function sheet(file, dev, theme, width) {
  const img = (look, n) => 'data:image/png;base64,' + fs.readFileSync(path.join(out, `${look}-${n}-${dev}-${theme}.png`)).toString('base64');
  const cols = SCREENS.length;
  const html = `<html><body style="margin:0;background:${theme === 'dark' ? '#222' : '#e9ecef'};color:${theme === 'dark' ? '#eee' : '#222'};font:600 20px system-ui">`
    + `<div style="display:grid;grid-template-columns:130px repeat(${cols},${width}px);gap:14px;padding:14px;align-items:start">`
    + '<div></div>' + SCREENS.map(s => `<div style="text-align:center">${s[1]}</div>`).join('')
    + LOOKS.map(([l, label]) => `<div style="padding-top:20px">${label}</div>` + SCREENS.map(s => `<img src="${img(l, s[0])}" style="width:${width}px;border-radius:16px">`).join('')).join('')
    + '</div></body></html>';
  const h = DEVICES.find(d => d[0] === dev)[2] * width / DEVICES.find(d => d[0] === dev)[1];
  const p = await browser.newPage({ viewport: { width: 130 + cols * (width + 14) + 28, height: Math.round(LOOKS.length * (h + 14) + 80) } });
  await p.setContent(html); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(root, file), fullPage: true });
  await p.close();
}
await sheet('entwuerfe.png', '15pro', 'light', 393);
await sheet('entwuerfe-dunkel.png', '15pro', 'dark', 393);
await sheet('entwuerfe-se.png', 'se', 'light', 375);
await browser.close();
console.log('Bilder:', fs.readdirSync(out).length, '→', path.join(root, 'entwuerfe.png'));
