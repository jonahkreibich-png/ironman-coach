// Auftrag 55: Bilder „Bisher“ gegen „B neu“ je Bildschirm (Heute, Plan, Einheit, Fortschritt, Trends, Coach, Mehr, Eingabe-Blatt)
// und die Bausteine-Seite (#/design), iPhone 15 Pro und iPhone SE, hell und dunkel, in WebKit.
// Ergebnis: <ordner>/vergleich.png (15 Pro, hell oben, dunkel unten), <ordner>/se.png (SE, hell und dunkel), <ordner>/design.png
// (Bausteine) und alle Einzelbilder unter <ordner>/bilder/.
// Daten: eine Datei mit { plan, state } (z. B. eine Kopie der echten Daten) oder „demo“ für die Demo-Daten.
// Echte Daten nie in das öffentliche Repository: docs/design/a55/ steht in .gitignore (wie a54, Entscheidung 882).
// Voraussetzung: npm run build und ein laufender Test-Server (node scripts/test-server.mjs 4180, anderer Port über PORT=…).
// Aufruf: node scripts/design-a55.mjs <daten.json|demo> [ordner] [heute] [--nur heute,einheit] [--looks alt,b] [--geraet 15pro] [--hell]
import fs from 'node:fs';
import path from 'node:path';
import { webkit } from '@playwright/test';
import { makeDemo } from '../fixtures/demo.mjs';

const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf(k); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const only = flag('--nur'); const looksArg = flag('--looks'); const devArg = flag('--geraet');
const lightOnly = args.includes('--hell'); if (lightOnly) args.splice(args.indexOf('--hell'), 1);
const [src = 'demo', root = 'docs/design/a55', todayArg] = args;
const TODAY = todayArg || (src === 'demo' ? '2026-10-14' : new Date().toISOString().slice(0, 10));
let plan, state;
if (src === 'demo') { const d = makeDemo(TODAY); plan = d.plan; state = { ...d }; delete state.plan; }
else ({ plan, state } = JSON.parse(fs.readFileSync(src, 'utf8')));

const BASE = 'http://localhost:' + (process.env.PORT || 4180);
const LOOKS = [['alt', 'Bisher'], ['b', 'B neu']].filter(l => !looksArg || looksArg.split(',').includes(l[0]));
const DEVICES = [['15pro', 393, 852], ['se', 375, 667]].filter(d => !devArg || devArg.split(',').includes(d[0]));
const THEMES = lightOnly ? ['light'] : ['light', 'dark'];
/* [Name, Beschriftung, Adresse, Schritte] – Schritte: ['klick', Auswahl] oder ['zu', Auswahl] (hinscrollen) */
const SCREENS = [
  ['heute', 'Heute', '/?go=heute'],
  ['plan', 'Plan', '/?go=plan'],
  ['einheit', 'Einheit', '/?go=heute', [['klick', '[data-act="sess-open"]']]],
  ['fortschritt', 'Fortschritt', '/?go=fortschritt'],
  ['trends', 'Trends', '/?go=fortschritt', [['zu', 'details[data-fold="trends"]']]],
  ['coach', 'Coach', '/?go=coach'],
  ['mehr', 'Mehr', '/?go=mehr'],
  ['blatt', 'Eingabe-Blatt', '/?go=heute', [['klick', '[data-act="checkin-open"]']]],
  ['design', 'Bausteine', '/#/design']
].filter(s => !only || only.split(',').includes(s[0]));
const out = path.join(root, 'bilder'); fs.mkdirSync(out, { recursive: true });
const off = new Date(`${TODAY}T12:00:00Z`).toLocaleString('en', { timeZone: 'Europe/Berlin', timeZoneName: 'shortOffset' }).match(/GMT([+-]\d+)/)?.[1] || '+1';
const tz = (off.startsWith('-') ? '-' : '+') + String(Math.abs(+off)).padStart(2, '0') + ':00';

