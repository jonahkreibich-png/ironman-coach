/* Auftrag 55 (Fehlerart A20): Änderung über einem Diagramm als rohe Zahl („Gesunken um 446 in 3 Wochen“ – Sekunden einer Prognose,
   die Karte sagt „7 min schneller“). Eine Stelle: meaningLine (shared/meaning.ts); Trends geben je Format eine Änderungs-Formatierung mit (DELTA). */
import { describe, it, expect } from 'vitest';
import { meaningLine, DELTA_FMT as DELTA, VALUE_FMT } from '../../shared/meaning';
const FMT_KEYS = () => Object.keys(VALUE_FMT);

const pts = (a: number, b: number) => [{ date: '2026-11-26', v: a }, { date: '2026-12-17', v: b }];
const ser = { key: 'v' };

describe('Auftrag 55 – Änderung über dem Diagramm im Format der Werte (A20)', () => {
  it('Prognose-Zeit: Minuten statt roher Sekunden', () => {
    expect(meaningLine(pts(7166, 6720), ser, { fmt: (v: number) => String(v), fmtDelta: DELTA.time })).toBe('Gesunken um 7 min in 3 Wochen');
    expect(DELTA.time(42)).toBe('42 s');
    expect(DELTA.time(4000)).toBe('1 h 7 min');
    expect(DELTA.pace(12)).toBe('12 s/km');
    expect(DELTA.pace100(75)).toBe('1:15 /100 m');
  });
  it('jedes Werte-Format der Trends hat eine Änderungs-Formatierung (keine rohe Zahl)', () => {
    for (const k of FMT_KEYS()) { expect(DELTA[k], k).toBeTypeOf('function'); expect(DELTA[k](446), k).toMatch(/\D/); }
  });
  it('ohne Änderungs-Formatierung, aber mit eigenem Werte-Format: keine Zahl statt einer falschen', () => {
    expect(meaningLine(pts(7166, 6720), ser, { fmt: (v: number) => String(v) })).toBe('Gesunken in 3 Wochen');
    expect(meaningLine(pts(40, 44), ser, {})).toBe('Gestiegen um 4 in 3 Wochen');
  });
});
