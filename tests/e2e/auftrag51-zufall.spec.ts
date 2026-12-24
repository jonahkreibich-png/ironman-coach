/* Auftrag 51, Zufalls-Tester (Fehlerart Z1–Z4 in docs/fehlerarten.md).
   Tippt, wischt, trägt ein, öffnet und schließt eine feste Zeit lang zufällig – in WebKit (iPhone), mit verschiedenen Testnutzern.
   Nur lokal (Test-Server mit Datenbank im Speicher, erfundene Nutzer), nie in echten Konten.
   Gemeldet: Abstürze, Konsolen-Fehler, leere Seiten, Texte mit undefined/NaN/null/[object Object] (Regel: tests/helpers/anzeige-regeln.ts).
   Jeder gefundene Ablauf wird reproduzierbar (Startwert + Schritte) in tests/e2e/zufall-faelle.json gespeichert und läuft dort als fester
   Test weiter („Gefundene Abläufe“ unten). Dauer: ZUFALL_MIN (Minuten gesamt, Standard 10 im vollen Lauf, verteilt auf die Nutzer). */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import fs from 'node:fs';
import { manyUsers, MANY_TODAY } from '../../fixtures/manyusers';
import { simulate } from '../helpers/many-sim';
import { seed } from './helpers';
import { badText } from '../helpers/anzeige-regeln';
import { screenText } from './pruefer';

const FALL_DATEI = 'tests/e2e/zufall-faelle.json';
const USERS = ['demo', 'frisch', 'n28-tri-long', 'n57-mama', 'n60-team-tri'];
const TOTAL_MIN = Number(process.env.ZUFALL_MIN ?? 10);
const PER_USER_MS = TOTAL_MIN * 60000 / USERS.length;
/** löscht, meldet ab, lädt Dateien, verbindet Dienste: das testen eigene Tests (wie der Knopf-Test) */
const SKIP = /del|delete|remove|reset|logout|abmelden|acc-|sync|push|conn-|backup|export|import|file|fb-send|invite|restore|wipe|clear|install|update|reload|demo|welcome|copy|share|link|mail|lang/i;

/* kleiner reproduzierbarer Zufall (mulberry32) */
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
type Step = { a: 'tap' | 'tab' | 'fill' | 'select' | 'esc' | 'swipe' | 'reload' | 'scroll'; sel?: string; v?: string };
const TEXTS = ['', '0', '1', '42', '-3', '12,5', '999999', 'abc', ' 7 ', '5:30', '1:05:00', '1.500', '-0', '3,'];
const TABS = ['heute', 'plan', 'coach', 'fortschritt', 'mehr'];

