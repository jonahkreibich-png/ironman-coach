/* Auftrag 51, Feld-Prüfer (Fehlerart F1–F4 in docs/fehlerarten.md). Läuft bei jedem vollen Lauf, in WebKit (iPhone) und Chromium (Android).
   1. Findet alle Eingabefelder selbst (alle Bildschirme aus main.ts und die Fenster zum Eintragen) – keine eigene Liste je Feld.
   2. Tastatur: lässt die Bildschirmtastatur (inputmode/type) alle erlaubten Werte zu? Minus (Grenze unter 0 → ±-Knopf), Komma,
      Ziffern bei Zeiten (Doppelpunkt kommt von selbst). Jedes Zahlenfeld braucht Grenzen aus shared/validate.ts (data-lo/data-hi).
   3. Echte Eingabe nur mit Tasten, die die Tastatur hat (Rest durch Einfügen): leer, Grenzwerte, knapp außerhalb, negativ, Komma und
      Punkt, sehr groß, Buchstaben, Leerzeichen, Einfügen mit Einheit. Erwartet: kein Absturz, gültig → bleibt stehen (auch nach dem
      Neuladen), ungültig → verständliche Meldung und alter Wert. */
import { test, expect } from './storage-harness';
import { type Page } from '@playwright/test';
import { PLACES, seedAll, collectInputs, keyboardProblems, typeLikePhone, pasteInto, watchErrors, commitStaged, type InputInfo, type Platform } from './pruefer';
import { INPUTS, sessionInputSpec } from '../../shared/validate';
import { SPORT_FIELDS } from '../../shared/fields';

const platformOf = (browserName: string): Platform => browserName === 'webkit' ? 'iphone' : 'android';
const de = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');

test('Auftrag 51 Feld-Prüfer: jedes Eingabefeld hat eine passende Tastatur (iPhone und Android)', { tag: '@nur-chromium' }, async ({ page, browserName }) => {
  // Tastatur-Modell gilt für beide Plattformen, gesammelt einmal (Markierung @nur-chromium, Fehlerart T20)
  test.setTimeout(240000);
  await seedAll(page);
  const all: InputInfo[] = [];
  for (const pl of PLACES) { await pl.open(page); all.push(...await collectInputs(page, pl.name)); await page.keyboard.press('Escape').catch(() => {}); }
  const problems = [...new Set(all.flatMap(f => [...keyboardProblems(f, 'iphone'), ...keyboardProblems(f, 'android')]))];
  // jede Feld-Definition mit erlaubten Werten unter 0 wurde gefunden und hat das Minus (vollständig aus shared/validate.ts abgeleitet)
  const negKeys = new Set<string>();
  for (const sp of Object.keys(SPORT_FIELDS)) for (const f of SPORT_FIELDS[sp]) { const s = sessionInputSpec(sp, f.key); if (s && s.min < 0) negKeys.add(f.key); }
  for (const g of Object.values(INPUTS)) for (const [k, s] of Object.entries(g)) if (s.min < 0) negKeys.add(k);
  const seenNeg = new Set(all.filter(f => f.lo != null && f.lo < 0 && f.sign).map(f => f.key));
  for (const k of negKeys) if (!seenNeg.has(k)) problems.push(`Feld „${k}“ erlaubt Werte unter 0, wurde aber nirgends mit ±-Knopf gefunden`);
  console.log(`Feld-Prüfer: ${all.length} Felder an ${PLACES.length} Orten, davon ${all.filter(f => f.numeric).length} Zahl/Zeit, ${all.filter(f => f.sign).length} mit ±`);
  expect(problems).toEqual([]);
});

/* Selbsttest: der Prüfer erkennt die gemeldeten Fehler (Temperatur bis 3.39.0: inputmode decimal, Minimum -30, kein ±) */
test('Auftrag 51 Feld-Prüfer erkennt den Minus-Fehler und ein Zahlenfeld ohne Grenzen', { tag: '@nur-chromium' }, async ({ browserName }) => {
  // reine Logik (Markierung @nur-chromium, Fehlerart T20)
  const base: InputInfo = { sel: '#fd-temp', place: 'Einheit', label: 'Temperatur', type: 'text', inputmode: 'decimal', lo: -30, hi: 50, int: false, tf: null, kb: null, sign: false, key: 'temp', numeric: true };
  expect(keyboardProblems(base, 'iphone').join()).toMatch(/kein Minus/);
  expect(keyboardProblems({ ...base, sign: true }, 'iphone')).toEqual([]);
  expect(keyboardProblems({ ...base, inputmode: 'numeric', lo: 0, sign: false }, 'iphone').join()).toMatch(/weder Komma/);
  expect(keyboardProblems({ ...base, lo: null, hi: null }, 'iphone').join()).toMatch(/ohne Grenzen/);
  expect(keyboardProblems({ ...base, lo: null, hi: null, tf: 'pace' }, 'iphone')).toEqual([]);
});

