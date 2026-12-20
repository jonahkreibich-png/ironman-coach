import { type Page, expect } from '@playwright/test';
// @ts-ignore – reines JS ohne Typen
import { makeDemo } from '../../fixtures/demo.mjs';

export const TODAY = '2026-10-14'; // ein Mittwoch
export const TOMORROW = '2026-10-15';
export const YESTERDAY = '2026-10-13';

/* Lädt den erfundenen Demo-Datensatz in den Speicher und friert die Uhr auf heute 7:30 ein. */
export async function seed(page: Page, opts: { today?: string; time?: string; extra?: (d: any) => void; noPlan?: boolean } = {}) {
  const today = opts.today || TODAY;
  const demo = makeDemo(today);
  if (opts.extra) opts.extra(demo);
  const plan = demo.plan; const state = { ...demo }; delete (state as any).plan;
  await page.addInitScript(([p, s, noPlan]) => {
    if (!sessionStorage.getItem('__seeded')) {
      localStorage.clear();
      if (!noPlan) { localStorage.setItem('ec_plan', p as string); localStorage.setItem('ec_state_v2', s as string); }
      // „Neu in dieser Version“ gilt als gesehen (eigener Test prüft das Fenster)
      localStorage.setItem('ec_ui', JSON.stringify({ seenRelease: '9.9.9' }));
      sessionStorage.setItem('__seeded', '1');
    }
  }, [JSON.stringify(plan), JSON.stringify(state), !!opts.noPlan]);
  await page.clock.setFixedTime(new Date(`${today}T${opts.time || '07:30'}:00+02:00`));
  return demo;
}
export async function open(page: Page, path = '/') {
  await page.goto(path);
  await expect(page.locator('#app')).not.toBeEmpty();
}
export async function stored(page: Page): Promise<any> {
  await expect(page.locator('#storage-status')).toHaveAttribute('data-status','saved');
  return page.evaluate(() => JSON.parse(localStorage.getItem('ec_state_v2') || 'null'));
}
/* Auftrag 19 (Plan-Tab C): Einheit im Plan öffnen – Woche wählen und den Tag aufklappen, falls er zu ist */
export async function openPlanSession(page: Page, sid: string) {
  const at = await page.evaluate(id => {
    const p = JSON.parse(localStorage.getItem('ec_plan') || '{"weeks":[]}');
    for (let i = 0; i < p.weeks.length; i++) for (const d of p.weeks[i].days) if ((d.sessions || []).some((s: any) => s.id === id)) return { week: i, date: d.date };
    return null;
  }, sid);
  if (!at) throw new Error('Einheit nicht im Plan: ' + sid);
  const btn = page.locator(`[data-act="sess-open"][data-sid="${sid}"]`);
  if (!(await btn.count())) await page.locator(`[data-act="plan-week"][data-i="${at.week}"]`).click();
  if (!(await btn.count())) await page.locator(`.cday-h[data-date="${at.date}"]`).click();
  await btn.first().click();
}

/* Auftrag 48: Feld unter „Weitere Werte“ – wie ein Mensch erst aufklappen */
export async function reveal(page: Page, sel: string) {
  const el = page.locator(sel).first();
  if (await el.isVisible()) return el;
  const sum = el.locator('xpath=ancestor::details[@data-more-values][1]/summary');
  if (await sum.count()) await sum.click();
  await expect(el).toBeVisible();
  return el;
}

/* Ausschliesslich synthetische Testdaten: neuen kanonischen Speicher mit aktualisieren. */
export async function writeStored(page: Page, state: any) {
 await page.evaluate(async value => {
  const d=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('stamio-durable-storage',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  await new Promise<void>((resolve,reject)=>{const tx=d.transaction('values','readwrite');tx.objectStore('values').put(JSON.stringify(value),'ec_state_v2');tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);});
  localStorage.setItem('ec_state_v2',JSON.stringify(value));
 },state);
}