async function seedUser(page: Page, who: string) {
  if (who === 'demo') return seed(page);
  if (who === 'frisch') return seed(page, { extra: (d: any) => { d.sessions = {}; d.activities = {}; d.trend = []; d.customWorkouts = {}; } });
  const u = manyUsers().find(x => x.id === who)!; const sim = simulate(u, MANY_TODAY);
  const st: any = { ...sim.state, profile: { ...sim.profile, updatedAt: 1 }, goals: Object.fromEntries(sim.goals.map((g: any) => [g.id, g])), settings: { ...(sim.state.settings || {}), planRules15: 'x' } };
  await page.addInitScript(([p, s]) => {
    if (sessionStorage.getItem('__m')) return;
    localStorage.clear(); localStorage.setItem('ec_ui', JSON.stringify({ seenRelease: '9.9.9' }));
    localStorage.setItem('ec_plan', p as string); localStorage.setItem('ec_state_v2', s as string); sessionStorage.setItem('__m', '1');
  }, [JSON.stringify(sim.plan), JSON.stringify(st)]);
  await page.clock.setFixedTime(new Date(`${sim.today}T07:30:00+01:00`));
}
/** Was kann man gerade tun? (nur sichtbare, nicht gesperrte Dinge im obersten Fenster) */
async function options(page: Page) {
  return page.evaluate(skip => {
    const re = new RegExp(skip, 'i');
    const sub = !(document.getElementById('sub') as HTMLElement).hidden, sheet = !(document.getElementById('sheet') as HTMLElement).hidden;
    const root = document.querySelector(sub ? '#subPanel' : sheet ? '#sheetPanel' : '#app') as HTMLElement;
    const vis = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0 && (e as HTMLElement).offsetParent !== null; };
    const selOf = (e: HTMLElement) => { if (e.id) return '#' + CSS.escape(e.id); const ds = Object.entries(e.dataset).slice(0, 3).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${CSS.escape(String(v))}"]`).join(''); return ds ? `${sub ? '#subPanel' : sheet ? '#sheetPanel' : '#app'} ${e.tagName.toLowerCase()}${ds}` : ''; };
    const acts = [...root.querySelectorAll('[data-act], summary')].filter(e => vis(e) && !(e as HTMLButtonElement).disabled && !re.test((e as HTMLElement).dataset.act || '')).map(e => selOf(e as HTMLElement)).filter(Boolean);
    const inputs = [...root.querySelectorAll('input.inp, textarea')].filter(e => vis(e) && !(e as HTMLInputElement).disabled && !['date', 'file', 'checkbox'].includes((e as HTMLInputElement).type)).map(e => selOf(e as HTMLElement)).filter(Boolean);
    const selects = [...root.querySelectorAll('select')].filter(vis).map(e => selOf(e as HTMLElement)).filter(Boolean);
    return { acts: [...new Set(acts)], inputs: [...new Set(inputs)], selects: [...new Set(selects)], layer: sub ? 2 : sheet ? 1 : 0 };
  }, SKIP.source);
}
async function pick(page: Page, r: () => number): Promise<Step> {
  const o = await options(page); const x = r();
  const one = <T,>(l: T[]) => l[Math.floor(r() * l.length)];
  if (x < 0.05) return { a: 'reload' };
  if (x < 0.15) return { a: 'tab', v: one(TABS) };
  if (x < 0.22 && o.layer) return { a: 'esc' };
  if (x < 0.27) return { a: 'swipe', v: r() < 0.5 ? 'links' : 'rechts' };
  if (x < 0.32) return { a: 'scroll', v: String(Math.round(r() * 1200)) };
  if (x < 0.50 && o.inputs.length) return { a: 'fill', sel: one(o.inputs), v: one(TEXTS) };
  if (x < 0.56 && o.selects.length) return { a: 'select', sel: one(o.selects), v: String(Math.floor(r() * 6)) };
  if (o.acts.length) return { a: 'tap', sel: one(o.acts) };
  return { a: 'tab', v: one(TABS) };
}
/** nach Neuladen: warten, bis der Start fertig ist (startup.ts: loading → ready/error); vorher ist #app noch leer */
const started = (page: Page) => page.waitForFunction(() => (document.getElementById('app') as HTMLElement | null)?.dataset.appState !== 'loading', null, { timeout: 20000 }).catch(() => {});
/* Fehlerart T34: jede Aktion am Element mit Zeitgrenze – verschwindet das Element (Abmelden lädt neu), wartet sie sonst endlos (Ablauf 21) */
async function doStep(page: Page, s: Step) {
  const el = s.sel ? page.locator(s.sel).first() : null;
  if (el && !(await el.count())) return;
  switch (s.a) {
    case 'reload': await page.reload(); await started(page); break;
    case 'tab': await page.goto('/?go=' + s.v); await started(page); break;
    case 'esc': await page.keyboard.press('Escape'); break;
    case 'scroll': await page.mouse.wheel(0, +s.v!); break;
    case 'swipe': { const y = 400, x0 = s.v === 'links' ? 330 : 60, x1 = s.v === 'links' ? 60 : 330; await page.mouse.move(x0, y); await page.mouse.down(); await page.mouse.move(x1, y, { steps: 6 }); await page.mouse.up(); break; }
    case 'tap': await el!.click({ timeout: 2000 }).catch(() => {}); break;
    case 'fill': await el!.click({ timeout: 2000 }).catch(() => {}); await el!.fill(s.v!, { timeout: 2000 }).catch(() => {}); await el!.blur({ timeout: 2000 }).catch(() => {}); break;
    case 'select': await el!.evaluate((e, i) => { const sel = e as HTMLSelectElement; if (!sel.options.length) return; sel.selectedIndex = +i % sel.options.length; sel.dispatchEvent(new Event('change', { bubbles: true })); }, s.v, { timeout: 2000 }).catch(() => {}); break;
  }
  await page.waitForTimeout(40);
}
/** Prüfung nach jedem Schritt */
async function look(page: Page): Promise<string[]> {
  // ein Schritt kann die Seite neu laden (z. B. Abmelden): erst warten, bis der Start fertig ist, dann urteilen (Fehlerart T6)
  if (await page.evaluate(() => (document.getElementById('app') as HTMLElement | null)?.dataset.appState === 'loading').catch(() => false)) await started(page);
  const unh: string[] = await page.evaluate(() => { const w = window as any; const u = w.__unh || []; w.__unh = []; return u; }).catch(() => []);
  const r = await page.evaluate(() => {
    const app = document.getElementById('app');
    // Startfehler mit Ursache aus dem Fehlerprotokoll der App (ec_errors); vorher stand nur „render“ da (Fälle 10, 12, 15)
    let why = ''; try { const l = JSON.parse(localStorage.getItem('ec_errors') || '[]'); const e = l.filter((x: any) => /^start:/.test(x.where || '')).pop(); if (e) why = ': ' + String(e.msg).slice(0, 120); } catch (_) { /* kein Protokoll */ }
    return { state: app ? app.dataset.appState || '' : '', startError: app ? (app.dataset.appError || '') + why : '', empty: !app || !app.innerText.trim(), failed: document.querySelector('[data-failed]')?.getAttribute('data-failed') || null };
  }).catch(() => null);
  if (!r) return [];
  const text = await screenText(page).catch(() => '');
  const out: string[] = unh.map(x => 'Z1 unbehandelter Fehler: ' + x.slice(0, 200));
  if (r.state === 'error') out.push('Z3 Start fehlgeschlagen (' + r.startError + ')');
  else if (r.state === 'loading') out.push('Z3 App startet nicht (nach 20 s noch „lädt“)');
  else if (r.empty) out.push('Z3 leere Seite');
  if (r.failed) out.push('Z3 Bereich „' + r.failed + '“ konnte nicht geladen werden');
  out.push(...badText(text).map(x => 'Z4 ' + x));
  return out;
}
/* Fehlerart T6: WebKit meldet jede abgebrochene oder unter Last gescheiterte Server-Abfrage als Seitenfehler („/api/… due to access
   control checks“), auch wenn die App sie abfängt (Entscheidung 637/638). Diese Meldung allein ist kein Befund; ob ein Fehler wirklich
   unbehandelt blieb, meldet die Seite selbst (unhandledrejection → window.__unh, geprüft in look). */