const browser = await webkit.launch();
for (const [look] of LOOKS) for (const [dev, w, h] of DEVICES) for (const theme of THEMES) for (const [name, , url, steps] of SCREENS) {
  if (name === 'design' && look === 'alt') continue;   // Bausteine gibt es nur im neuen Design
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: theme, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(`${TODAY}T07:30:00${tz}`));
  await page.addInitScript(([p, s, L]) => {
    if (sessionStorage.getItem('__a55')) return;
    localStorage.clear(); localStorage.setItem('ec_plan', p); localStorage.setItem('ec_state_v2', s);
    localStorage.setItem('ec_ui', JSON.stringify({ seenRelease: '9.9.9', look: L })); sessionStorage.setItem('__a55', '1');
  }, [JSON.stringify(plan), JSON.stringify(state), look]);
  await page.goto(BASE + url);
  await page.waitForSelector('#app > *');
  await page.waitForTimeout(500);
  for (const [kind, sel] of steps || []) {
    const el = page.locator(sel).first();
    if (!(await el.count())) {
      // keine Einheit heute (Ruhetag): die erste Einheit der Woche im Plan öffnen
      if (name === 'einheit') { await page.goto(BASE + '/?go=plan'); await page.waitForSelector('#app > *'); await page.waitForTimeout(400); const p2 = page.locator('#app [data-act="sess-open"]').first(); if (await p2.count()) { await p2.click(); await page.waitForTimeout(500); } }
      continue;
    }
    if (kind === 'klick') { await el.click(); await page.waitForTimeout(500); }
    else { await el.evaluate(e => e.scrollIntoView({ block: 'start' })); await page.evaluate(() => window.scrollBy(0, -120)); await page.waitForTimeout(300); }
  }
  await page.screenshot({ path: path.join(out, `${look}-${name}-${dev}-${theme}.png`) });
  await ctx.close();
}

/* Übersicht: Spalten = Bildschirme, Zeilen = Design (und Hell/Dunkel) */
async function sheet(file, dev, width, screens) {
  const rows = [];
  for (const theme of THEMES) for (const [l, label] of LOOKS) rows.push([l, `${label}${THEMES.length > 1 ? (theme === 'dark' ? ' · dunkel' : ' · hell') : ''}`, theme]);
  const img = (look, n, theme) => { const f = path.join(out, `${look}-${n}-${dev}-${theme}.png`); return fs.existsSync(f) ? 'data:image/png;base64,' + fs.readFileSync(f).toString('base64') : ''; };
  const cols = screens.length;
  const html = `<html><body style="margin:0;background:#d9dde1;color:#222;font:600 20px system-ui">`
    + `<div style="display:grid;grid-template-columns:150px repeat(${cols},${width}px);gap:14px;padding:14px;align-items:start">`
    + '<div></div>' + screens.map(s => `<div style="text-align:center">${s[1]}</div>`).join('')
    + rows.map(([l, label, theme]) => `<div style="padding-top:20px">${label}</div>` + screens.map(s => { const src = img(l, s[0], theme); return src ? `<img src="${src}" style="width:${width}px;border-radius:16px">` : '<div></div>'; }).join('')).join('')
    + '</div></body></html>';
  const d = DEVICES.find(x => x[0] === dev); if (!d) return;
  const h = d[2] * width / d[1];
  const p = await browser.newPage({ viewport: { width: 150 + cols * (width + 14) + 28, height: Math.round(rows.length * (h + 14) + 80) } });
  await p.setContent(html); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(root, file), fullPage: true });
  await p.close();
}
const main = SCREENS.filter(s => s[0] !== 'design');
await sheet('vergleich.png', '15pro', 393, main);
await sheet('se.png', 'se', 375, main);
if (SCREENS.some(s => s[0] === 'design')) await sheet('design.png', '15pro', 393, SCREENS.filter(s => s[0] === 'design'));
await browser.close();
console.log('Bilder:', fs.readdirSync(out).length, '→', path.join(root, 'vergleich.png'));
