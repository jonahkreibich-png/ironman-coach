/* Auftrag 57 (Punkt 7): Felder und Lagen im Design „B neu“ – Prüfer für die ganze Art (docs/fehlerarten.md A24, A25):
   A24 Felder: alle 44 px hoch (auch Auswahl), Einheit rechts im Feld (nicht in Klammern in der Beschriftung), keine Überlappung,
       Felder einer Reihe auf gleicher Höhe, nichts verschiebt sich beim Tippen (Hinweis-/Fehlerplatz reserviert), zwei Spalten auch auf dem SE.
   A25 Lagen: eine Karte je Lage, zugeklappt nur Lage, Meter, Pace; Felder erst aufgeklappt.
   Dazu: Heute zeigt eine erledigte Einheit als Kennzahlen ohne „Erledigt“-Knopf; Trend-Blatt unter 3 Werten ohne Linie; Score „von 100“ einmal. */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { seed, open, TODAY } from './helpers';
import { useNewLook, misalignedFields, DS } from './pruefer';

const DEVICES = [['SE', 375, 667], ['15 Pro', 393, 852]] as const;
const SID = 'a57-swim';
async function seedSwim(page: Page, done = true) {
  await seed(page, { extra: (d: any) => {
    const day = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.date === TODAY);
    day.sessions.unshift({ id: SID, sport: 'swim', title: 'Schwimmen Technik', plannedMinutes: 50 });
    if (done) d.sessions = { ...(d.sessions || {}), [SID]: { completed: true, rpe: 5, metrics: { min: '45', meters: '1500', crawlM: '1000', pace100: '2:05', spl: '17', dps: '1,47', breastM: '500', paceBreast: '2:40', breastSpl: '9', hr: '138' } } };
  } });
  await useNewLook(page);
}
async function openFields(page: Page) {
  await open(page, '/?go=heute');
  await page.locator(`[data-act="sess-open"][data-sid="${SID}"]`).first().click();
  await expect(page.locator('#sheetPanel [data-fields="swim"]')).toBeVisible();
  await page.evaluate(() => { const t = document.querySelector('#sheetPanel details.totals') as HTMLDetailsElement; t.open = true; t.querySelectorAll(':scope details.more').forEach(d => { (d as HTMLDetailsElement).open = true; }); });
}
/** alle sichtbaren Felder: Höhe, Überlappung, Einheit im Feld, Spalten */
async function fieldIssues(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('details:not([open]) > :not(summary)'); };
    const inputs = Array.from(document.querySelectorAll('#sheetPanel .fgrid input.inp, #sheetPanel .fgrid select.inp')).filter(vis) as HTMLElement[];
    for (const i of inputs) { const h = Math.round(i.getBoundingClientRect().height); if (h !== 44) out.push(`Höhe ${h} px: ${i.id}`); }
    // gleiche Form für alle Felder (WebKit zeichnete die Auswahl „Beckenlänge“ im eigenen Stil: grauer Rahmen, kleine Ecken – beim Ansehen der Bilder gefunden)
    const ref = inputs.find(i => i.tagName === 'INPUT');
    if (ref) { const rs = getComputedStyle(ref); for (const i of inputs) { const cs = getComputedStyle(i);
      if (cs.borderTopWidth !== rs.borderTopWidth || cs.borderTopLeftRadius !== rs.borderTopLeftRadius || cs.backgroundColor !== rs.backgroundColor || (i.tagName === 'SELECT' && cs.appearance !== 'none')) out.push(`andere Form: ${i.id} (Rahmen ${cs.borderTopWidth}, Ecke ${cs.borderTopLeftRadius}, ${cs.appearance})`); } }
    for (let a = 0; a < inputs.length; a++) for (let b = a + 1; b < inputs.length; b++) {
      const x = inputs[a].getBoundingClientRect(), y = inputs[b].getBoundingClientRect();
      if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) out.push(`überlappt: ${inputs[a].id} / ${inputs[b].id}`);
    }
    for (const u of Array.from(document.querySelectorAll('#sheetPanel .inp-u > .u')).filter(vis) as HTMLElement[]) {
      const inp = u.parentElement!.querySelector('input')!.getBoundingClientRect(), r = u.getBoundingClientRect();
      if (r.top < inp.top - 1 || r.bottom > inp.bottom + 1 || r.right > inp.right + 1) out.push(`Einheit nicht im Feld: ${u.textContent}`);
    }
    for (const l of Array.from(document.querySelectorAll('#sheetPanel .fgrid .fld > label')).filter(vis) as HTMLElement[]) {
      // sichtbarer Text (die Einheit für Vorleser, .u-sr, ist unsichtbar und zählt nicht)
      const c = l.cloneNode(true) as HTMLElement; c.querySelectorAll('.u-sr').forEach(x => x.remove()); const vis2 = (c.textContent || '').trim(); if (/\((m|km|min|bpm|W|%|\/100 m|\/km|spm|ms|cm|g|l|°C)\)/.test(vis2)) out.push(`Einheit in der Beschriftung: ${vis2}`);
    }
    for (const g of Array.from(document.querySelectorAll('#sheetPanel .fgrid')).filter(vis) as HTMLElement[]) {
      const cols = getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length; const n = Array.from(g.children).filter(c => c.classList.contains('fld') && !c.classList.contains('wide')).length;
      if (n >= 2 && cols < 2) out.push(`nur eine Spalte (${n} Felder)`);
    }
    return out;
  });
}
// Lage jedes Felds relativ zum Pace-Feld (das Fenster darf beim Antippen scrollen, die Felder untereinander dürfen sich nicht verschieben).
// Nur sichtbare Felder: in einem zugeklappten Bereich („Mehr: Uhrzeit“) hat ein Feld keine feste Lage, Chromium und WebKit melden dort
// trotzdem eine Höhe – das war ein Fehlalarm (2–4 px), kein Sprung für den Nutzer (docs/fehlerarten.md T22).
// Bis 1 px gilt als gleich: nach dem Scrollen rastert Chromium Bruchteile neu (445,73 → 445,42 px); ein Hinweis, der schiebt, wären ~18 px.
// Erst messen, wenn das Aufklappen fertig ist: der Inhalt eines aufgeklappten Bereichs gleitet 4 px herein (k-fade-in); mitten in der
// Bewegung gemessen sah das wie ein Sprung beim Tippen aus (Fehlalarm unter Last, docs/fehlerarten.md T22). Endlose Animationen zählen nicht.
const settled = (page: Page) => page.evaluate(() => Promise.race([new Promise(r => setTimeout(r, 1500)), Promise.all(document.getAnimations().filter(a => (a.effect as KeyframeEffect | null)?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => null)))]).then(() => true));
const positions = async (page: Page) => { await settled(page); return positionsNow(page); };
const positionsNow = (page: Page) => page.evaluate(() => { const ref = document.getElementById('fd-pace100')!.getBoundingClientRect(); return Array.from(document.querySelectorAll('#sheetPanel .fgrid input.inp')).map(i => { const r = i.getBoundingClientRect(); return r.height && !i.closest('details:not([open]) > :not(summary)') ? { id: i.id, x: r.left - ref.left, y: r.top - ref.top } : null; }).filter(Boolean) as { id: string; x: number; y: number }[]; });
const moved = (a: { id: string; x: number; y: number }[], b: { id: string; x: number; y: number }[]) => {
  const out: string[] = []; const m = new Map(b.map(p => [p.id, p]));
  for (const p of a) { const q = m.get(p.id); if (!q) out.push(`${p.id} fehlt`); else if (Math.abs(p.x - q.x) > 1 || Math.abs(p.y - q.y) > 1) out.push(`${p.id}: ${Math.round(p.x)}/${Math.round(p.y)} → ${Math.round(q.x)}/${Math.round(q.y)}`); }
  if (b.length !== a.length) out.push(`Anzahl ${a.length} → ${b.length}`);
  return out;
};