const UNH = () => { const w = window as any; if (w.__unhOn) return; w.__unhOn = true; w.__unh = w.__unh || []; window.addEventListener('unhandledrejection', (ev: any) => { const r = ev.reason; w.__unh.push(String((r && (r.message || r.name)) || r)); }); };
async function watch(page: Page, errors: string[]) {
  await page.addInitScript(UNH); await page.evaluate(UNH).catch(() => {});
  page.on('pageerror', e => { if (!/\/api\/[\w/.-]* due to access control checks/.test(e.message)) errors.push('Z1 Absturz: ' + e.message.slice(0, 200)); });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|ERR_CONNECTION|404|status of 40[0-9]|access control/i.test(m.text())) errors.push('Z2 Konsole: ' + m.text().slice(0, 200)); });
  // Fenster („Seite verlassen?“ bestätigen, sonst ablehnen): storage-harness.ts für alle Tests
}
async function replay(page: Page, steps: Step[]): Promise<string[]> {
  const errors: string[] = []; await watch(page, errors); const found: string[] = [];
  for (const [i, s] of steps.entries()) {
    const n = errors.length;
    const hung = await Promise.race([doStep(page, s).then(() => false, e => { found.push(`Schritt ${i + 1}: ${String(e.message || e).split('\n')[0]}`); return false; }), new Promise<boolean>(res => setTimeout(() => res(true), 45000))]);
    for (const p of hung ? ['Z5 App reagiert über 45 s nicht'] : [...errors.slice(n), ...await look(page)]) found.push(`Schritt ${i + 1} (${s.a}${s.sel ? ' ' + s.sel : ''}${s.v != null ? ' „' + s.v + '“' : ''}): ${p}`);
  }
  return [...new Set(found)];
}

