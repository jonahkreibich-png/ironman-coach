/* Auftrag 54 (Fehlerart A12 „Zeit mit 60“): 119,6 s wurde an mehreren Stellen zu „1:60“ (eigene Kopien von Minuten:Sekunden, die erst
   die Sekunden runden). Eine Stelle: mmss/hhmm in shared/i18n.ts. Prüfer für die ganze Art:
   1) kein Quelltext formatiert Minuten:Sekunden selbst mit Math.round(x % 60) auf einem ungerundeten Wert (neue Kopien fallen hier auf),
   2) die Anzeige-Regel A12 (tests/helpers/anzeige-regeln.ts) meldet „…:60“ auf allen Bildschirmen und in der Simulation. */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { mmss, hhmm } from '../../shared/i18n';
import { badText } from '../helpers/anzeige-regeln';

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(dir, e.name)) : /\.ts$/.test(e.name) ? [path.join(dir, e.name)] : []);
}

describe('Auftrag 54 – Zeitformat ohne „:60“ (A12)', () => {
  it('mmss und hhmm runden zuerst', () => {
    expect(mmss(119.6)).toBe('2:00');
    expect(mmss(59.5)).toBe('1:00');
    expect(hhmm(3599.7)).toBe('1:00:00');
  });
  it('kein eigener Minuten:Sekunden-Formatierer im Code (Math.round(x % 60) auf ungerundetem Wert)', () => {
    const hits: string[] = [];
    for (const f of [...files('shared'), ...files('server/src'), ...files('web/src')]) {
      const lines = fs.readFileSync(f, 'utf8').split('\n');
      lines.forEach((l, i) => { const m = /String\(Math\.round\((\w+) % 60\)\)\.padStart/.exec(l); if (m && !new RegExp(`\\b${m[1]} = Math\\.round\\(`).test(l)) hits.push(`${f}:${i + 1}`); });
    }
    expect(hits).toEqual([]);
  });
  it('Anzeige-Regel A12 erkennt „1:60“ und „1 h 60 min“, nicht aber gültige Zeiten', () => {
    expect(badText('Tempo 1:60 /100 m')).toHaveLength(1);
    expect(badText('Dauer 1 h 60 min')).toHaveLength(1);
    expect(badText('Tempo 2:00 /100 m · 12:59 Uhr · 1:59:60 nie')).toHaveLength(1);
    expect(badText('Tempo 2:00 /100 m, 16:30 Uhr, 5:06 /km')).toEqual([]);
  });
});
describe('Auftrag 54 – Anzeige-Regel A15 „Name doppelt“ (Fehlerart P10)', () => {
  it('erkennt denselben Namensteil zweimal hintereinander, nicht aber normale Aufzählungen', () => {
    expect(badText('Schwimmen: Grundlage · kurze schnelle Stücke, kurze schnelle Stücke (1.000 m)')).toHaveLength(1);
    expect(badText('Technik, Pyramide, Pyramide')).toHaveLength(1);
    expect(badText('Schwimmen: Grundlage · Technik, kurze schnelle Stücke (1.000 m)')).toEqual([]);
    expect(badText('Laufen, Radfahren, Schwimmen · 2 × 10 min, 2 × 10 min locker')).toEqual([]);
  });
});
describe('Auftrag 54 – Aufzählungen ohne doppelten Namen (A15)', () => {
  it('joinDe fasst gleiche Einträge zusammen', async () => {
    const { joinDe } = await import('../../shared/coach/texts');
    expect(joinDe(['Lockerer Lauf 30 min', 'Lockerer Lauf 30 min'])).toBe('2× Lockerer Lauf 30 min');
    expect(joinDe(['Kraft 30 min', 'Lockerer Lauf 30 min', 'Kraft 30 min'])).toBe('2× Kraft 30 min und Lockerer Lauf 30 min');
    expect(badText(`Heute: ${joinDe(['Lockerer Lauf 30 min', 'Lockerer Lauf 30 min', 'Schwimmen 40 min'])}.`)).toEqual([]);
  });
});