/* Auftrag 57 (Fehlerart T32): der Prüfer findet den ±-Knopf wie die App – auch wenn das Feld in einer Hülle steckt (Einheit im Feld) */
test('Auftrag 51 Feld-Prüfer findet den ±-Knopf bei jeder Bauweise des Felds', { tag: '@nur-chromium' }, async ({ page }) => {
  const inp = (id: string) => `<input class="inp" id="${id}" type="text" inputmode="decimal" data-lo="-30" data-hi="50" data-k="${id}">`;
  const btn = '<button type="button" data-act="sign-flip">±</button>';
  await page.setContent(`<div id="sub" hidden></div><div id="sheet" hidden></div><div id="app">
    <span class="sign-wrap">${inp('direkt')}${btn}</span>
    <span class="sign-wrap"><span class="inp-u"><span class="u">°C</span>${inp('huelle')}</span>${btn}</span>
    <span>${inp('ohne')}</span><span>${btn}</span></div>`);
  const got = Object.fromEntries((await collectInputs(page, 'Selbsttest')).map(f => [f.sel, f.sign]));
  expect(got).toEqual({ '#direkt': true, '#huelle': true, '#ohne': false });
});

/* echte Eingabe je Zahlenfeld mit Grenzen */
interface Case { name: string; text: string; ok: boolean | null; paste?: boolean }
function cases(f: InputInfo): Case[] {
  const lo = f.lo!, hi = f.hi!; const step = f.int ? 1 : Math.max(0.1, Math.min(1, (hi - lo) / 100));
  const mid = f.int ? Math.round((lo + hi) / 2) : Math.round((lo + hi) / 2 * 10) / 10;
  const out: Case[] = [
    { name: 'leer', text: '', ok: true },
    { name: 'untere Grenze', text: de(lo), ok: true },
    { name: 'obere Grenze', text: de(hi), ok: true },
    { name: 'knapp unter der Grenze', text: de(lo - step), ok: false },
    { name: 'knapp über der Grenze', text: de(hi + step), ok: false },
    { name: 'sehr groß', text: '99999999', ok: false },
    { name: 'Buchstaben (eingefügt)', text: 'abc', ok: false, paste: true },
    { name: 'Leerzeichen (eingefügt)', text: ` ${de(mid)} `, ok: true, paste: true }
  ];
  if (lo >= 0) out.push({ name: 'negativ (eingefügt)', text: '-5', ok: lo <= -5 ? true : false, paste: true });
  else out.push({ name: 'negativ mit ±', text: de(Math.max(lo, -Math.min(5, Math.abs(lo)))), ok: true });
  if (!f.int) { const v = Math.round(((lo + hi) / 2 + 0.5) * 10) / 10; out.push({ name: 'Komma', text: de(v), ok: true }, { name: 'Punkt (eingefügt)', text: String(v), ok: true, paste: true }); }
  return out;
}
/** ist das Feld sichtbar als falsch markiert (Rand in Fehlerfarbe)? */
const markedRed = (page: Page, sel: string) => page.evaluate(s => { const el = document.querySelector(s) as HTMLElement | null; if (!el) return false; const a = getComputedStyle(el).borderTopColor; el.removeAttribute('aria-invalid'); const b = getComputedStyle(el).borderTopColor; el.setAttribute('aria-invalid', 'true'); return a !== b; }, sel);
const fieldState = (page: Page, sel: string) => page.evaluate(s => { const el = document.querySelector(s) as HTMLInputElement | null; return el ? { v: el.value, bad: el.getAttribute('aria-invalid') === 'true' } : null; }, sel);

