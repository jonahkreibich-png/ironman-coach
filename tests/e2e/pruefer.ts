/* Auftrag 51: Prüfer für ganze Fehlerarten (gemeinsam für Feld-, Anzeige- und Zufalls-Prüfer). Liste der Fehlerarten: docs/fehlerarten.md.
   - Orte: alle Tabs und Unterseiten (aus web/src/main.ts gelesen, ein neuer Bildschirm läuft automatisch mit) und die Fenster, in denen
     man etwas einträgt (Einheit je Sportart, Morgenwerte, Ziel mit Strecke, Ablauf-Satz).
   - Tastatur-Modell iPhone/Android: welche Zeichen eine Bildschirmtastatur je inputmode überhaupt anbietet.
   - Text-Regeln für kaputte Anzeigen (undefined, NaN, leere Einheit, unmögliche Werte) – dieselbe Regel für Bildschirme und Simulationen. */
import { type Page, expect } from '@playwright/test';
import fs from 'node:fs';
import { seed, openPlanSession, TODAY } from './helpers';
export { BAD_TEXT, badText } from '../helpers/anzeige-regeln';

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