/* Fix 3.23.0: Textbereiche dürfen nicht zu schmal werden. Die Überlauf-Tests prüften nur, ob etwas über einen Rand ragt – ein auf 38 px
   geschrumpfter Titel (bricht nach fast jedem Buchstaben um, Karte über 500 px hoch) ragt nirgends heraus. Hier: jeder sichtbare Text
   ab 12 Zeichen darf nicht auf 3 oder mehr Zeilen mit weniger als 7 Zeichen pro Zeile umbrechen (Breite) – dann ist auch der Kasten
   unnötig hoch (Höhe). Die Meldung nennt die Elternkette mit Breiten, damit man sieht, wer den Platz wegnimmt.
   Wird von layout.spec.ts und auftrag29-ueberlauf.spec.ts mitgeprüft. */
export async function narrowText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const desc = (el: Element) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : ''} „${(el.textContent || '').trim().slice(0, 40)}“`;
    const short = (el: Element) => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ':' + Math.round(el.getBoundingClientRect().width);
    const hiddenIn = (el: Element) => { for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) { if (!(d as HTMLDetailsElement).open) { const sm = el.closest('summary'); if (!sm || sm.parentElement !== d) return true; } } return false; };
    /* Auftrag 55: Zahl und Einheit stehen in <span class="nr"> (nowrapRanges). Ein Satz besteht dann aus mehreren Textstücken;
       gemessen wird das ganze Stück aus Text und .nr-Hüllen, sonst zählt ein kurzes Stück über mehrere Zeilen als „zu schmal“. */
    const isNr = (x: Node | null) => !!x && x.nodeType === 1 && (x as Element).classList.contains('nr');
    const inRun = (x: Node | null) => !!x && (x.nodeType === 3 || isNr(x));
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const unit: Node = n.parentElement && isNr(n.parentElement) ? n.parentElement : n;
      if (inRun(unit.previousSibling)) continue;
      const texts: Node[] = [];
      for (let x: Node | null = unit; x && inRun(x); x = x.nextSibling) { if (x.nodeType === 3) texts.push(x); else texts.push(...Array.from(x.childNodes).filter(c => c.nodeType === 3)); }
      const par = unit.parentElement; const txt = texts.map(x => x.textContent || '').join('').replace(/\s+/g, ' ').trim();
      if (!par || txt.replace(/ /g, '').length < 12 || par.closest('svg, [hidden], [aria-hidden="true"]') || hiddenIn(par)) continue;
      const cs = getComputedStyle(par); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const rg = document.createRange();
      const rects = texts.flatMap(x => { rg.selectNodeContents(x); return Array.from(rg.getClientRects()); }).filter(b => b.width > 0 && b.height > 0);
      const lines = new Set(rects.map(b => Math.round(b.top / 4))).size;
      if (lines < 3 || txt.length / lines >= 7) continue;
      const bw = Math.round(Math.max(...rects.map(b => b.right)) - Math.min(...rects.map(b => b.left)));
      const chain: string[] = []; for (let p: Element | null = par.parentElement, i = 0; p && p !== document.body && i < 3; p = p.parentElement, i++) chain.push(short(p));
      out.push(`${desc(par)} Text in zu schmalem Bereich (${bw} px breit, ${lines} Zeilen; in ${chain.join(' < ')})`);
    }
    return [...new Set(out)].slice(0, 10);
  });
}
/* Auftrag 46: Der Größen-Test aus dem Heute-Fix für alle Karten und Fenster in jedem Zustand: bricht ein Textblock auf 3 oder mehr Zeilen um,
   muss sein Bereich mindestens 60 % der Karte (bzw. des Fensters) breit sein – sonst nimmt ihm ein Nachbar (Abzeichen, Knopf) den Platz weg.
   Nicht gemeint: Spalten in Tabellen und Rastern, Chat-Blasen und kurze Beschriftungen. */
export async function squeezedText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = []; const vis = (el: Element) => { const b = el.getBoundingClientRect(); const c = getComputedStyle(el); return b.width > 0 && b.height > 0 && c.visibility !== 'hidden' && c.display !== 'none'; };
    const root = (Array.from(document.querySelectorAll('#subPanel, #sheetPanel')) as HTMLElement[]).find(p => vis(p) && !p.closest('[hidden]')) || document.querySelector('main')!;
    /* Auftrag 55: Text mit <span class="nr"> (Zahl + Einheit) zählt als ein Stück; gleich breite Spalten eines Rasters (display:grid mit
       2 oder mehr etwa gleich breiten Spalten, z. B. Prognose heute | Wettkampftag) sind wie .grid/.cols nicht gemeint, ebenso die Prognose-Tabelle .ptable (Kopfzeile, Spalten heute | Wettkampftag). Ein schmales
       Symbol neben breitem Text ist kein gleiches Raster und wird weiter geprüft. */
    const isNr = (x: Node) => x.nodeType === 1 && (x as Element).classList.contains('nr');
    const longRun = (el: Element) => { let run = '', best = 0; for (const n of Array.from(el.childNodes)) { if (n.nodeType === 3 || isNr(n)) run += n.textContent || ''; else run = ''; best = Math.max(best, run.trim().length); } return best; };
    const inColumns = (el: Element, card: Element) => { for (let p = el.parentElement; p && p !== card; p = p.parentElement) { const c = getComputedStyle(p); if (c.display !== 'grid') continue; const w = c.gridTemplateColumns.trim().split(/\s+/).map(parseFloat).filter(x => x > 0); if (w.length >= 2 && Math.max(...w) / Math.min(...w) < 1.5) return true; } return false; };
    const leaf = Array.from(root.querySelectorAll('div, span, p, b')).filter(el => vis(el) && !isNr(el) && longRun(el) >= 25 && !el.closest('table, .ptable, svg, .grid, .fgrid, .cols, button, .pill, .chip, [aria-hidden="true"]'));
    for (const el of leaf) {
      const card = el.closest('[data-kopf], .card, .li, .banner, .session-hero') as HTMLElement | null; if (!card || !vis(card) || inColumns(el, card)) continue;
      const rg = document.createRange(); rg.selectNodeContents(el); const rects = Array.from(rg.getClientRects()).filter(b => b.width > 0);
      const lines = new Set(rects.map(b => Math.round(b.top / 6))).size; if (lines < 3) continue;
      const block = (getComputedStyle(el).display === 'inline' ? el.parentElement! : el).getBoundingClientRect(); const cs = getComputedStyle(card);
      const inner = card.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (block.width / inner < 0.6) out.push(`${(el.textContent || '').trim().slice(0, 50)} – ${Math.round(block.width / inner * 100)} % von ${card.className || card.tagName}, ${lines} Zeilen`);
    }
    return [...new Set(out)].slice(0, 10);
  });
}
/* Fix 3.23.0: offene Radeinheit mit Aufbau (spec) und einem der längsten Titel aus echten Plänen – nur mit spec erscheint der Umschalter
   „Minuten | km“. Die Demo-Daten haben keine Lauf-/Radeinheit mit spec, darum sahen die Überlauf-Tests den Umschalter nie. */
export function longBikeSession(id = 'long-bike') {
  return { id, sport: 'bike', title: 'Lockere Ausfahrt 45 min (Gravelbike), mit Kadenz-Blöcken', plannedMinutes: 45, zone: 'Zone 2',
    spec: { sport: 'bike', kind: 'long', variant: 'mit Kadenz-Blöcken', ctx: { runThrSec: 300, lthrRun: 170, lthrBike: 160, bikeKmh: 30, bikeName: 'Gravelbike' },
      steps: [{ part: 'warm', min: 10, zone: 1 }, { part: 'main', min: 25, zone: 2, note: 'darin 5×5 min mit hoher Trittfrequenz (100+), dazwischen normal' }, { part: 'cool', min: 10, zone: 1 }] } };
}
