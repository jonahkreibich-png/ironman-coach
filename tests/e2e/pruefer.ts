/* Auftrag 51: Prüfer für ganze Fehlerarten (gemeinsam für Feld-, Anzeige- und Zufalls-Prüfer). Liste der Fehlerarten: docs/fehlerarten.md.
   - Orte: alle Tabs und Unterseiten (aus web/src/main.ts gelesen, ein neuer Bildschirm läuft automatisch mit) und die Fenster, in denen
     man etwas einträgt (Einheit je Sportart, Morgenwerte, Ziel mit Strecke, Ablauf-Satz).
   - Tastatur-Modell iPhone/Android: welche Zeichen eine Bildschirmtastatur je inputmode überhaupt anbietet.
   - Text-Regeln für kaputte Anzeigen (undefined, NaN, leere Einheit, unmögliche Werte) – dieselbe Regel für Bildschirme und Simulationen. */
import { type Page, expect } from '@playwright/test';
import fs from 'node:fs';
import { seed, openPlanSession, TODAY, narrowText } from './helpers';
export { BAD_TEXT, badText } from '../helpers/anzeige-regeln';
import { jargonIssues } from '../../shared/plainwords';
import { NR_UNIT } from '../../web/src/util';

const MAIN = fs.readFileSync('web/src/main.ts', 'utf8');
export const TABS = [...MAIN.matchAll(/\{ id: '(\w+)', icon: '\w+', render: /g)].map(m => m[1]);
export const SUBS = [...(/const SUBS: Record<string, \(\) => string> = \{([\s\S]*?)\n\};/.exec(MAIN) || ['', ''])[1].matchAll(/(\w+): /g)].map(m => m[1]);
export const SCREENS = [...TABS.map(x => '/?go=' + x), ...SUBS.map(x => '/?go=' + x)];

export const FIELD_SPORTS = ['run', 'bike', 'swim', 'strength', 'football'] as const;
/** Demo-Nutzer mit allen Sportarten, je einer offenen Einheit pro Sportart heute (f-run …), Wattmesser und Ziel mit Strecke */
export async function seedAll(page: Page, extra?: (d: any) => void) {
  return seed(page, { extra: (d: any) => {
    const day = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.date === TODAY);
    for (const sp of FIELD_SPORTS) day.sessions.push({ id: 'f-' + sp, sport: sp, title: 'Feldtest ' + sp, plannedMinutes: 60, ...(sp === 'football' ? { fixed: true } : {}) });
    // Intervall-Einheiten (Rad, Laufen, Schwimmen) für die Felder je Satz und Wiederholung
    day.sessions.push({ id: 'iv-bike', sport: 'bike', title: 'Rad-Intervalle 2×8 min', plannedMinutes: 45, zone: 'Zone 3', hard: true, spec: { sport: 'bike', kind: 'sweetspot', ctx: { lthrBike: 160, bikeKmh: 30 }, steps: [{ part: 'warm', min: 15, zone: 1 }, { part: 'main', reps: 2, min: 8, zone: 3, restMin: 4 }, { part: 'cool', min: 10, zone: 1 }] } });
    // Fehlerart W4 (Auftrag 53): Fachwort im Titel auch nach „anders gemacht“ – Zeile, „geplant: …“ und Blatt laufen durch den Fachwort-Prüfer
    day.sessions.push({ id: 'w4-ou', sport: 'bike', title: 'Rad 3×9 min Over-Unders', plannedMinutes: 60, hard: true, zone: 'Zone 4' });
    d.sessions = { ...(d.sessions || {}), 'w4-ou': { completed: true, asPlanned: false, changed: { kind: 'shorter', reason: 'time' }, metrics: { min: '40' }, metricsManual: { min: true } } };
    d.profile = { ...(d.profile || {}), powerMeter: true, sports: ['swim', 'bike', 'run', 'strength', 'football'], teamSport: { name: 'Fußball', trainingDays: [3], trainingMinutes: 90, gameDays: [], gameMinutes: 90 } };
    if (extra) extra(d);
  } });
}
async function app(page: Page) { await expect(page.locator('#app')).not.toBeEmpty(); }
/** alle zugeklappten Bereiche öffnen (wie ein Mensch, der überall nachsieht) */
export async function openAll(page: Page) {
  await page.evaluate(() => document.querySelectorAll('#app details, #sheetPanel details, #subPanel details').forEach(d => { (d as HTMLDetailsElement).open = true; }));
}
export interface Place { name: string; open: (page: Page) => Promise<void>; /** nach dem Eintragen: speichern (z. B. Ziel), sonst speichert das Feld selbst */ save?: (page: Page) => Promise<void> }
export const PLACES: Place[] = [
  ...SCREENS.map(url => ({ name: url, open: async (page: Page) => { await page.goto(url); await app(page); await openAll(page); } })),
  ...FIELD_SPORTS.map(sp => ({ name: 'Einheit ' + sp, open: async (page: Page) => {
    await page.goto('/?go=plan'); await app(page); await openPlanSession(page, 'f-' + sp);
    await expect(page.locator(`#sheetPanel [data-fields="${sp}"]`)).toBeVisible(); await openAll(page);
  } })),
  { name: 'Morgenwerte', open: async (page: Page) => { await page.goto('/?go=werte'); await app(page); await page.locator('[data-act="checkin-open"]').first().click(); await expect(page.locator('#sheetPanel #ck-hrv')).toBeVisible(); await openAll(page); } },
  { name: 'Essen eintragen', open: async (page: Page) => { await page.goto('/?go=essen'); await app(page); await page.locator('[data-act="food-edit"], [data-act="food-add"]').first().click(); await expect(page.locator('#sheetPanel #fe-kcal')).toBeVisible(); } },
  { name: 'Ziel mit Strecke', open: async (page: Page) => {
    await page.goto('/?go=profil'); await app(page); await page.locator('[data-act="goal-open"]').first().click();
    await expect(page.locator('#sheetPanel [data-act="goal-save"]')).toBeVisible(); await openAll(page);
  }, save: async (page: Page) => { await page.locator('#sheetPanel [data-act="goal-save"]').click(); } },
  { name: 'Ablauf-Satz', open: async (page: Page) => {
    await page.goto('/?go=plan'); await app(page);
    await openPlanSession(page, 'iv-bike');
    await page.locator('#sheetPanel .ablauf .ab-set-h').first().click(); await expect(page.locator('#subPanel [data-set-top]')).toBeVisible(); await openAll(page);
  } },
  { name: 'Ablauf-Abschnitt', open: async (page: Page) => {
    await page.goto('/?go=plan'); await app(page); await openPlanSession(page, 'iv-bike');
    await page.locator('#sheetPanel .ablauf .ab-row').first().click(); await expect(page.locator('#subPanel [data-ab-sheet]')).toBeVisible(); await openAll(page);
  } },
  { name: 'Ablauf-Wiederholung', open: async (page: Page) => {
    await page.goto('/?go=plan'); await app(page); await openPlanSession(page, 'iv-bike');
    await page.locator('#sheetPanel .ablauf .ab-set-h').first().click(); await expect(page.locator('#subPanel [data-set-top]')).toBeVisible();
    await page.locator('#subPanel .ab-rep').first().click(); await expect(page.locator('#subPanel [data-ab-sheet="rep"]')).toBeVisible(); await openAll(page);
  } },
  { name: 'Einheit anders gemacht', open: async (page: Page) => {  // Fehlerart W4
    await page.goto('/?go=plan'); await app(page); await openPlanSession(page, 'w4-ou');
    // Auftrag 55: in „B neu“ steht das Geplante in der Tabelle „Geplant / Gemacht“ (data-vs)
    await expect(page.locator('#sheetPanel [data-kopf-plan], #sheetPanel [data-vs]').first()).toBeVisible(); await openAll(page);
  } }
];

