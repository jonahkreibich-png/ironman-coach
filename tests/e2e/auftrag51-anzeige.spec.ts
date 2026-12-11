/* Auftrag 51, Anzeige-Prüfer (Fehlerart A1–A5, docs/fehlerarten.md). Alle Bildschirme (aus main.ts) und Fenster zum Eintragen,
   auf kleinem (iPhone SE, 375 × 667) und großem Bildschirm (430 × 932), hell und dunkel, in WebKit (iPhone):
   - Texte: undefined, NaN, null, Infinity, [object Object], leere Einheit, unmögliche Werte (Regel: tests/helpers/anzeige-regeln.ts)
   - Darstellung: nichts ragt heraus oder wird abgeschnitten (overflow), kein gequetschter Text (narrowText, squeezedText), nichts überdeckt
     sich (overlaps). Kontrast: auftrag35-kontrast.spec.ts (gemessen auf allen Bildschirmen, hell und dunkel). */
import { test, expect } from './storage-harness';
import { PLACES, seedAll, overflow, overlaps, watchErrors, badText, screenText } from './pruefer';
import { squeezedText } from './helpers';

const SIZES = [{ name: 'iPhone SE', width: 375, height: 667 }, { name: 'groß', width: 430, height: 932 }];
for (const size of SIZES) for (const dark of [false, true]) {
  test(`Auftrag 51 Anzeige-Prüfer: ${size.name}, ${dark ? 'dunkel' : 'hell'}`, async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'Anzeige wird in WebKit (iPhone) geprüft');
    test.setTimeout(420000);
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    const w = await watchErrors(page);
    await seedAll(page);
    const problems: string[] = [];
    for (const pl of PLACES) {
      await pl.open(page);
      const text = await screenText(page);
      const o1 = await overflow(page); const o2 = await squeezedText(page); const o3 = await overlaps(page);
      for (const p of [...badText(text), ...o1, ...o2, ...o3]) problems.push(`${pl.name}: ${p}`);
      await page.keyboard.press('Escape').catch(() => {});
    }
    expect([...new Set(problems)]).toEqual([]);
    expect(w.errors).toEqual([]);
  });
}
