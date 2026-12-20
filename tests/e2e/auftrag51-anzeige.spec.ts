/* Auftrag 51, Anzeige-Prüfer (Fehlerart A1–A5, docs/fehlerarten.md). Alle Bildschirme (aus main.ts) und Fenster zum Eintragen,
   auf kleinem (iPhone SE, 375 × 667) und großem Bildschirm (430 × 932), hell und dunkel, in WebKit (iPhone):
   - Texte: undefined, NaN, null, Infinity, [object Object], leere Einheit, unmögliche Werte (Regel: tests/helpers/anzeige-regeln.ts)
   - Darstellung: nichts ragt heraus oder wird abgeschnitten (overflow), kein gequetschter Text (narrowText, squeezedText), nichts überdeckt
     sich (overlaps). Kontrast: auftrag35-kontrast.spec.ts (gemessen auf allen Bildschirmen, hell und dunkel). */
import { test, expect } from './storage-harness';
import { PLACES, seedAll, overflow, overlaps, watchErrors, badText, screenText, distorted, useNewLook, jargon, brokenRanges, covered, brokenWords, doubleMarker } from './pruefer';
import { squeezedText } from './helpers';

const SIZES = [{ name: 'iPhone SE', width: 375, height: 667 }, { name: 'groß', width: 430, height: 932 }];
// Auftrag 53: für das bisherige und das neue Design (Vorschau in der Test-Umgebung); dazu verzerrte Punkte (A7) und Fachwörter ohne Erklärung (W1)
// Auftrag 54 (6): Entwürfe A/B/C; Auftrag 55: nur noch Bisher und „B neu“ (Ersatz für A und C: auftrag55-design.spec.ts)
for (const look of ['alt', 'b'] as const) for (const size of SIZES) for (const dark of [false, true]) {
  test(`Auftrag 51 Anzeige-Prüfer: ${size.name}, ${dark ? 'dunkel' : 'hell'}${look !== 'alt' ? `, Entwurf ${look.toUpperCase()}` : ''}`, { tag: '@nur-webkit' }, async ({ page, browserName }) => {
    // Anzeige wird in WebKit (iPhone) geprüft (Markierung @nur-webkit, Fehlerart T20)
    test.setTimeout(420000);
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    const w = await watchErrors(page);
    await seedAll(page);
    if (look !== 'alt') await useNewLook(page, look);
    const problems: string[] = [];
    for (const pl of PLACES) {
      await pl.open(page);
      const text = await screenText(page);
      const o1 = await overflow(page); const o2 = await squeezedText(page); const o3 = await overlaps(page); const o4 = await distorted(page); const o5 = await jargon(page, pl.name); const o6 = await brokenRanges(page);
      // Auftrag 55 (A16): nichts bleibt unter Kopf oder Leiste (Coach beim Öffnen: auftrag55-design.spec.ts)
      const o7 = await covered(page);
      // Auftrag 55 (A18): kein Wort mitten im Wort getrennt
      const o8 = await brokenWords(page);
      // Auftrag 55 (A19): keine Aufklapp-Zeile mit zwei Pfeilen
      const o9 = await doubleMarker(page);
      for (const p of [...badText(text), ...o1, ...o2, ...o3, ...o4, ...o5, ...o6, ...o7, ...o8, ...o9]) problems.push(`${pl.name}: ${p}`);
      await page.keyboard.press('Escape').catch(() => {});
    }
    expect([...new Set(problems)]).toEqual([]);
    expect(w.errors).toEqual([]);
  });
}