/* ---------- Tastatur-Modell ---------- */
export type Platform = 'iphone' | 'android';
const DIGITS = '0123456789';
const FULL = DIGITS + '-,.:+ abcdefghijklmnopqrstuvwxyzäöüßABCDEFGHIJKLMNOPQRSTUVWXYZ°%/';
/** Zeichen, die die Bildschirmtastatur je inputmode anbietet (iPhone de-DE: „decimal“ = Ziffern + Komma, „numeric“ = nur Ziffern; Android/Gboard: Ziffernblock mit - , .) */
export function keyboardChars(o: { type: string; inputmode: string }, platform: Platform): string {
  const im = (o.inputmode || '').toLowerCase(); const type = (o.type || 'text').toLowerCase();
  if (type === 'number' && !im) return platform === 'iphone' ? DIGITS + '-,.:' : DIGITS + '-,.';
  if (im === 'numeric') return platform === 'iphone' ? DIGITS : DIGITS + '-,. ';
  if (im === 'decimal') return platform === 'iphone' ? DIGITS + ',' : DIGITS + '-,. ';
  if (im === 'tel') return platform === 'iphone' ? DIGITS + '+*#' : DIGITS + '+*#,;-. ';
  if (im === 'none') return '';
  return FULL;
}
export interface InputInfo { sel: string; place: string; label: string; type: string; inputmode: string; lo: number | null; hi: number | null; int: boolean; tf: string | null; /** besondere Eingabe (clock = Uhrzeit, daymonth = Tag.Monat): Ziffern genügen */ kb: string | null; sign: boolean; key: string | null; numeric: boolean }
/** alle sichtbaren Eingabefelder am aktuellen Ort (App, Fenster, Unterfenster) */
export async function collectInputs(page: Page, place: string): Promise<InputInfo[]> {
  const list = await page.evaluate(() => {
    // offenes Fenster: nur dessen Felder (dahinter kann man nichts antippen)
    const sub = !(document.getElementById('sub') as HTMLElement).hidden, sheet = !(document.getElementById('sheet') as HTMLElement).hidden;
    const roots = (sub ? ['#subPanel'] : sheet ? ['#sheetPanel'] : ['#app']).map(s => document.querySelector(s)).filter(Boolean) as Element[];
    const vis = (el: HTMLElement) => { if (el.closest('[hidden]')) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const out: any[] = [];
    for (const root of roots) for (const el of Array.from(root.querySelectorAll('input')) as HTMLInputElement[]) {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (['hidden', 'checkbox', 'radio', 'file', 'range', 'date', 'time', 'datetime-local', 'month', 'week', 'color', 'button', 'submit'].includes(type)) continue;
      if (!vis(el) || el.disabled || el.readOnly) continue;
      const ds = el.dataset;
      let sel = el.id ? '#' + CSS.escape(el.id) : '';
      if (!sel) { const parts = ['ch', 'k', 'f', 'i', 'p', 'q', 'g'].filter(k => ds[k] != null).map(k => `[data-${k}="${CSS.escape(String(ds[k]))}"]`); sel = 'input' + parts.join(''); if (document.querySelectorAll(sel).length !== 1) sel = ''; }
      const lab = (el.labels && el.labels[0] ? el.labels[0].textContent : '') || el.getAttribute('aria-label') || el.placeholder || '';
      out.push({ sel, label: lab.replace(/\s+/g, ' ').trim().slice(0, 60), type, inputmode: el.getAttribute('inputmode') || '', lo: ds.lo != null ? +ds.lo : null, hi: ds.hi != null ? +ds.hi : null,
        int: ds.int === '1', tf: ds.tfkind || null, kb: ds.kb || null, /* Auftrag 57 (Fehlerart T32): dieselbe Regel wie der Knopf in der App (web/src/kit.ts, on('sign-flip')): ein ±-Knopf gehört zu dem
           Feld, das sein Elternteil enthält – nicht nur ein direkter Nachbar (die Einheit im Feld legt eine Hülle um das Feld) */
        sign: Array.from(document.querySelectorAll('[data-act="sign-flip"]')).some(b => !!b.parentElement && b.parentElement.querySelector('input') === el), key: ds.k || ds.f || ds.q || null,
        numeric: ['numeric', 'decimal', 'tel'].includes((el.getAttribute('inputmode') || '').toLowerCase()) || type === 'number' || ds.lo != null || !!ds.tfkind || !!ds.kb });
    }
    return out;
  });
  return list.map(x => ({ ...x, place }));
}
/** Was muss die Tastatur für dieses Feld können? (Minus bei Minimum unter 0, Komma bei Kommazahlen, bei Zeiten reichen Ziffern) */
export function needs(f: InputInfo): string[] {
  if (f.tf || f.kb) return ['0-9'];
  if (f.lo == null) return [];
  const n = ['0-9'];
  if (f.lo < 0) n.push('-');
  if (!f.int) n.push(',');
  return n;
}
/** Fehler eines Felds gegen die Tastatur (leer = alles erreichbar) */
export function keyboardProblems(f: InputInfo, platform: Platform): string[] {
  const kb = keyboardChars(f, platform); const out: string[] = [];
  if (f.numeric && !f.tf && !f.kb && f.lo == null) out.push(`${f.place} „${f.label}“ (${f.sel || 'ohne Kennung'}): Zahlenfeld ohne Grenzen (data-lo/data-hi aus shared/validate.ts fehlen)`);
  for (const n of needs(f)) {
    if (n === '0-9' && !/\d/.test(kb)) out.push(`${f.place} „${f.label}“: Tastatur (${f.inputmode || f.type}) hat keine Ziffern`);
    if (n === '-' && !kb.includes('-') && !f.sign) out.push(`${f.place} „${f.label}“: erlaubt ${f.lo}, aber ${platform === 'iphone' ? 'die iPhone-Tastatur' : 'die Android-Tastatur'} (${f.inputmode || f.type}) hat kein Minus und es gibt keinen ±-Knopf`);
    if (n === ',' && !kb.includes(',') && !kb.includes('.')) out.push(`${f.place} „${f.label}“: Kommazahlen erlaubt, aber die Tastatur (${f.inputmode || f.type}) hat weder Komma noch Punkt`);
  }
  return out;
}
/* ---------- wie ein Mensch tippen: nur Zeichen, die die Tastatur anbietet; Minus über den ±-Knopf; Rest nur durch Einfügen ---------- */
export async function typeLikePhone(page: Page, f: InputInfo, text: string, platform: Platform): Promise<'typed' | 'untypeable'> {
  const kb = keyboardChars(f, platform);
  const el = page.locator(f.sel).first();
  const neg = text.startsWith('-') && !kb.includes('-');
  const body = neg ? text.slice(1) : text;
  if ([...body].some(c => !kb.includes(c))) return 'untypeable';
  if (neg && !f.sign) return 'untypeable';
  await el.click(); await el.fill('');
  if (body) await el.pressSequentially(body, { delay: 2 });
  // nächster Vorfahr mit ±-Knopf (Fehlerart T32: nicht nur das direkte Elternteil)
  if (neg) { await el.blur(); await el.locator('xpath=ancestor::*[*[@data-act="sign-flip"]][1]/*[@data-act="sign-flip"]').first().click(); }
  else await el.blur();
  return 'typed';
}
/** Vorgemerkte Änderungen (Leiste „Übernehmen“) übernehmen, damit sie gespeichert sind */
export async function commitStaged(page: Page) {
  const bar = page.locator('[data-stage-bar] [data-act="stage-apply"]').first();
  if (!(await bar.count()) || !(await bar.isVisible())) return;
  await bar.click(); const ok = page.locator('[data-act="stage-confirm"]').first(); await ok.click(); await expect(page.locator('[data-stage-bar]')).toHaveCount(0);
}
/** Einfügen (z. B. aus einer Nachricht): Text ersetzt den Inhalt, dann Feld verlassen */
export async function pasteInto(page: Page, f: InputInfo, text: string) {
  const el = page.locator(f.sel).first();
  await el.click(); await el.fill('');
  await page.keyboard.insertText(text);
  await el.blur();
}
/** Meldungen und Fehler mitschreiben (Meldungsfeld #toast, Seitenfehler, Konsolen-Fehler) */
export async function watchErrors(page: Page): Promise<{ errors: string[]; toasts: () => Promise<string[]>; clearToasts: () => Promise<void> }> {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push('Seitenfehler: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|favicon|status of 40[134]/i.test(m.text())) errors.push('Konsole: ' + m.text().slice(0, 200)); });
  await page.addInitScript(() => {
    const w = window as any; w.__toasts = [];
    const hook = () => { const t = document.getElementById('toast'); if (!t) return setTimeout(hook, 50); new MutationObserver(() => { if (!t.hidden && t.textContent) w.__toasts.push(t.textContent); }).observe(t, { childList: true, characterData: true, subtree: true, attributes: true }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook); else hook();
  });
  return { errors, toasts: () => page.evaluate(() => [...new Set((window as any).__toasts || [])] as string[]), clearToasts: () => page.evaluate(() => { (window as any).__toasts = []; }) };
}

/** sichtbarer Text der offenen Ebenen (App, Fenster, Unterfenster, Hinweis) für die Text-Regeln – ohne Beschriftungen von Eingabefeldern
 *  (ein Feld „Minuten“ über dem Eingabefeld ist keine leere Einheit; die Zahl steht im Feld). Gemeinsam für Anzeige-Prüfer und Zufalls-Tester. */
export function screenText(page: Page): Promise<string> {
  return page.evaluate(() => ['#app', '#sheetPanel', '#subPanel', '#toast'].map(s => {
    const e = document.querySelector(s) as HTMLElement | null; if (!e || e.offsetParent === null) return '';
    // Auftrag 57 (Fehlerart T33): die Einheit im Feld (.inp-u > .u) gehört wie die Beschriftung zum Feld – die Zahl steht im Feld
    const labels = [...e.querySelectorAll('label[for], .inp-u > .u')] as HTMLElement[]; const keep = labels.map(l => l.style.display);
    labels.forEach(l => { l.style.display = 'none'; });
    try { return e.innerText; } finally { labels.forEach((l, i) => { l.style.display = keep[i]; }); }
  }).join('\n'));
}

/* ---------- Anzeige: Überlauf (aus auftrag29-ueberlauf.spec.ts hierher verschoben, dort und im Anzeige-Prüfer genutzt) ---------- */
/* Prüfung wie layout.spec.ts: Bildschirm, Karte, eigener Kasten, Abschneiden, Wortbruch in Knöpfen/Zahlen */
export async function overflow(page: Page): Promise<string[]> {
  const found = await page.evaluate(() => {
    const W = document.documentElement.clientWidth; const out: string[] = [];
    const desc = (el: Element) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : ''} „${(el.textContent || '').trim().slice(0, 40)}“`;
    if (document.documentElement.scrollWidth > W + 1) out.push(`Seite scrollt seitlich (${document.documentElement.scrollWidth} > ${W})`);
    const hiddenIn = (el: Element) => { for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) { if (!(d as HTMLDetailsElement).open) { const sm = el.closest('summary'); if (!sm || sm.parentElement !== d) return true; } } return false; };
    const scroller = (el: Element) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const ox = getComputedStyle(p).overflowX; if (ox === 'auto' || ox === 'scroll') return p; } return null; };
    // Auftrag 54: in einem Kasten, der mit „…“ kürzt, ist Überstand gewollt (z. B. eingefasster Zahlenbereich in einer Kachel)
    const ellipsed = (el: Element) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible') return true; } return false; };
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[hidden]') || (el.closest('[aria-hidden="true"]') && el.tagName !== 'svg')) continue;
      if (hiddenIn(el)) continue;
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
      if (cs.position === 'fixed' && (r.top > window.innerHeight || r.bottom < 0)) continue;
      if (scroller(el) || ellipsed(el)) continue;
      if (r.right > W + 1 || r.left < -1) out.push(`${desc(el)} ragt heraus`);
      const card = el.parentElement && el.parentElement.closest('.card, .plan-dashboard, .plan-metric');
      // Auftrag 54: in einem abschneidenden Kasten (z. B. auf 3 Zeilen gekürzte Coach-Karte) ist ein Teil außerhalb unsichtbar, nicht herausragend
      // (wie bei Text schon bisher); der Kasten selbst wird für sich geprüft
      const clippedBy = (() => { for (let p = el.parentElement; p && p !== card && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (s.overflowY !== 'visible' || s.overflowX !== 'visible') { const pr = p.getBoundingClientRect(); if (r.bottom > pr.bottom + 1 || r.top < pr.top - 1 || r.right > pr.right + 1 || r.left < pr.left - 1) return true; } } return false; })();
      if (card && !clippedBy && cs.position !== 'fixed' && cs.position !== 'absolute') { const cr = card.getBoundingClientRect(); if (r.bottom > cr.bottom + 2 || r.top < cr.top - 2 || r.right > cr.right + 2 || r.left < cr.left - 2) out.push(`${desc(el)} ragt aus seinem Feld`); }
      if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 2 && cs.textOverflow !== 'ellipsis' && el.children.length === 0 && (el.textContent || '').trim()) out.push(`${desc(el)} schneidet Text ab`);
    }
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const par = n.parentElement; if (!par || !(n.textContent || '').trim()) continue;
      const pcs = getComputedStyle(par); if (pcs.display === 'none' || pcs.visibility === 'hidden' || par.closest('[hidden]') || hiddenIn(par)) continue;
      if (scroller(par) || pcs.overflowX !== 'visible' || ellipsed(par)) continue;
      const pr = par.getBoundingClientRect(); if (pr.width < 1) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      for (const b of Array.from(rg.getClientRects())) if (b.width > 0 && (b.right > pr.right + 2 || b.right > W + 1)) { out.push(`${desc(par)} Text läuft aus seinem Kasten`); break; }
    }
    return [...new Set(out)].slice(0, 12);
  });
  // Fix 3.23.0: auch zu schmale Textbereiche (ragen nirgends heraus, brechen aber nach fast jedem Buchstaben um)
  return [...found, ...await narrowText(page)];
}
/** Auftrag 51 (Fehlerart A5): sichtbare Bedien- und Textelemente, die einander überdecken (ohne Eltern/Kind, ohne fest stehende Leisten) */
export async function overlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sub = !(document.getElementById('sub') as HTMLElement).hidden, sheet = !(document.getElementById('sheet') as HTMLElement).hidden;
    const root = document.querySelector(sub ? '#subPanel' : sheet ? '#sheetPanel' : '#app') as HTMLElement;
    const fixedUp = (el: Element) => { for (let p: Element | null = el; p && p !== root; p = p.parentElement) { const pos = getComputedStyle(p).position; if (pos === 'fixed' || pos === 'sticky') return true; } return false; };
    const scroller = (el: Element) => { for (let p = el.parentElement; p && p !== root; p = p.parentElement) { const ox = getComputedStyle(p).overflowX; if (ox === 'auto' || ox === 'scroll') return true; } return false; };
    const hiddenIn = (el: Element) => { for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) if (!(d as HTMLDetailsElement).open && !(el.closest('summary') && el.closest('summary')!.parentElement === d)) return true; return false; };
    const els = (Array.from(root.querySelectorAll('button, a, input, select, textarea, h1, h2, h3, .pill, .chip')) as HTMLElement[]).filter(e => {
      const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
      return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && !e.closest('[hidden], [aria-hidden="true"], svg') && !hiddenIn(e) && !fixedUp(e) && !scroller(e);
    }).slice(0, 400);
    const out: string[] = []; const name = (e: Element) => `${e.tagName.toLowerCase()}${(e as HTMLElement).dataset.act ? '[' + (e as HTMLElement).dataset.act + ']' : ''} „${(e.textContent || (e as HTMLInputElement).value || '').trim().slice(0, 24)}“`;
    const R = els.map(e => e.getBoundingClientRect());
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
      if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
      const a = R[i], b = R[j]; const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w <= 2 || h <= 2) continue;
      const small = Math.min(a.width * a.height, b.width * b.height);
      if (w * h > 0.15 * small) out.push(`${name(els[i])} überdeckt ${name(els[j])} (${Math.round(w)}×${Math.round(h)} px)`);
    }
    return [...new Set(out)].slice(0, 10);
  });
}
/** Auftrag 56 (Fehlerart A5, erweitert): Text überdeckt Text. `overlaps` sah nur Knöpfe, Felder und Überschriften; zwei Textstücke
    (Wert über Beschriftung, Titel unter einem Abzeichen) fielen durch. Gemessen werden die Zeilen-Rechtecke der Texte selbst
    (nicht die Kästen), damit Einrückung und Zeilenhöhe keinen Fehlalarm geben. */
export async function textOverlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sub = !(document.getElementById('sub') as HTMLElement).hidden, sheet = !(document.getElementById('sheet') as HTMLElement).hidden;
    const root = document.querySelector(sub ? '#subPanel' : sheet ? '#sheetPanel' : '#app') as HTMLElement;
    const hiddenIn = (el: Element) => { for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) if (!(d as HTMLDetailsElement).open && !(el.closest('summary') && el.closest('summary')!.parentElement === d)) return true; return false; };
    const fixedUp = (el: Element) => { for (let p: Element | null = el; p && p !== root; p = p.parentElement) { const pos = getComputedStyle(p).position; if (pos === 'fixed' || pos === 'sticky') return true; } return false; };
    // sichtbarer Teil: an jedem abschneidenden Kasten (overflow, „…“) gekappt – auch am eigenen Kasten des Texts; ganz außerhalb = unsichtbar
    const visible = (el: Element, b: DOMRect): DOMRect | null => { let l = b.left, t = b.top, r = b.right, bo = b.bottom; for (let p: Element | null = el; p && p !== root; p = p.parentElement) { const s = getComputedStyle(p); if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { const q = p.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); r = Math.min(r, q.right); bo = Math.min(bo, q.bottom); } } return r - l > 1 && bo - t > 1 ? new DOMRect(l, t, r - l, bo - t) : null; };
    type T = { el: Element; r: DOMRect; t: string };
    const items: T[] = [];
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n && items.length < 1500; n = tw.nextNode()) {
      const el = n.parentElement; const t = (n.textContent || '').trim(); if (!el || !t) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || +cs.opacity < 0.05 || el.closest('[hidden], [aria-hidden="true"], svg, .sr-only') || hiddenIn(el) || fixedUp(el)) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      // Schriftbild statt Zeilenkasten: oben und unten je 18 % der Zeilenhöhe sind Luft (Ober- und Unterlänge), sonst gelten eng
      // gesetzte große Zahlen über ihrer Beschriftung als Überdeckung, obwohl sich nichts berührt
      for (const b0 of Array.from(rg.getClientRects())) { if (b0.width <= 1 || b0.height <= 1) continue; const k = b0.height * 0.18; const b = visible(el, new DOMRect(b0.left, b0.top + k, b0.width, b0.height - 2 * k)); if (b) items.push({ el, r: b, t }); }
    }
    const out: string[] = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j]; if (a.el === b.el) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w <= 2 || h <= 1) continue;
      out.push(`Text „${a.t.slice(0, 24)}“ überdeckt „${b.t.slice(0, 24)}“ (${Math.round(w)}×${Math.round(h)} px, bei y=${Math.round(a.r.top + scrollY)})`);
    }
    return [...new Set(out)].slice(0, 10);
  });
}
/** Auftrag 56 (Fehlerarten A21–A23): Bausteine. A21 Symbol größer als erlaubt (Symbole 20–24 px, höchstens 24; Bilder nicht breiter als
    ihr Kasten), A22 Baustein leer bzw. unsichtbar (Höhe oder Breite ≈ 0, obwohl er Inhalt hat bzw. ein Platzhalter-Balken ist),
    A23 Kennzahl kleiner als die Regel (Zahl 28–64 px, Einheit kleiner, Beschriftung darunter, bis 3 Kennzahlen nebeneinander).
    Gilt für jeden sichtbaren Bildschirm, offene Fenster und den Baukasten. */
export async function blockRules(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sub = !(document.getElementById('sub') as HTMLElement).hidden, sheet = !(document.getElementById('sheet') as HTMLElement).hidden;
    const root = document.querySelector(sub ? '#subPanel' : sheet ? '#sheetPanel' : '#app') as HTMLElement;
    const hiddenIn = (el: Element) => { for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) if (!(d as HTMLDetailsElement).open && !(el.closest('summary') && el.closest('summary')!.parentElement === d)) return true; return false; };
    const shown = (el: Element) => { if (el.closest('[hidden]') || hiddenIn(el)) return false; for (let p: Element | null = el; p && p !== root; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden') return false; } return true; };
    const name = (el: Element | null) => el ? `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}${(el.textContent || '').trim() ? ` „${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30)}“` : ''}` : '';
    const out: string[] = [];
    // A21: Symbole (Zeichnungen im 24er-Raster) und Bilder
    for (const s of Array.from(root.querySelectorAll('svg'))) {
      if (!shown(s) || s.parentElement!.closest('svg')) continue;
      const r = s.getBoundingClientRect(); const vb = (s.getAttribute('viewBox') || '').trim();
      const icon = /^0 0 (2[0-4]|1[6-9]) (2[0-4]|1[6-9])$/.test(vb);
      if (icon && (r.width > 24.5 || r.height > 24.5)) out.push(`A21 Symbol ${Math.round(r.width)}×${Math.round(r.height)} px (erlaubt 20–24) in ${name(s.parentElement)}`);
      if (icon && r.width > 0 && r.height > 0 && (r.width < 10 || r.height < 10)) out.push(`A22 Symbol nur ${Math.round(r.width)}×${Math.round(r.height)} px in ${name(s.parentElement)}`);
    }
    for (const im of Array.from(root.querySelectorAll('img'))) {
      if (!shown(im)) continue; const r = im.getBoundingClientRect(); const p = im.parentElement!.getBoundingClientRect();
      if (r.width > p.width + 1) out.push(`A21 Bild ${Math.round(r.width)} px breiter als sein Kasten (${Math.round(p.width)} px)`);
    }
    // A22: Bausteine mit Inhalt (oder Platzhalter-Balken) dürfen nicht auf ≈ 0 zusammenfallen
    const BLOCKS = '.k-tile, .k-metric, .k-metrics, .k-skel, .k-skel > i, .banner, .card, .ring, .chip, .btn, .li, .bar, .k-empty, .k-sess, .tcard, .score';
    for (const el of Array.from(root.querySelectorAll(BLOCKS))) {
      if (!shown(el)) continue; const r = el.getBoundingClientRect();
      const content = !!(el.textContent || '').trim() || !!el.querySelector('svg, img') || el.matches('.k-skel > i, .bar');
      if (content && (r.height < 4 || r.width < 4)) out.push(`A22 ${name(el)} unsichtbar (${Math.round(r.width)}×${Math.round(r.height)} px)`);
    }
    // A23: Kennzahlen
    for (const m of Array.from(root.querySelectorAll('.k-metric'))) {
      if (!shown(m)) continue;
      const b = m.querySelector('.k-mv b') as HTMLElement | null, u = m.querySelector('.k-unit') as HTMLElement | null, l = m.querySelector('.k-ml') as HTMLElement | null; if (!b) continue;
      const fs = parseFloat(getComputedStyle(b).fontSize); const num = /\d/.test(b.textContent || '');
      if (num && fs < 27.5) out.push(`A23 Kennzahl „${(b.textContent || '').trim()}“ nur ${Math.round(fs)} px (Regel: Zahl 28–64 px)`);
      if (u && parseFloat(getComputedStyle(u).fontSize) >= fs) out.push(`A23 Einheit „${(u.textContent || '').trim()}“ nicht kleiner als die Zahl`);
      if (l && l.getBoundingClientRect().top < b.getBoundingClientRect().bottom - 2) out.push(`A23 Beschriftung „${(l.textContent || '').trim()}“ nicht unter der Zahl`);
    }
    for (const row of Array.from(root.querySelectorAll('.k-metrics'))) {
      if (!shown(row)) continue; const ms = Array.from(row.children).filter(c => c.matches('.k-metric') && shown(c)); if (ms.length < 2 || ms.length > 3) continue;
      // untereinander = zwei Kennzahlen teilen sich waagerecht Platz (eine steht unter der anderen)
      const R = ms.map(c => c.getBoundingClientRect());
      if (R.some((r, i) => R.some((q, j) => j > i && Math.min(r.right, q.right) - Math.max(r.left, q.left) > 4))) out.push(`A23 ${ms.length} Kennzahlen untereinander statt nebeneinander (${name(row)})`);
    }
    return [...new Set(out)].slice(0, 12);
  });
}
/** Auftrag 55 (Fehlerart A16): verdeckt von Kopf oder Leiste. Ein Element, das ganz oben gescrollt unter dem festen Kopf liegt oder ganz
    unten gescrollt unter der Leiste bzw. ihrer Kante (body::after), ist nie ganz lesbar. Dazu: Der Kopf deckt (Text darunter nicht lesbar,
    Deckkraft mindestens 90 %), die Kante unten ist da, und beim Coach beginnt die erste ungelesene bzw. neueste Nachricht unter dem Kopf.
    Nur die Hauptansicht (#app); offene Fenster haben eigene Köpfe. Am Ende steht die Seite wieder dort, wo sie war. */
export async function covered(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    if (!(document.getElementById('sheet') as HTMLElement).hidden || !(document.getElementById('sub') as HTMLElement).hidden) return [];
    const out: string[] = []; const y0 = window.scrollY;
    const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const shown = (e: HTMLElement) => {
      const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
      if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || +cs.opacity < 0.05 || e.closest('[hidden], [aria-hidden="true"], svg')) return false;
      for (let d = e.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) if (!(d as HTMLDetailsElement).open && !(e.closest('summary') && e.closest('summary')!.parentElement === d)) return false;
      // Auftrag 56: abgeschnitten (z. B. Vorschau nach 3 Zeilen, overflow hidden) ist nicht sichtbar – sonst Fehlalarm „105 min unter der Leiste“
      for (let p = e.parentElement; p && p.id !== 'app'; p = p.parentElement) {
        const ps = getComputedStyle(p); if (ps.overflowX === 'visible' && ps.overflowY === 'visible') continue;
        const pr = p.getBoundingClientRect(); if (r.top >= pr.bottom - 1 || r.bottom <= pr.top + 1 || r.left >= pr.right - 1 || r.right <= pr.left + 1) return false;
      }
      return true;
    };
    const leaves = () => (Array.from(document.querySelectorAll('#app button, #app a, #app input, #app select, #app textarea, #app h1, #app h2, #app h3, #app p, #app span, #app b, #app li, #app .pill, #app .chip')) as HTMLElement[])
      .filter(e => (e.matches('button, a, input, select, textarea') || ((e.textContent || '').trim() && ![...e.children].some(c => (c.textContent || '').trim()))) && shown(e));
    const name = (e: Element) => `${e.tagName.toLowerCase()} „${(e.textContent || (e as HTMLInputElement).value || '').trim().replace(/\s+/g, ' ').slice(0, 30)}“`;
    const alpha = (c: string) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
    const top = document.querySelector('.top') as HTMLElement | null;
    const bar = document.querySelector('.tabbar') as HTMLElement | null; const barOn = !!bar && getComputedStyle(bar).display !== 'none';
    if (top) { const a = alpha(getComputedStyle(top).backgroundColor); if (a < 0.9) out.push(`Kopf durchsichtig (Deckkraft ${Math.round(a * 100)} %): Text darunter ist lesbar`); }
    const edge = getComputedStyle(document.body, '::after'); const edgeH = barOn && edge.content !== 'none' && edge.position === 'fixed' ? parseFloat(edge.height) || 0 : 0;
    if (barOn && !edgeH) out.push('Leiste ohne Kante: Inhalt steht lesbar neben und unter der Leiste');
    // erst messen, wenn die Seite ruhig steht (z. B. „Verbindungen“ lädt nach): Höhe 250 ms gleich, höchstens 3 s warten
    for (let t = 0, h = -1; t < 3000; t += 250) { const n = document.documentElement.scrollHeight; if (n === h) break; h = n; await new Promise(r => setTimeout(r, 250)); }
    window.scrollTo(0, 0); await frame();
    if (top) { const hb = top.getBoundingClientRect().bottom; for (const e of leaves()) { const r = e.getBoundingClientRect(); if (r.top < hb - 1 && r.bottom > 0) out.push(`ganz oben unter dem Kopf: ${name(e)}`); } }
    if (barOn) {
      window.scrollTo(0, document.documentElement.scrollHeight); await frame();
      const limit = Math.min(bar!.getBoundingClientRect().top, window.innerHeight - edgeH);
      for (const e of leaves()) { const r = e.getBoundingClientRect(); if (r.bottom > limit + 1 && r.top < window.innerHeight) out.push(`ganz unten unter der Leiste: ${name(e)}`); }
    }
    window.scrollTo(0, y0); await frame();
    return [...new Set(out)].slice(0, 10);
  });
}
/** Auftrag 55 (A16): Coach – nach dem Öffnen beginnt die erste ungelesene (sonst die neueste) Nachricht unter dem Kopf */
/** Auftrag 55 (Fehlerart A17): Regeln des Design-Systems „B neu“ (docs/design/system.md) auf dem sichtbaren Bildschirm –
    nur erlaubte Schriftgrößen, Abstände und Ecken, keine Rahmen, Kontrast (Text 4,5:1, große Zahlen 3:1), Tippflächen 44 × 44, Titel einzeilig. */
export const DS = { fonts: [11, 13, 15, 17, 22, 28, 34, 40, 48, 64], space: [0, 4, 8, 12, 16, 24, 32, 48], radii: [0, 8, 12, 16, 20] };
export async function designRules(page: Page, only?: ('font' | 'space' | 'radius' | 'border' | 'contrast' | 'tap' | 'title')[]): Promise<string[]> {
  return page.evaluate(({ DS, only }) => {
    const on = (k: string) => !only || (only as string[]).includes(k);
    const out: string[] = [];
    const sheetOpen = !(document.getElementById('sheet') as HTMLElement).hidden; const subOpen = !(document.getElementById('sub') as HTMLElement).hidden;
    const root = subOpen ? '#subPanel' : sheetOpen ? '#sheetPanel' : '#app, .top, .tabbar';
    const near = (v: number, list: number[], tol = 0.6) => list.some(x => Math.abs(v - x) <= tol);
    const shown = (e: Element) => {
      const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
      if (r.width < 1 || r.height < 1 || cs.visibility === 'hidden' || cs.display === 'none' || e.closest('[hidden], [aria-hidden="true"]:not([data-lt])')) return false;
      for (let d = e.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) if (!(d as HTMLDetailsElement).open && !(e.closest('summary') && e.closest('summary')!.parentElement === d)) return false;
      let o = 1; for (let x: Element | null = e; x; x = x.parentElement) o *= +getComputedStyle(x).opacity; return o > 0.05;
    };
    const name = (e: Element) => `${e.tagName.toLowerCase()}${e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : ''} „${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)}“`;
    const rgba = (c: string): number[] | null => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
    const lum = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const mix = (a: number[], b: number[]) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
    const bgOf = (e: Element): number[] => {
      const layers: number[][] = [];
      for (let x: Element | null = e; x; x = x.parentElement) { const c = rgba(getComputedStyle(x).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
      let base = rgba(getComputedStyle(document.body).backgroundColor) || [255, 255, 255, 1]; if (base[3] < 1) base = rgba(getComputedStyle(document.documentElement).backgroundColor) || [255, 255, 255, 1];
      for (let i = layers.length - 1; i >= 0; i--) base = mix(layers[i], base);
      return base;
    };
    const els = (Array.from(document.querySelectorAll(root.split(',').map(r => `${r.trim()}, ${r.trim()} *`).join(', '))) as Element[]).filter(e => !e.closest('svg') || e.tagName.toLowerCase() === 'svg').filter(shown);
    for (const e of els) {
      const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
      const ownText = [...e.childNodes].some(n => n.nodeType === 3 && (n.textContent || '').trim());
      if (ownText && on('font')) { const fs = parseFloat(cs.fontSize); if (!near(fs, DS.fonts) || (Math.abs(fs - 11) < 0.6 && !e.closest('.tabbar'))) out.push(`Schriftgröße ${Math.round(fs * 10) / 10} px nicht erlaubt: ${name(e)}`); }
      if (ownText && on('contrast')) {
        const fg = rgba(cs.color); if (fg && !(e as HTMLButtonElement).disabled && !e.closest('[disabled], [aria-disabled="true"]')) {
          const bg = bgOf(e); const f = mix(fg, bg); const L1 = lum(f), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
          const fs = parseFloat(cs.fontSize); const big = fs >= 22 || (fs >= 18.6 && +cs.fontWeight >= 600);
          if (ratio < (big ? 3 : 4.5) - 0.05) out.push(`Kontrast ${ratio.toFixed(1)}:1 zu gering: ${name(e)}`);
        }
      }
      if (on('space') && e.matches('.card, .list, .banner, .k-empty, .k-skel, .li, .answer, .score, .tcard')) for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] as const) { const v = parseFloat((cs as any)[p]); if (!near(v, DS.space)) { out.push(`Abstand innen ${v} px nicht erlaubt: ${name(e)}`); break; } }
      if (on('space') && e.matches('.sec')) { const v = parseFloat(cs.marginTop); if (!near(v, DS.space)) out.push(`Abschnitts-Abstand ${v} px nicht erlaubt: ${name(e)}`); }
      if (on('space') && e.matches('.stack, .k-metrics, .k-today, .row, .ds-cols')) for (const g of [cs.rowGap, cs.columnGap]) { const v = parseFloat(g); if (Number.isFinite(v) && !near(v, DS.space)) { out.push(`Lücke ${v} px nicht erlaubt: ${name(e)}`); break; } }
      if (on('radius') && e.tagName.toLowerCase() !== 'svg') { const bg = rgba(cs.backgroundColor); const rad = parseFloat(cs.borderTopLeftRadius) || parseFloat(cs.borderBottomLeftRadius);
        if (bg && bg[3] > 0.02 && r.width > 24 && rad > 0 && !near(rad, DS.radii) && rad < Math.min(r.width, r.height) / 2 - 1 && !/%/.test(cs.borderTopLeftRadius)) out.push(`Ecke ${rad} px nicht erlaubt: ${name(e)}`); }
      if (on('border') && !e.matches('input, select, textarea') && e.tagName.toLowerCase() !== 'svg') {
        const sides = (['Top', 'Right', 'Bottom', 'Left'] as const).filter(s => { const w = parseFloat((cs as any)['border' + s + 'Width']); const c = rgba((cs as any)['border' + s + 'Color']); return w >= 0.5 && (cs as any)['border' + s + 'Style'] !== 'none' && !!c && c[3] > 0.05; });
        // erlaubt (system.md): feine Trennlinie zwischen Zeilen einer Liste – nur oben oder nur unten, höchstens 1 px, und ein Nachbar gleicher Art
        const cls = e.classList[0]; const sib = (x: Element | null) => !!x && !!cls && x.classList.contains(cls);
        const sep = sides.length === 1 && (sides[0] === 'Top' || sides[0] === 'Bottom') && parseFloat((cs as any)['border' + sides[0] + 'Width']) <= 1 && (sib(e.previousElementSibling) || sib(e.nextElementSibling));
        if (sides.length && !sep) out.push(`Rahmen (${sides[0].toLowerCase()} ${parseFloat((cs as any)['border' + sides[0] + 'Width'])} px): ${name(e)}`);
      }
      if (on('tap') && e.matches('button, a[href], [data-act], summary, select, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), label.switch') && cs.display !== 'inline' && e.tagName.toLowerCase() !== 'svg' && !e.closest('.chart')) {
        if (r.height < 43.5 || r.width < 43.5) out.push(`Tippfläche ${Math.round(r.width)} × ${Math.round(r.height)} px zu klein: ${name(e)}`);
      }
      if (on('title') && e.matches('.lt, .k-title, .sheet-h h2, .sec-h h2, .top-title, .fold-sec > summary h2')) {
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.25;
        if ((e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 1 && cs.overflow !== 'visible') out.push(`Titel abgeschnitten: ${name(e)}`);
        else if (r.height > lh * 1.5) out.push(`Titel umbricht (${Math.round(r.height / lh)} Zeilen): ${name(e)}`);
      }
    }
    return [...new Set(out)].slice(0, 40);
  }, { DS, only: only || null });
}
export async function coachAnchor(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const all = [...document.querySelectorAll('.feed [data-msg]')] as HTMLElement[]; if (!all.length) return [];
    let i = all.length; while (i > 0 && all[i - 1].hasAttribute('data-unread')) i--; const t = all[Math.min(i, all.length - 1)];  // wie scrollCoachOpen
    const hb = (document.querySelector('.top') as HTMLElement).getBoundingClientRect().bottom; const r = t.getBoundingClientRect();
    return r.top < hb - 1 ? [`Coach: erste Nachricht beginnt unter dem Kopf (${Math.round(hb - r.top)} px verdeckt)`] : r.top > window.innerHeight ? ['Coach: erste Nachricht nicht im Bild'] : [];
  });
}
/** Auftrag 53 (Fehlerart A7): verzerrte Punkte und Kreise – ein Kreis im gestreckten SVG (preserveAspectRatio="none") wird zum Oval.
    Prüft jeden sichtbaren Kreis und jede runde Markierung (border-radius 50 %): Breite und Höhe dürfen höchstens 15 % auseinander liegen. */
export async function distorted(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !e.closest('[hidden]'); };
    for (const c of Array.from(document.querySelectorAll('circle, ellipse'))) {
      if (!vis(c) || c.tagName === 'ellipse') continue; const r = c.getBoundingClientRect();
      if (Math.abs(r.width - r.height) > 0.15 * Math.max(r.width, r.height)) out.push(`Kreis verzerrt (${Math.round(r.width)}×${Math.round(r.height)} px) in ${(c.closest('svg') as Element).getAttribute('class') || 'svg'}`);
    }
    for (const e of Array.from(document.querySelectorAll('.spark-dot, .dots i, .legend i'))) {
      if (!vis(e) || getComputedStyle(e).borderRadius !== '50%') continue; const r = e.getBoundingClientRect();
      if (Math.abs(r.width - r.height) > 0.15 * Math.max(r.width, r.height)) out.push(`Punkt verzerrt (${Math.round(r.width)}×${Math.round(r.height)} px)`);
    }
    return [...new Set(out)].slice(0, 8);
  });
}
/** Auftrag 53, Fehlerart W1: Fachwörter (shared/plainwords.ts) nur erklärt – Links ins Lexikon (.term) zählen als erklärt, das Lexikon selbst
    ist ausgenommen. Geprüft wird der sichtbare Text des Bildschirms bzw. Fensters als Ganzes (erklärt beim ersten Vorkommen reicht). */
export async function jargon(page: Page, place = ''): Promise<string[]> {
  if (/lexikon/.test(place)) return [];
  const text = await page.evaluate(() => ['#app', '#sheetPanel', '#subPanel'].map(s => {
    const e = document.querySelector(s) as HTMLElement | null; if (!e || e.offsetParent === null || e.querySelector('[data-lexicon], .lexicon-filters')) return '';
    // Auftrag 54 (6): ein Lexikon-Knopf, der selbst nur das Fachwort zeigt („CTL 29 / 95“), zählt nicht als Erklärung – nur Knöpfe mit
    // einfachem Wort (Fitness → Lexikon CTL) und die Begriffs-Liste [data-term-links] werden ausgeblendet
    const hide = ([...e.querySelectorAll('.term, label[for]')] as HTMLElement[]).filter(x => !x.classList.contains('term') || x.closest('[data-term-links]') || (x.textContent || '').trim() !== (x.dataset.q || '')); const keep = hide.map(l => l.style.display);
    hide.forEach(l => { l.style.display = 'none'; });
    try { return e.innerText; } finally { hide.forEach((l, i) => { l.style.display = keep[i]; }); }
  }).join('\n'));
  return jargonIssues(text);
}
/** Auftrag 53: neues Design (Vorschau) für alle folgenden Seitenaufrufe einschalten (nach seed/seedAll aufrufen) */
/** Auftrag 54: Entwurf A, B oder C (früher „neu“ = A) */
export async function useNewLook(page: Page, v: 'b' = 'b') {
  await page.addInitScript((L) => { try { const u = JSON.parse(localStorage.getItem('ec_ui') || '{}'); u.look = L; localStorage.setItem('ec_ui', JSON.stringify(u)); } catch (e) { /* privat */ } }, v);
}
/** Auftrag 55 (Fehlerart A18): ein Wort bricht mitten im Wort um, ohne Trennstrich („Erledi / gt“ im Knopf).
    Prüft jedes Wort ab 4 Buchstaben im offenen Bildschirm (bzw. Fenster): steht es auf mehr als einer Zeile, ist das ein Fund.
    In Knöpfen, Chips, Beschriftungen, Kennzahlen und Titeln ist jede Trennung ein Fund; im Fließtext ist die Silbentrennung des Browsers
    (hyphens: auto, mit Strich) erlaubt. */
export async function brokenWords(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sub = !(document.getElementById('sub') as HTMLElement).hidden, sheet = !(document.getElementById('sheet') as HTMLElement).hidden;
    const root = document.querySelector(sub ? '#subPanel' : sheet ? '#sheetPanel' : '#app') as HTMLElement;
    const out: string[] = []; const re = /[A-Za-zÄÖÜäöüß]{4,}/g;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const txt = n.textContent || ''; const el = n.parentElement; if (!el || el.closest('svg, [hidden], [aria-hidden="true"], input, textarea, pre')) continue;
      const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const ui = !!el.closest('button, .btn, .chip, .pill, .seg, .lbl, .k-ml, .k-mv, .k-title, .k-word, h1, h2, h3, summary, .tab, label');
      if (!ui && (cs.hyphens === 'auto' || (cs as any).webkitHyphens === 'auto')) continue;
      for (const m of txt.matchAll(re)) {
        const rg = document.createRange(); rg.setStart(n, m.index!); rg.setEnd(n, m.index! + m[0].length);
        const tops = new Set(Array.from(rg.getClientRects()).filter(b => b.width > 0).map(b => Math.round(b.top / 4)));
        if (tops.size > 1) out.push(`Wort getrennt: „${m[0]}“ in ${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).trim().split(/\s+/).join('.') : ''}`);
      }
    }
    return [...new Set(out)].slice(0, 10);
  });
}
/** Auftrag 55 (Fehlerart A19): eine Aufklapp-Zeile zeigt zwei Pfeile – den des Browsers („▶“) und den eigenen (.chev).
    Prüft jede sichtbare Aufklapp-Zeile im offenen Bildschirm (bzw. Fenster) mit eigenem Pfeil: der Browser-Pfeil muss aus sein
    Gemessen, nicht aus dem Stil gelesen (WebKit meldet den Stil von ::-webkit-details-marker nicht): der Browser-Pfeil steht vor dem
    ersten Inhalt der Zeile – beginnt der erste Inhalt mehr als 6 px hinter dem Innenrand, ist er da. */
export async function doubleMarker(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sub = !(document.getElementById('sub') as HTMLElement).hidden, sheet = !(document.getElementById('sheet') as HTMLElement).hidden;
    const root = document.querySelector(sub ? '#subPanel' : sheet ? '#sheetPanel' : '#app') as HTMLElement;
    const out: string[] = [];
    const firstLeft = (s: HTMLElement): number | null => {
      for (const n of Array.from(s.childNodes)) {
        if (n.nodeType === 3 && !(n.textContent || '').trim()) continue;
        const r = n.nodeType === 3 ? (() => { const rg = document.createRange(); rg.selectNodeContents(n); return rg.getClientRects()[0]; })() : (n as HTMLElement).getClientRects()[0];
        if (r && r.width > 0) return r.left;
      }
      return null;
    };
    // Auftrag 57 (Fehlerart T33): ein eigener Vorsatz (::before, z. B. „+“ vor „Weitere Werte“) ist kein Browser-Pfeil – ohne ihn messen
    const nob = document.createElement('style'); nob.textContent = '.__dm-nob::before { content: none !important; }'; document.head.appendChild(nob);
    for (const s of Array.from(root.querySelectorAll('summary')) as HTMLElement[]) {
      if (!s.querySelector('.chev') || !s.getClientRects().length || s.closest('[hidden]')) continue;
      s.classList.add('__dm-nob');
      const cs = getComputedStyle(s); const left = firstLeft(s); s.classList.remove('__dm-nob'); if (left == null) continue;
      const inner = s.getBoundingClientRect().left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
      const browserArrow = cs.direction !== 'rtl' && cs.textAlign !== 'center' && left - inner > 6;
      if (browserArrow) out.push(`Zwei Pfeile: ${(s.parentElement?.className || 'details').toString().trim().split(/\s+/)[0]} „${(s.textContent || '').trim().slice(0, 30)}“`);
    }
    nob.remove();
    return [...new Set(out)].slice(0, 10);
  });
}
/** Auftrag 55 (Fehlerart A17, Regel „Felder einer Zeile auf einer Linie“): im Raster nebeneinander stehende Eingabefelder beginnen auf derselben Höhe
    („Temperatur-Abweichung (°C)“ zweizeilig neben „Atemfrequenz“ – das Feld stand eine Zeile tiefer). */
export async function misalignedFields(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sub = !(document.getElementById('sub') as HTMLElement).hidden, sheet = !(document.getElementById('sheet') as HTMLElement).hidden;
    const root = document.querySelector(sub ? '#subPanel' : sheet ? '#sheetPanel' : '#app') as HTMLElement;
    const out: string[] = [];
    for (const g of Array.from(root.querySelectorAll('.fgrid')) as HTMLElement[]) {
      if (!g.getClientRects().length) continue;
      const rows = new Map<number, { name: string; top: number }[]>();
      for (const f of Array.from(g.children) as HTMLElement[]) {
        if (!f.classList.contains('fld') || f.classList.contains('wide') || !f.getClientRects().length) continue;
        const inp = f.querySelector('input:not([type="hidden"]), select, textarea') as HTMLElement | null; if (!inp) continue;
        const key = Math.round(f.getBoundingClientRect().top);
        const lab = (f.querySelector('label')?.textContent || '').trim().slice(0, 30);
        rows.set(key, [...(rows.get(key) || []), { name: lab, top: inp.getBoundingClientRect().top }]);
      }
      for (const r of rows.values()) if (r.length > 1) { const tops = r.map(x => x.top); if (Math.max(...tops) - Math.min(...tops) > 2) out.push(`Felder nicht auf einer Linie: ${r.map(x => `„${x.name}“`).join(' / ')}`); }
    }
    return [...new Set(out)].slice(0, 10);
  });
}
/** Auftrag 55 (Fehlerart A17, Regel „Beschriftung ganz“): Beschriftung im Ring und unter Kennzahlen wird nicht mit „…“ abgeschnitten („78 Bereitsc…“). */
export async function cutCaptions(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sub = !(document.getElementById('sub') as HTMLElement).hidden, sheet = !(document.getElementById('sheet') as HTMLElement).hidden;
    const root = document.querySelector(sub ? '#subPanel' : sheet ? '#sheetPanel' : '#app') as HTMLElement;
    const out: string[] = [];
    for (const el of Array.from(root.querySelectorAll('.ring .rv span, .k-ml')) as HTMLElement[]) {
      if (!el.getClientRects().length || el.closest('[hidden]')) continue;
      if (el.scrollWidth > el.clientWidth + 1) out.push(`Beschriftung abgeschnitten: „${(el.textContent || '').trim()}“`);
    }
    return [...new Set(out)].slice(0, 10);
  });
}
/** Auftrag 54 (Fehlerart A11): ein Zahlenbereich („137–150 bpm“, „7-9 h“, „22–25 km/h“) bricht am Strich in zwei Zeilen um.
    Sucht in jedem sichtbaren Text des offenen Bildschirms (bzw. Fensters) alle Bereiche Zahl–Zahl und prüft, ob sie auf einer Zeile stehen. */
export async function brokenRanges(page: Page): Promise<string[]> {
  return page.evaluate((U: string) => {
    const sub = !(document.getElementById('sub') as HTMLElement).hidden, sheet = !(document.getElementById('sheet') as HTMLElement).hidden;
    const root = document.querySelector(sub ? '#subPanel' : sheet ? '#sheetPanel' : '#app') as HTMLElement;
    // Auftrag 55: auch Zahl + Einheit („normal 67 / ms“) und Bereich + Einheit („7-9 / h“)
    // Auftrag 56: auch Einheiten aus mehreren Teilen („26 von 100“, „52 Schläge/min“); dieselbe Liste wie die App (NR_UNIT in web/src/util.ts)
    const out: string[] = []; const re = new RegExp(`\\d+(?:[.,:]\\d+)*(?:\\s?[-–]\\s?\\d+(?:[.,:]\\d+)*(?:\\s${U})?|\\s${U})`, 'g');
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const txt = n.textContent || ''; const el = n.parentElement; if (!el || el.closest('svg, [hidden], [aria-hidden="true"], input, textarea')) continue;
      const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      for (const m of txt.matchAll(re)) {
        const rg = document.createRange(); rg.setStart(n, m.index!); rg.setEnd(n, m.index! + m[0].length);
        const rects = Array.from(rg.getClientRects()).filter(b => b.width > 0);
        const tops = new Set(rects.map(b => Math.round(b.top / 4)));
        if (tops.size < 2) continue;
        // Auftrag 55: ein Fund nur, wenn es auf eine Zeile gepasst hätte – ist die Spalte schmaler als „133–146 bpm“, darf die Einheit in die nächste Zeile
        let box: HTMLElement | null = el; while (box && getComputedStyle(box).display.startsWith('inline')) box = box.parentElement;
        const bcs = box ? getComputedStyle(box) : null;
        const room = box && bcs ? box.clientWidth - parseFloat(bcs.paddingLeft) - parseFloat(bcs.paddingRight) : Infinity;
        const need = rects.reduce((s, b) => s + b.width, 0);
        // Auftrag 56: steht der Wert allein (Kennzahl-Zelle „26 von 100“), ist eine zu schmale Spalte selbst der Fehler
        const alone = txt.trim() === m[0].trim() && (el.textContent || '').trim() === m[0].trim();
        if (need <= room - 1 || alone) out.push(`„${m[0]}“ bricht um in „${txt.trim().slice(0, 50)}“`);
      }
    }
    return [...new Set(out)].slice(0, 10);
  }, NR_UNIT);
}
