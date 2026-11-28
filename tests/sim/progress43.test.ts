/* Auftrag 43: Steigerung nach echten Ergebnissen – Simulation 6 bis 24 Monate je Profil (tests/helpers/progress43-sim.ts) */
import { describe, test, expect } from 'vitest';
import fs from 'node:fs';
import { progUsers, simulateProgress } from '../helpers/progress43-sim';

describe('Auftrag 43: Steigerung 6–24 Monate', () => {
  for (const u of progUsers()) test(`${u.id}: ${u.months} Monate`, () => {
    const t0 = Date.now(); const r = simulateProgress(u);
    fs.mkdirSync('test-results/progress43', { recursive: true });
    fs.writeFileSync(`test-results/progress43/${u.id}.json`, JSON.stringify({ ...r, label: u.label, months: u.months, wallMs: Date.now() - t0 }, null, 1));
    expect(r.failures.slice(0, 15)).toEqual([]);
    expect(r.events.filter(e => e.result !== 'skip').length).toBeGreaterThan(0);
  }, 1_800_000);
});