for (const pl of PLACES.filter(p => !p.name.startsWith('/?go=') || ['/?go=zonen', '/?go=profil', '/?go=essen', '/?go=ausruestung', '/?go=beruecksichtigungen', '/?go=einstellungen', '/?go=coachset'].includes(p.name))) {
  test(`Auftrag 51 Feld-Prüfer, echte Eingabe: ${pl.name}`, async ({ page, browserName }) => {
    test.setTimeout(300000);
    const platform = platformOf(browserName);
    const w = await watchErrors(page);
    await seedAll(page);
    await pl.open(page);
    const fields = (await collectInputs(page, pl.name)).filter(f => f.lo != null && f.hi != null && f.sel && !f.tf);
    const problems: string[] = [];
    const keep: Array<[InputInfo, string]> = [];
    for (const f of fields) {
      for (const c of cases(f)) {
        if (!(await page.locator(f.sel).count())) { await pl.open(page); if (!(await page.locator(f.sel).count())) { problems.push(`${f.label}: Feld nach dem Speichern verschwunden`); break; } }
        const before = await fieldState(page, f.sel);
        await w.clearToasts();
        let how: string;
        if (c.paste) { await pasteInto(page, f, c.text); how = 'eingefügt'; }
        else { how = await typeLikePhone(page, f, c.text, platform); if (how === 'untypeable') { if (c.ok !== false) problems.push(`${f.label} (${c.name} „${c.text}“): mit der ${platform}-Tastatur nicht eintippbar`); continue; } }
        // ungültig und nicht eintippbar: die Tastatur verhindert den Fehler (kein Fund)
        await page.waitForTimeout(30);
        const after = await fieldState(page, f.sel); const toasts = await w.toasts();
        const said = toasts.join(' ');
        if (c.ok === true) {
          if (after && after.bad) problems.push(`${f.label} (${c.name} „${c.text}“): gültig, aber als Fehler markiert (${said})`);
          else if (c.text.trim() !== '' && after && after.v.trim() === '' ) problems.push(`${f.label} (${c.name} „${c.text}“): gültiger Wert verschwunden`);
        } else if (c.ok === false) {
          const told = !!said || (after && after.bad);
          if (!told) problems.push(`${f.label} (${c.name} „${c.text}“): ungültig, aber keine Meldung`);
          else if (said && !/\d|bitte|zwischen|nicht|ungültig/i.test(said)) problems.push(`${f.label} (${c.name}): Meldung unverständlich („${said}“)`);
          // ungültiger Wert darf nur stehen bleiben, wenn das Feld sichtbar als falsch markiert ist (rot umrandet)
          if (after && before && after.v !== before.v && after.v === c.text && !(after.bad && await markedRed(page, f.sel))) problems.push(`${f.label} (${c.name} „${c.text}“): ungültiger Wert bleibt unmarkiert stehen`);
        }
        if (/NaN|undefined|null|Infinity/.test((after && after.v) || '')) problems.push(`${f.label} (${c.name}): Feld zeigt „${after!.v}“`);
      }
      // zum Schluss ein gültiger Wert, der nach dem Neuladen wieder da sein muss
      const lo = f.lo!, hi = f.hi!; const v = f.int ? Math.round(lo + (hi - lo) * 0.37) : Math.round((lo + (hi - lo) * 0.37) * 10) / 10;
      if (await page.locator(f.sel).count()) { await typeLikePhone(page, f, de(v), platform); keep.push([f, de(v)]); }
    }
    if (pl.save) await pl.save(page);
    await commitStaged(page);
    if (keep.length) {
      await page.waitForTimeout(300);
      await page.reload(); await pl.open(page);
      for (const [f, v] of keep) {
        const st = await fieldState(page, f.sel);
        if (!st) continue; // Feld gehört zu einem Zustand, der nach dem Neuladen nicht offen ist
        const num = (s: string) => parseFloat(s.replace(/\s/g, '').replace(',', '.'));
        if (!(Math.abs(num(st.v) - num(v)) < 1e-6)) problems.push(`${f.label}: „${v}“ eingetragen, nach dem Neuladen „${st.v}“`);
        else if (/\d\.\d/.test(st.v)) problems.push(`${f.label}: zeigt „${st.v}“ mit Punkt statt Komma`);
      }
    }
    expect([...new Set(problems)], `${fields.length} Felder geprüft`).toEqual([]);
    expect(w.errors).toEqual([]);
  });
}

/* Fehlerart F5 (Zufalls-Tester, Startwert 79691135): ein Datumsfeld nimmt in Safari eingetippten Unsinn („999999“) an – vorher stürzte
   z. B. „Essen“ ab („Bereich konnte nicht geladen werden“). Jetzt prüft main.ts jedes Datumsfeld an einer Stelle. Hier: alle Datumsfelder
   an allen Orten, Unsinn eintippen → Meldung, kein Absturz, kein kaputter Bereich. Chromium lässt solche Werte gar nicht zu. */
test('Auftrag 51 Feld-Prüfer: Datumsfelder mit Unsinn (alle Orte)', { tag: '@nur-webkit' }, async ({ page, browserName }) => {
  // nur Safari nimmt eingetippten Unsinn im Datumsfeld an (Markierung @nur-webkit, Fehlerart T20)
  test.setTimeout(600000);
  const w = await watchErrors(page);
  await seedAll(page);
  const problems: string[] = []; let n = 0;
  // alle Bildschirme und Fenster mit Datum (Einheit und Ablauf haben keins)
  for (const pl of PLACES.filter(p => !/^(Einheit|Ablauf)/.test(p.name))) {
    await pl.open(page);
    const dates = page.locator('#app input[type="date"]:visible, #sheetPanel input[type="date"]:visible, #subPanel input[type="date"]:visible');
    const count = await dates.count();
    for (let i = 0; i < count; i++) {
      if (i >= await dates.count()) break;
      const el = dates.nth(i);
      await w.clearToasts();
      try { await el.fill('999999'); } catch { continue; } // Browser lässt den Wert nicht zu
      await el.dispatchEvent('change'); n++;
      await page.waitForTimeout(50);
      if (await page.locator('[data-failed]').count()) { problems.push(`${pl.name}: Datumsfeld ${i + 1} „999999“ → Bereich kaputt`); await pl.open(page); continue; }
      if (!(await w.toasts()).some(s => /Datum/.test(s))) problems.push(`${pl.name}: Datumsfeld ${i + 1} „999999“ ohne Meldung`);
    }
    await page.keyboard.press('Escape').catch(() => {});
  }
  console.log(`Datumsfelder geprüft: ${n}`);
  expect(n).toBeGreaterThan(0);
  expect(problems).toEqual([]);
  expect(w.errors).toEqual([]);
});