for (const [dev, w, h] of DEVICES) {
  test(`A57 Felder B neu (${dev}): 44 px, Einheit im Feld, keine Überlappung, zwei Spalten, nichts verschiebt sich beim Tippen`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await seedSwim(page); await openFields(page);
    await page.evaluate(() => document.querySelectorAll('#sheetPanel details[data-stroke]').forEach(d => { (d as HTMLDetailsElement).open = true; }));
    expect(await fieldIssues(page)).toEqual([]);
    expect(await misalignedFields(page)).toEqual([]);
    // Tippen in der Pace (Hinweis „= 2 min 10 s …“ erscheint) und wieder raus: alle anderen Felder bleiben, wo sie waren
    const before = await positions(page);
    const pace = page.locator('#sheetPanel #fd-pace100'); await pace.click(); await pace.fill(''); await pace.pressSequentially('210', { delay: 5 });
    const typing = await positions(page);
    expect(before.length).toBeGreaterThan(10);
    expect(moved(before, typing), 'beim Tippen').toEqual([]);
    await pace.blur(); await page.waitForTimeout(200);
    await page.evaluate(() => { const t = document.querySelector('#sheetPanel details.totals') as HTMLDetailsElement; t.open = true; t.querySelectorAll('details').forEach(d => { (d as HTMLDetailsElement).open = true; }); });
    expect(await fieldIssues(page)).toEqual([]);
    // Gegenprobe: ein Hinweis, der wieder Platz im Fluss nimmt (wie vor A57), muss als Sprung erkannt werden
    await page.addStyleTag({ content: '#sheetPanel .fgrid .tf-hint { position: static !important; height: auto !important; } #sheetPanel .fgrid > .fld { padding-bottom: 0 !important; } #sheetPanel .fgrid .fld:not(:focus-within) .tf-hint { display: none !important; }' });
    const b2 = await positions(page); await pace.click(); await pace.pressSequentially('5', { delay: 5 });
    expect(moved(b2, await positions(page)).length, 'Gegenprobe: schiebender Hinweis').toBeGreaterThan(0);
  });
}