// Zeitgrenze für die ganze Datei (gilt auch für den Browser-Start, der unter Last länger dauern kann)
test.describe.configure({ timeout: PER_USER_MS + 180000 });
const runSeed = (who: string) => Number(process.env.ZUFALL_SEED || 0) || (Date.now() % 1e9) + USERS.indexOf(who);
for (const who of USERS) {
  test(`Zufalls-Tester (${who})`, { tag: '@nur-webkit' }, async ({ page, browserName }) => {
    // Zufalls-Tester läuft in WebKit (iPhone) (Markierung @nur-webkit, Fehlerart T20)
    test.skip(TOTAL_MIN <= 0, 'ZUFALL_MIN=0');
    test.setTimeout(PER_USER_MS + 120000);
    const seedNo = runSeed(who); const r = rng(seedNo);
    await seedUser(page, who);
    const errors: string[] = []; await watch(page, errors);
    await page.goto('/?go=heute'); await expect(page.locator('#app')).not.toBeEmpty();
    const steps: Step[] = []; const found: string[] = []; const t0 = Date.now();
    console.log(`Zufalls-Tester ${who}: Startwert ${seedNo}`);
    while (Date.now() - t0 < PER_USER_MS && found.length === 0) {
      const s = await Promise.race([pick(page, r).catch(() => ({ a: 'esc' } as Step)), new Promise<null>(res => setTimeout(() => res(null), 45000))]);
      if (!s) { found.push(`nach Schritt ${steps.length}: Z5 App reagiert über 45 s nicht`); break; }
      steps.push(s);
      const n = errors.length;
      // Wächter: ein Schritt samt Prüfung über 45 s = App hängt (Fehlerart Z5)
      const hung = await Promise.race([doStep(page, s).catch(() => {}).then(() => false), new Promise<boolean>(res => setTimeout(() => res(true), 45000))]);
      const p = hung ? ['Z5 App reagiert über 45 s nicht'] : [...errors.slice(n), ...await look(page)];
      if (p.length) found.push(...p.map(x => `Schritt ${steps.length} (${s.a}${s.sel ? ' ' + s.sel : ''}${s.v != null ? ' „' + s.v + '“' : ''}): ${x}`));
    }
    console.log(`Zufalls-Tester ${who}: ${steps.length} Schritte, Startwert ${seedNo}`);
    // Fehlerart T10: Lauf abgebrochen (Test-Server schon beendet) → kein Befund der App, nichts festhalten. Gefunden 13.12.: zwei
    // Abläufe („Start fehlgeschlagen“, „reagiert nicht“) beim Stoppen des Pflichtlaufs gespeichert, beide danach grün.
    const serverDa = await page.context().request.get('/', { timeout: 5000 }).then(x => x.ok()).catch(() => false);
    test.skip(found.length > 0 && !serverDa, 'Test-Server nicht mehr erreichbar (Lauf abgebrochen) – kein Befund der App');
    if (found.length) {
      // Ablauf festhalten (dauerhafter Test), dann rot
      const all = fs.existsSync(FALL_DATEI) ? JSON.parse(fs.readFileSync(FALL_DATEI, 'utf8')) : [];
      all.push({ who, seed: seedNo, found: found[0], steps, gefunden: new Date().toISOString().slice(0, 10), behoben: false });
      fs.writeFileSync(FALL_DATEI, JSON.stringify(all, null, 1));
    }
    expect(found, `Startwert ${seedNo} – Ablauf in ${FALL_DATEI}`).toEqual([]);
  });
}

/* Selbsttest (T6): ein abgefangener Netzfehler ist kein Befund, ein unbehandelter schon */
test('Zufalls-Tester erkennt unbehandelte Fehler, aber keine abgefangenen', async ({ page }) => {
  await seedUser(page, 'frisch');
  await page.goto('/?go=heute'); await expect(page.locator('#app')).not.toBeEmpty();
  const errors: string[] = []; await watch(page, errors);
  await page.evaluate(() => fetch('/api/setup-gibt-es-nicht', { method: 'POST' }).then(r => r.json()).catch(() => null));
  await page.waitForTimeout(300);
  expect([...errors, ...await look(page)]).toEqual([]);
  await page.evaluate(() => { void Promise.reject(new Error('Probe-Fehler')); });
  await page.waitForTimeout(300);
  expect((await look(page)).join(' ')).toContain('Z1 unbehandelter Fehler: Probe-Fehler');
});

/* Gefundene Abläufe als feste Tests (nach dem Beheben: behoben = true, der Ablauf läuft dauerhaft weiter) */
const CASES: any[] = fs.existsSync(FALL_DATEI) ? JSON.parse(fs.readFileSync(FALL_DATEI, 'utf8')) : [];
for (const [i, c] of CASES.entries()) {
  test(`Zufalls-Tester, gefundener Ablauf ${i + 1} (${c.who}, ${c.gefunden}): ${String(c.found).slice(0, 80)}`, async ({ page }) => {
    test.setTimeout(240000);
    await seedUser(page, c.who);
    await page.goto('/?go=heute'); await expect(page.locator('#app')).not.toBeEmpty();
    expect(await replay(page, c.steps)).toEqual([]);
  });
}
