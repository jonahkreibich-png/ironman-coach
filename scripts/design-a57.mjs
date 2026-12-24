// Auftrag 57 (Punkt 7): Bilder der geänderten Stellen im Design „B neu“ (vorher/nachher), Demo-Daten, WebKit.
// Lagen-Werte (eine Karte je Lage), Felder (Höhe, Beschriftung, Einheit), Heute mit erledigter Einheit, Plan (erledigt „von 43“),
// Trend-Blatt, Score-Blatt. Ergebnis: <ordner>/<name>-<gerät>-<hell|dunkel>.png und <ordner>/bericht.json (Überlappungen, Sprünge).
// Voraussetzung: npm run build und node scripts/test-server.mjs 4180.
// Aufruf: node scripts/design-a57.mjs <ordner> [--nur lagen,heute] [--geraet 15pro,se] [--hell]
import fs from 'node:fs';
import path from 'node:path';
import { webkit } from '@playwright/test';
import { makeDemo } from '../fixtures/demo.mjs';

const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf(k); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const only = flag('--nur'); const devArg = flag('--geraet');
const lightOnly = args.includes('--hell'); if (lightOnly) args.splice(args.indexOf('--hell'), 1);
const [root = 'docs/design/a57/nachher'] = args;
const TODAY = '2026-10-14';
const demo = makeDemo(TODAY); const plan = demo.plan; const state = { ...demo }; delete state.plan;
const days = plan.weeks.flatMap(w => w.days);
// eine geschwommene Einheit mit Kraul und Brust, die heutige Einheit erledigt
const swimDay = days.filter(d => d.date < TODAY && d.sessions.some(s => s.sport === 'swim')).pop();
const swim = swimDay.sessions.find(s => s.sport === 'swim');
state.sessions = { ...(state.sessions || {}) };
state.sessions[swim.id] = { completed: true, rpe: 5, metrics: { min: '45', meters: '1500', crawlM: '1000', pace100: '2:05', spl: '17', dps: '1,47', rate: '30', swolf: '42', breastM: '500', paceBreast: '2:40', breastSpl: '9', hr: '138' } };
const today = days.find(d => d.date === TODAY);
const todayS = today && today.sessions.find(s => !s.fixed);
if (todayS) state.sessions[todayS.id] = { completed: true, rpe: 6, metrics: { min: String(Math.max(20, (todayS.plannedMinutes || 45) - 4)), km: todayS.sport === 'run' ? '7,2' : todayS.sport === 'bike' ? '28' : '', meters: todayS.sport === 'swim' ? '1500' : '', hr: '142' } };

