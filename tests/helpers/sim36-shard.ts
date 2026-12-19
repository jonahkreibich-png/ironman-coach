/* Auftrag 36: ein Teil (Shard) der großen Simulation – Vitest verteilt Dateien auf Worker, darum je Teil eine kleine Datei (tests/sim).
   Auftrag 54 (5): dieselbe Simulation mit Wahrheits-Abgleich (tests/helpers/sim54.ts): Lauf, Rad, Schwimmen und Extras werden wie ein
   Mensch eingetragen (Uhr, Gesamtwerte, Tempo, Abschnitte, Wiederholungen) und jeden Tag gegen die Wahrheit geprüft. Kein zweiter Lauf daneben. */
import { describe, test, expect } from 'vitest';
import fs from 'node:fs';
import { users36 } from './sim36';
import { simulate54 } from './sim54';

export const SIM36_SHARDS = 18;
/** Schnappschüsse für die iPhone-Tage (tests/e2e/auftrag54-sim.spec.ts): alle 8 Wochen und am letzten Tag */
export const SIM54_SNAP_DIR = 'test-results/sim54-snap';
export function sim36Shard(n: number) {
  const ONLY = process.env.SIM36_ONLY ? new Set(process.env.SIM36_ONLY.split(',')) : null;
  // lange Nutzer zuerst verteilen, damit alle Teile etwa gleich lange brauchen
  const all = users36().map((u, i) => ({ u, i })).sort((a, b) => b.u.weeks - a.u.weeks || a.i - b.i).map(x => x.u);
  const mine = all.filter((u, i) => i % SIM36_SHARDS === n && (!ONLY || ONLY.has(u.id)));
  describe(`Auftrag 36/54: große Simulation mit Wahrheits-Abgleich, Teil ${n + 1}/${SIM36_SHARDS}`, () => {
    if (n === 0) test('mindestens 30 verschiedene Nutzer, 12–24 Monate', () => { const u = users36(); expect(u.length).toBeGreaterThanOrEqual(30); expect(u.every(x => x.weeks >= 52 && x.weeks <= 104)).toBe(true); });
    for (const u of mine) test(`${u.id}: ${u.weeks} Wochen`, async () => {
      const t0 = Date.now();
      const r54 = await simulate54(u, { snapEvery: 56, snapDir: SIM54_SNAP_DIR });
      const r = r54.sim;
      fs.mkdirSync('test-results/sim36', { recursive: true });
      const sim54 = { entered: r54.entered, extras: r54.extras, ways: r54.ways, checks: r54.checks, findings: r54.findings, snaps: r54.snaps };
      fs.writeFileSync(`test-results/sim36/${u.id}.json`, JSON.stringify({ ...r, label: u.label, weeks: u.weeks, wallMs: Date.now() - t0, sim54 }, null, 1));
      expect(r.failures).toEqual([]);
      expect(r.dcNight).toEqual({});
      expect(r.dcAfter).toEqual({});
      expect(r.days).toBe(u.weeks * 7);
      // Wahrheits-Abgleich: keine Befunde (Fehlalarme zählen als Fehler); geprüft wurde wirklich etwas
      expect(Object.fromEntries(Object.entries(r54.findings).map(([k, v]) => [k, v.examples]))).toEqual({});
      expect(r54.entered).toBeGreaterThan(10);
      expect(r54.checks.Summen).toBe(r54.checks.Belastung);
    }, 1_800_000);
  });
}
