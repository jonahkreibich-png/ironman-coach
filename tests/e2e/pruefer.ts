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
    await expect(page.locator('#sheetPanel [data-kopf-plan]')).toBeVisible(); await openAll(page);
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
        int: ds.int === '1', tf: ds.tfkind || null, kb: ds.kb || null, sign: !!(el.parentElement && el.parentElement.querySelector('[data-act="sign-flip"]')), key: ds.k || ds.f || ds.q || null,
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
  if (neg) { await el.blur(); await page.locator(f.sel).first().locator('xpath=..').locator('[data-act="sign-flip"]').click(); }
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
    const labels = [...e.querySelectorAll('label[for]')] as HTMLElement[]; const keep = labels.map(l => l.style.display);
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
export async function useNewLook(page: Page, v: 'a' | 'b' | 'c' = 'a') {
  await page.addInitScript((L) => { try { const u = JSON.parse(localStorage.getItem('ec_ui') || '{}'); u.look = L; localStorage.setItem('ec_ui', JSON.stringify(u)); } catch (e) { /* privat */ } }, v);
}
/** Auftrag 54 (Fehlerart A11): ein Zahlenbereich („137–150 bpm“, „7-9 h“, „22–25 km/h“) bricht am Strich in zwei Zeilen um.
    Sucht in jedem sichtbaren Text des offenen Bildschirms (bzw. Fensters) alle Bereiche Zahl–Zahl und prüft, ob sie auf einer Zeile stehen. */
export async function brokenRanges(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sub = !(document.getElementById('sub') as HTMLElement).hidden, sheet = !(document.getElementById('sheet') as HTMLElement).hidden;
    const root = document.querySelector(sub ? '#subPanel' : sheet ? '#sheetPanel' : '#app') as HTMLElement;
    const out: string[] = []; const re = /\d+(?:[.,:]\d+)*\s?[-–]\s?\d+(?:[.,:]\d+)*/g;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const txt = n.textContent || ''; const el = n.parentElement; if (!el || el.closest('svg, [hidden], [aria-hidden="true"], input, textarea')) continue;
      const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      for (const m of txt.matchAll(re)) {
        const rg = document.createRange(); rg.setStart(n, m.index!); rg.setEnd(n, m.index! + m[0].length);
        const tops = new Set(Array.from(rg.getClientRects()).filter(b => b.width > 0).map(b => Math.round(b.top / 4)));
        if (tops.size > 1) out.push(`„${m[0]}“ bricht um in „${txt.trim().slice(0, 50)}“`);
      }
    }
    return [...new Set(out)].slice(0, 10);
  });
}
