/* Auftrag 43, Punkt 6: Server begrenzt zu viele Anfragen je Nutzer (429), andere Nutzer sind nicht betroffen, nach einer Minute geht es weiter. */
import { test, expect } from 'vitest';
import { allowRequest } from '../src/index';

test('höchstens N Anfragen pro Minute je Nutzer, getrennt je Nutzer, danach wieder frei', () => {
  const t0 = 1_000_000;
  for (let i = 0; i < 5; i++) expect(allowRequest(901, t0 + i, 5)).toBe(true);
  expect(allowRequest(901, t0 + 10, 5)).toBe(false);
  expect(allowRequest(902, t0 + 10, 5)).toBe(true);
  expect(allowRequest(901, t0 + 60_001, 5)).toBe(true);
});
