/* Auftrag 51, Anzeige-Prüfer für Simulationstage (Fehlerart A1–A3, docs/fehlerarten.md): 3 Wochen je Testnutzer (erfundene Nutzer,
   tests/helpers/many-sim.ts). Alle Texte, die Nutzer sehen – Titel und Beschreibung jeder geplanten Einheit, jede Coach-Nachricht –
   laufen durch dieselbe Regel wie die Bildschirme (tests/helpers/anzeige-regeln.ts). */
import { describe, test, expect } from 'vitest';
import { manyUsers, MANY_TODAY } from '../../fixtures/manyusers';
import { simulate } from '../helpers/many-sim';
import { badText, BAD_TEXT } from '../helpers/anzeige-regeln';

describe('Anzeige-Regel erkennt jede Fehlerart', () => {
  test('Beispiele', () => {
    expect(badText('Dauer undefined min').join()).toMatch(/A1/);
    expect(badText('Pace NaN/km').join()).toMatch(/A1/);
    expect(badText('[object Object]').join()).toMatch(/A1/);
    expect(badText('Ø  W').join()).toMatch(/A2/);
    expect(badText('Dauer\n min').join()).toMatch(/A2/);
    expect(badText('noch -5 min').join()).toMatch(/A3/);
    expect(badText('Ø Puls 0').join()).toMatch(/A3/);
    expect(badText('Dauer 0 min').join()).toMatch(/A3/);
    // gültige Texte bleiben ohne Fund
    for (const ok of ['Lauf 45 min, 8,2 km, Ø Puls 142', 'Temperatur -3 °C', 'Entkopplung -2,1 %', 'Mittwoch, 14.10.', 'm/s', 'Ziel: 1:45:00', '4 × 400 m', 'Pause 2 min', 'nullte Woche', 'Ruhepuls 48', 'Dauer (min)', 'metrisch (km, kg)', 'Rad: km/h bei Puls 130', 'Ø Puls (bpm)'])
      expect(badText(ok), ok).toEqual([]);
    expect(BAD_TEXT.length).toBeGreaterThanOrEqual(6);
  });
});

const PICK = ['n02-fitness', 'n08-fitness', 'n20-run-5k', 'n22-run-half', 'n25-tri-sprint', 'n28-tri-long', 'n30-aquathlon', 'n31-bike-event', 'n32-swim-goal', 'n49-tri-long', 'n51-swim-goal', 'n57-mama', 'n58-laeufer-6x', 'n60-team-tri'];
describe('Simulationstage: keine kaputten Texte', () => {
  for (const u of manyUsers().filter(x => PICK.includes(x.id))) test(u.id, () => {
    const sim = simulate(u, MANY_TODAY);
    if (!sim.plan) return;
    const found: string[] = [];
    for (const w of sim.plan.weeks) for (const d of w.days) for (const s of d.sessions || []) {
      for (const txt of [s.title, s.description, s.why, s.focus].filter(x => typeof x === 'string')) for (const f of badText(txt)) found.push(`${d.date} ${s.title}: ${f}`);
    }
    for (const m of Object.values<any>((sim.state && sim.state.coachMsgs) || {})) for (const txt of [m.title, m.text, m.detail].filter(x => typeof x === 'string')) for (const f of badText(txt)) found.push(`Coach ${m.date || ''} ${m.title || ''}: ${f}`);
    expect([...new Set(found)]).toEqual([]);
  }, 60000);
});
