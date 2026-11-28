/* Auftrag 43: ein Teil der Mitteilungs-Simulation (30 Nutzer × 8 Wochen, echter 5-Minuten-Lauf) */
import { describe, test, expect } from 'vitest';
import fs from 'node:fs';
import { pushUsers, simulatePush, PUSH_DAYS } from './push43-sim';

export function pushShard(n: number) {
  const mine = pushUsers().filter((_, i) => i % 3 === n);
  describe(`Auftrag 43: Mitteilungen, Teil ${n + 1}/3`, () => {
    if (n === 0) test('30 verschiedene Testnutzer', () => { expect(pushUsers().length).toBe(30); });
    for (const u of mine) test(`${u.id}: ${PUSH_DAYS} Tage`, async () => {
      const t0 = Date.now();
      const r = await simulatePush(u);
      fs.mkdirSync('test-results/push43', { recursive: true });
      fs.writeFileSync(`test-results/push43/${u.id}.json`, JSON.stringify({ ...r, label: u.label, persona: u.persona, wallMs: Date.now() - t0 }, null, 1));
      expect(r.failures.slice(0, 20)).toEqual([]);
      expect(r.days).toBe(PUSH_DAYS);
      expect(r.maxPerDay).toBeLessThanOrEqual(3);
    }, 1_800_000);
  });
}