test('A57 Lagen B neu: eine Karte je Lage, zugeklappt Lage, Meter und Pace; neu dazugenommene Lage offen', async ({ page }) => {
  await seedSwim(page); await openFields(page);
  const brust = page.locator('#sheetPanel details[data-stroke="breast"]');
  await expect(brust).toHaveCount(1);
  await expect(brust).not.toHaveAttribute('open', '');
  await expect(brust.locator('summary')).toContainText('Brust'); await expect(brust.locator('[data-stroke-sum]')).toHaveText('500 m · 2:40 /100 m');
  await expect(brust.locator('input').first()).toBeHidden();
  await brust.locator('summary').click(); await expect(brust.locator('#fd-breastM')).toBeVisible();
  // neue Lage: offen, Fokus im ersten Feld
  await page.locator('#sheetPanel [data-act="stroke-add"][data-s="back"]').click();
  const back = page.locator('#sheetPanel details[data-stroke="back"]');
  await expect(back).toHaveAttribute('open', ''); await expect(back.locator('input').first()).toBeFocused();
  // Brust bleibt offen, während man in Rücken tippt (Neuzeichnen klappt nichts zu)
  await back.locator('input').first().pressSequentially('200', { delay: 5 }); await back.locator('input').first().blur();
  await expect(brust).toHaveAttribute('open', '');
});

test('A57 Heute B neu: erledigte Einheit als Kennzahlen, Häkchen statt „Erledigt“-Knopf', async ({ page }) => {
  await seedSwim(page); await open(page, '/?go=heute');
  const card = page.locator(`[data-sess-card="${SID}"]`);
  await expect(card.locator('[data-done-mark]')).toBeVisible();
  await expect(card.locator('[data-act="sess-toggle"]')).toHaveCount(0);
  await expect(card.locator('[data-done-line] [data-metric]')).toHaveCount(3);
  await expect(card.locator('[data-done-line]')).toContainText('1.500');
});

