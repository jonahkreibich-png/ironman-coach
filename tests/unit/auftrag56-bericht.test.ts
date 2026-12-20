/* Auftrag 56 (R1): Bericht-Prüfer – genannte Dateien müssen existieren, jedes „ja“ braucht einen Beleg. Gegenprobe mit dem alten Bericht. */
import { test, expect } from 'vitest';
// @ts-ignore – reines JS-Skript
import { pathsIn, currentSection, unprovedYes, checkReport } from '../../scripts/bericht-pruefen.mjs';

const has = (set: string[]) => (p: string) => set.includes(p);
test('Pfade finden (Code, Links, frei), Adressen nicht', () => {
  expect(pathsIn('Bilder: `docs/design/a56/se.png`, [Test](tests/e2e/x.spec.ts) und https://stamio-test.pages.dev/a/b.png').sort()).toEqual(['docs/design/a56/se.png', 'tests/e2e/x.spec.ts']);
});
test('nur der aktuelle Auftrag zählt', () => {
  expect(currentSection('# Auftrag 56\nneu\n# Auftrag 55\nalt')).toBe('# Auftrag 56\nneu');
});
test('Gegenprobe: alter Bericht (A55) – fehlende Bilder und „ja“ ohne Beleg werden gemeldet', () => {
  const md = '# Auftrag 55\nBilder: `docs/design/a55/vergleich.png`\n\n| Prüfung | Heute |\n|---|---|\n| Titel eine Zeile | ja |\n';
  const bad = checkReport('ERGEBNIS.md', () => md, (p: string) => p === 'ERGEBNIS.md');
  expect(bad.some((b: string) => /Datei fehlt: docs\/design\/a55\/vergleich.png/.test(b))).toBe(true);
  expect(bad.some((b: string) => /„ja“ ohne Beleg/.test(b))).toBe(true);
});
test('mit Bild und Prüfer-Test über der Tabelle: grün', () => {
  const md = '# Auftrag 56\nPrüfer: `tests/e2e/auftrag56-durchgang.spec.ts`, Bild `docs/design/a56/se.png`\n\n| Prüfung | Heute |\n|---|---|\n| Titel eine Zeile | ja |\n';
  expect(checkReport('ERGEBNIS.md', () => md, has(['ERGEBNIS.md', 'tests/e2e/auftrag56-durchgang.spec.ts', 'docs/design/a56/se.png']))).toEqual([]);
  expect(unprovedYes('| a | ja |', () => false)).toHaveLength(1);
});
