/* Auftrag 50: Vergleichslauf vor dem Veröffentlichen – jede Abweichung alt/neu muss erklärt sein, sonst Release-Stopp. */
import { test, expect } from 'vitest';
// @ts-ignore reines JS
import { diffRuns, explain } from '../../scripts/vergleichslauf.mjs';
import fs from 'node:fs';

test('Abweichungen werden je Nutzer und Schlüssel gefunden, gleiche Werte nicht', () => {
  const alt = { 1: { '2026-12-05 a | Soll': 'Schwimmen 1.750 m', Scores: 'swim 40' }, 2: { x: 1 } };
  const neu = { 1: { '2026-12-05 a | Soll': 'Schwimmen 1.800 m', Scores: 'swim 40' }, 2: { x: 1, y: 2 } };
  expect(diffRuns(alt, neu)).toEqual([{ user: '1', key: '2026-12-05 a | Soll', alt: 'Schwimmen 1.750 m', neu: 'Schwimmen 1.800 m' }, { user: '2', key: 'y', alt: '–', neu: 2 }]);
});
test('nur ausdrücklich erklärte Abweichungen gelten als geklärt', () => {
  const d = diffRuns({ 1: { 'a | Soll': 1, 'b | Soll': 1 } }, { 1: { 'a | Soll': 2, 'b | Soll': 2 } });
  const r = explain(d, [{ muster: '^Nutzer 1 a \\| Soll$', grund: 'gewollt' }]);
  expect(r.filter((x: any) => !x.grund).map((x: any) => x.key)).toEqual(['b | Soll']);
});
test('Erklärungen der aktuellen Version sind gültig (Muster und Grund)', () => {
  const v = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
  const f = `docs/vergleich/${v}.json`;
  if (!fs.existsSync(f)) return;
  for (const x of JSON.parse(fs.readFileSync(f, 'utf8'))) { expect(() => new RegExp(x.muster)).not.toThrow(); expect(String(x.grund)).toMatch(/^(gewollt|Fehler behoben): /); }
});
// Auftrag 51: Erklärung mit genauer Ersetzung – gilt nur, wenn sonst nichts anders ist
test('Erklärung mit „ersetze“ deckt nur genau diese Textänderung', () => {
  const k = '2026-10-14 w5 | Coach-Bewertung';
  const alt = { 1: { [k]: 'aaaaaaaaaaaa Rad: 35 min, ca. 215 W (geschätzt, ohne Wattmessung), Puls 130.' }, 2: { [k]: 'bbbbbbbbbbbb Rad: 35 min, ca. 215 W (geschätzt, ohne Wattmessung), Puls 130.' } };
  const neu = { 1: { [k]: 'cccccccccccc Rad: 35 min, ca. 215 W (ungenau), Puls 130.' }, 2: { [k]: 'dddddddddddd Rad: 35 min, ca. 215 W (ungenau), Puls 131.' } };
  const r = explain(diffRuns(alt, neu), [{ muster: 'Coach-Bewertung$', grund: 'gewollt: Wort', ersetze: [['\\(geschätzt, ohne Wattmessung\\)', '(ungenau)']] }]);
  expect(r.map((x: any) => [x.user, !!x.grund])).toEqual([['1', true], ['2', false]]);
});
// Auftrag 51 (3.42.0): Ersatz, der rechnet – nur die richtige Differenz gilt als erklärt
test('Erklärung mit rechnendem Ersatz („=> …“) prüft die Zahl nach', () => {
  const k = '2026-10-29 w3 | Coach-Bewertung';
  const alt = { 1: { [k]: 'aaaaaaaaaaaa Rad: 32 min. Nur 32 von 45 min. Dauer passt: 56 von 55 min.' }, 2: { [k]: 'bbbbbbbbbbbb Rad: 32 min. Nur 32 von 45 min. Dauer passt: 56 von 55 min.' } };
  const neu = { 1: { [k]: 'cccccccccccc Rad: 32 min. 13 min kürzer als geplant. Dauer passt (1 min länger als geplant).' }, 2: { [k]: 'dddddddddddd Rad: 32 min. 12 min kürzer als geplant. Dauer passt (1 min länger als geplant).' } };
  const rule = { muster: 'Coach-Bewertung$', grund: 'gewollt: Dauer', ersetze: [['Dauer passt: (\\d+) von (\\d+) min\\.', "=> `Dauer passt (${Math.abs(n[1] - n[2])} min ${n[1] < n[2] ? 'kürzer' : 'länger'} als geplant).`"], ['Nur (\\d+) von (\\d+) min', '=> `${n[2] - n[1]} min kürzer als geplant`']] };
  const r = explain(diffRuns(alt, neu), [rule]);
  expect(r.map((x: any) => [x.user, !!x.grund])).toEqual([['1', true], ['2', false]]);
});