// Auftrag 57 (Punkt 5): erledigte Einheit in der Plan-Liste – gemachte Dauer, dahinter klein und grau „von 50“ nur bei Abweichung; beide Designs
for (const nl of [false, true]) test(`A57 Plan-Zeile erledigt (${nl ? 'B neu' : 'Bisher'}): „45 min von 50“, gleiche Dauer ohne „von“`, async ({ page }) => {
  await seed(page, { extra: (d: any) => {
    const day = d.plan.weeks.flatMap((w: any) => w.days).find((x: any) => x.date === TODAY);
    day.sessions.unshift({ id: SID, sport: 'swim', title: 'Schwimmen Technik', plannedMinutes: 50 }, { id: 'a57-same', sport: 'bike', title: 'Lockere Ausfahrt', plannedMinutes: 40 });
    d.sessions = { ...(d.sessions || {}), [SID]: { completed: true, rpe: 5, metrics: { min: '45', meters: '1500' } }, 'a57-same': { completed: true, rpe: 4, metrics: { min: '40', km: '16' } } };
  } });
  if (nl) await useNewLook(page);
  await open(page, '/?go=plan');
  const day = page.locator(`.cday.open[data-day="${TODAY}"]`); await expect(day).toBeVisible();
  const m = day.locator(`.pr-b[data-sid="${SID}"] .pr-m`);
  await expect(m).toHaveText(/^45 min\s*von 50$/);
  const of = m.locator('.pr-of'); await expect(of).toHaveText('von 50');
  const st = await of.evaluate(e => { const a = getComputedStyle(e), b = getComputedStyle(e.parentElement!); return { fs: parseFloat(a.fontSize), pfs: parseFloat(b.fontSize), c: a.color, pc: b.color, fw: +a.fontWeight, pfw: +b.fontWeight }; });
  // die Dauer steht schon in der kleinsten Schrift der Skala (B neu 13 px, 11 px nur Tab-Leiste; Entscheidung 986): „von“ gleich groß, aber grau und dünn
  expect(st.fs, 'nicht größer als die Dauer').toBeLessThanOrEqual(st.pfs);
  expect(st.fw, 'dünner als die Dauer').toBeLessThan(st.pfw);
  if (nl) expect(DS.fonts, `Schriftgröße ${st.fs} px in der Skala (Fehlerart A17)`).toContain(Math.round(st.fs * 10) / 10);
  expect(st.c, 'grau, nicht wie die Dauer').not.toBe(st.pc);
  const same = day.locator('.pr-b[data-sid="a57-same"] .pr-m');
  await expect(same).toHaveText('40 min'); await expect(same.locator('.pr-of')).toHaveCount(0);
  // „45 min“ bricht nicht um, „von 50“ steht darunter und bleibt in der Zeile
  const lay = await m.evaluate(e => { const r = document.createRange(); r.selectNodeContents(e.firstChild!); const tops = new Set(Array.from(r.getClientRects()).map(x => Math.round(x.top)));
    const o = e.querySelector('.pr-of')!.getBoundingClientRect(), d = r.getBoundingClientRect(), row = e.closest('.pr')!.getBoundingClientRect();
    return { lines: tops.size, below: o.top >= d.bottom - 2, inside: o.right <= row.right + 1 && o.bottom <= row.bottom + 1 }; });
  expect(lay).toEqual({ lines: 1, below: true, inside: true });
});

test('A57 Score-Blatt: „von 100“ nur einmal; Kennzahlen ohne gleiche Werte', async ({ page }) => {
  await seed(page); await useNewLook(page); await open(page, '/?go=fortschritt');
  await page.locator('[data-act="score-open"]').first().click();
  const sh = page.locator('#sheetPanel [data-score-sheet]'); await expect(sh).toBeVisible();
  const txt = await sh.locator('.ts-head, [data-ts-stats], [data-ts-change]').allInnerTexts();
  expect(txt.join(' ').match(/von 100/g) || []).toHaveLength(1);
  const vals = await sh.locator('[data-ts-stats] .ts-stat b').allInnerTexts();
  expect(new Set(vals).size).toBe(vals.length);
});
