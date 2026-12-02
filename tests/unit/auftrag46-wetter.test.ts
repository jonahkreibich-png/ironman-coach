/* Auftrag 46, Punkt 7: Wetter im Coach (Vorschlag O) und mehrere Saison-Zeiträume (Vorschlag Q). */
import { test, expect } from 'vitest';
import { weatherAnswer, WEATHER_Q } from '../../shared/weather';
import { normTeam, seasonText, teamOffReason } from '../../shared/teamseason';
import { world } from '../helpers/chat-world';
import { converse } from '../../shared/coach/dialog';

const T = '2026-07-10'; const day = (o: any) => ({ date: T, code: 1, tMax: 22, tMin: 14, feelMax: 22, precip: 0, gust: 20, ...o });
test('Temperatur aus der Frage, Vorhersage, Gewitter, Glätte; ohne Ort und Angabe keine Behauptung', () => {
  expect(weatherAnswer('Soll ich heute bei 33 °C laufen?', null, T, [])).toMatch(/^Heute: Hitze bis 33 °C/);
  expect(weatherAnswer('Wie wird das Wetter heute?', [day({ code: 95 })], T, ['bike'])).toMatch(/Gewitter/);
  expect(weatherAnswer('Ist es heute glatt zum Laufen?', [day({ tMax: -1, tMin: -4, precip: 1, feelMax: -5 })], T, [])).toMatch(/Glätte/);
  expect(weatherAnswer('Wie ist das Wetter heute?', [day({})], T, ['run'])).toMatch(/spricht nicht gegen/);
  expect(weatherAnswer('Wie wird das Wetter?', null, T, ['run'])).toBeNull();
});
test('keine Wetter-Frage: Antworten bleiben, wie sie waren', () => {
  for (const q of ['Was steht heute an?', 'Wie war mein letztes Training?', 'Wie lange soll ich auslaufen?', 'Ich bin 30 Jahre alt']) expect(WEATHER_Q.test(q), q).toBe(false);
});
test('im Gespräch: erst das Wetter, dann die Entscheidung', () => {
  const W = world('erfahren-md-marathon'); const r = converse((W as any).ctx(), {}, 'Soll ich heute bei 33 °C laufen?').reply.text; expect(r).toMatch(/^Heute: Hitze bis 33 °C/); expect(r.length).toBeGreaterThan(60);
});
test('Hallen- und Feldsaison: beide Zeiträume gelten und werden genannt', () => {
  const ts: any = normTeam({ name: 'Hockey', trainingDays: [1], trainingMinutes: 90, gameDays: [], gameMinutes: 0, season: [{ from: '04-01', to: '07-31' }, { from: '11-01', to: '02-28' }], breaks: [], endsAt: null, onHolidays: true } as any);
  expect([teamOffReason(ts, '2026-05-04'), teamOffReason(ts, '2026-12-07'), teamOffReason(ts, '2026-09-07')]).toEqual([null, null, 'season']); expect(seasonText(ts)).toMatch(/,/);
});