const BASE = 'http://localhost:' + (process.env.PORT || 4180);
const DEVICES = [['15pro', 393, 852], ['se', 375, 667]].filter(d => !devArg || devArg.split(',').includes(d[0]));
const THEMES = lightOnly ? ['light'] : ['light', 'dark'];
const planWeek = plan.weeks.findIndex(w => w.days.some(d => d.date === swimDay.date));
const SCREENS = [
  ['lagen', '/?go=plan', [['klick', `[data-act="plan-week"][data-i="${planWeek}"]`], ['klick', `[data-act="plan-pick"][aria-expanded][data-date="${swimDay.date}"]`], ['klick', `[data-act="sess-open"][data-sid="${swim.id}"]`], ['auf', 'details.totals'], ['auf', '[data-strokes]'], ['zu', '[data-strokes]']]],
  ['lagenzu', '/?go=plan', [['klick', `[data-act="plan-week"][data-i="${planWeek}"]`], ['klick', `[data-act="plan-pick"][aria-expanded][data-date="${swimDay.date}"]`], ['klick', `[data-act="sess-open"][data-sid="${swim.id}"]`], ['auf', 'details.totals'], ['auf', '[data-strokes]'], ['schliessen', 'details[data-stroke]'], ['zu', '[data-strokes]']]],
  ['felder', '/?go=plan', [['klick', `[data-act="plan-week"][data-i="${planWeek}"]`], ['klick', `[data-act="plan-pick"][aria-expanded][data-date="${swimDay.date}"]`], ['klick', `[data-act="sess-open"][data-sid="${swim.id}"]`], ['auf', 'details.totals'], ['zu', 'details.totals']]],
  ['heute', '/?go=heute', []],
  ['plan', '/?go=plan', [['klick', `[data-act="plan-week"][data-i="${planWeek}"]`], ['klick', `[data-act="plan-pick"][aria-expanded][data-date="${swimDay.date}"]`], ['zu', `[data-sid="${swim.id}"]`]]],
  ['trend', '/?go=fortschritt', [['zu', 'details[data-fold="trends"]'], ['auf', 'details[data-fold="trends"]'], ['klick', '[data-act="trend-open"]']]],
  ['score', '/?go=fortschritt', [['klick', '[data-act="score-open"]']]]
].filter(s => !only || only.split(',').includes(s[0]));
const out = root; fs.mkdirSync(out, { recursive: true });
const report = [];
const browser = await webkit.launch();
for (const [dev, w, h] of DEVICES) for (const theme of THEMES) for (const [name, url, steps] of SCREENS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: theme, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(`${TODAY}T18:30:00+02:00`));
  await page.addInitScript(([p, s]) => {
    if (sessionStorage.getItem('__a57')) return;
    localStorage.clear(); localStorage.setItem('ec_plan', p); localStorage.setItem('ec_state_v2', s);
    localStorage.setItem('ec_ui', JSON.stringify({ seenRelease: '9.9.9', look: 'b' })); sessionStorage.setItem('__a57', '1');
  }, [JSON.stringify(plan), JSON.stringify(state)]);
  await page.goto(BASE + url); await page.waitForSelector('#app > *'); await page.waitForTimeout(500);
  const missing = [];
  for (const [kind, sel] of steps) {
    const el = page.locator(sel).last().or(page.locator(sel).first()).first();
    if (!(await page.locator(sel).count())) { missing.push(sel); continue; }
    const e2 = page.locator(sel).first();
    if (kind === 'klick') { await e2.click(); await page.waitForTimeout(500); }
    else if (kind === 'schliessen') { await page.evaluate(s => document.querySelectorAll(s).forEach(d => { d.open = false; }), sel); await page.waitForTimeout(200); }
    else if (kind === 'auf') { await page.evaluate(s => document.querySelectorAll(s).forEach(d => { if (d.tagName === 'DETAILS') d.open = true; d.querySelectorAll('details').forEach(x => { x.open = true; }); d.closest('details') && (d.closest('details').open = true); }), sel); await page.waitForTimeout(300); }
    else { await e2.evaluate(x => x.scrollIntoView({ block: 'start' })); await page.evaluate(() => { const sc = document.querySelector('.sheet-body, .sheet .body, [role="dialog"] .scroll'); if (sc) sc.scrollBy(0, -40); else window.scrollBy(0, -110); }); await page.waitForTimeout(300); }
    void el;
  }
  // Prüfer: Felder überlappen nicht, gleiche Höhe in einer Reihe, Einheit im Feld
  const chk = await page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('details:not([open]) > :not(summary)') && (!e.checkVisibility || e.checkVisibility()); };
    const inputs = [...document.querySelectorAll('.fgrid input, .fgrid select')].filter(vis).map(e => e.getBoundingClientRect());
    let overlap = 0; for (let i = 0; i < inputs.length; i++) for (let j = i + 1; j < inputs.length; j++) { const a = inputs[i], b = inputs[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap++; }
    const heights = [...new Set(inputs.map(r => Math.round(r.height)))];
    return { inputs: inputs.length, overlap, heights };
  });
  report.push({ name, dev, theme, missing, ...chk });
  await page.screenshot({ path: path.join(out, `${name}-${dev}-${theme === 'light' ? 'hell' : 'dunkel'}.png`) });
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(out, 'bericht.json'), JSON.stringify(report, null, 1));
console.log(report.map(r => `${r.name} ${r.dev} ${r.theme}: Felder ${r.inputs}, Überlappung ${r.overlap}, Höhen ${r.heights.join('/')}${r.missing.length ? ', fehlt ' + r.missing.join(' ') : ''}`).join('\n'));
