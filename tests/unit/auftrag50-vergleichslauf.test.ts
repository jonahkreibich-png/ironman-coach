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
