/* Auftrag 56 (6): Dialog-Prüfer – jeder geführte Ablauf mit vielen echten Formulierungen (tests/helpers/dialog56.ts) und
   Jonahs echter Verlauf vom 19.12. als fester Test. */
import { test, expect, describe } from 'vitest';
import { runDialogChecks, fresh, say } from '../helpers/dialog56';
import { retractKind, RETRACT_DONE } from '../../shared/coach/dialog';
import { painMention } from '../../shared/coach/intents';
import { norm } from '../../shared/coach/intents';
import * as C from '../../shared/core';
import fs from 'node:fs';

describe('Auftrag 56: Coach-Dialog – Rücknahme und Abbruch', () => {
  test('Jonahs Verlauf (19.12.): „Ich habe Schmerzen“ → „ich hab doch keine schmerzen“ → „mir geht’s gut“', () => {
    const W = fresh();
    const r0 = say(W, 'Ich habe Schmerzen');
    expect(r0.text).toMatch(/Wo tut es weh/);
    expect((r0.options || []).map((o: any) => o.label)).toContain('War ein Versehen');
    const r1 = say(W, 'ich hab doch keine schmerzen');
    expect(r1.text).toBe(RETRACT_DONE);
    expect(W.dialog.pending).toBeNull();
    const r2 = say(W, 'mir geht’s gut');
    expect(r2.text).not.toMatch(/Wo tut es weh|nicht genau verstanden|danke, dass du es sagst/i);
    expect(W.state.illnessPeriods).toEqual([]);
    expect(W.profile.rules || []).toEqual([]);
  });
  test('„Ich bin krank“ hat „War ein Versehen“ als Knopf', () => {
    const W = fresh(); const r = say(W, 'Ich bin krank');
    expect((r.options || []).map((o: any) => o.label)).toContain('War ein Versehen');
  });
  test('Erkennung: Rücknahme ja, echte Meldungen nein', () => {
    for (const t of ['war ein versehen', 'ausversehen', 'versehntlich', 'falscher knopf', 'verdrückt', 'oops', 'by mistake']) expect(retractKind(t), t).toBe('mistake');
    for (const t of ['ich bin gesund', 'keine schmerzen', 'mir geht’s gut', 'alles gut', 'no pain', 'I am fine', 'tut nicht weh', 'passt schon']) expect(retractKind(t), t).toBe('deny');
    for (const t of ['abbrechen', 'stopp', 'vergiss es', 'doch nicht', 'never mind', 'rückgängig', 'abrechen']) expect(retractKind(t), t).toBe('cancel');
    // keine Rücknahme
    for (const t of ['mir geht es nicht gut', 'ich bin wieder gesund', 'keine schmerzen mehr', 'mein knie tut weh', 'ich verstehe nicht', 'ich habe schmerzen', 'ja', 'nein', 'ok']) expect(retractKind(t), t).toBeNull();
    expect(painMention(norm('ich hab doch keine schmerzen').split(' '))).toBe(false);
    expect(painMention(norm('mein knie tut nicht weh').split(' '))).toBe(false);
    expect(painMention(norm('mein knie tut weh').split(' '))).toBe(true);
    expect(painMention(norm('ich habe schmerzen').split(' '))).toBe(true);
  });
  /* aus Jonahs echten Verläufen (25.10., 27.10., 09.11.), nachgestellt mit einer Test-Person */
  test('Auswahl mit nur einer Einheit: „ja“ meint sie, ein Datum ist beim Verschieben das Ziel', () => {
    for (const ans of ['ja', 'date']) {
      const W = fresh(); const x = W.sessions(C.addDays(W.today, 1)).find((s: any) => s.sport === 'swim' || s.sport === 'run')!;
      W.dialog = { pending: { kind: 'which', at: Date.now(), data: { verb: 'move', list: [{ s: x, date: x.date }] } } };
      const to = C.addDays(x.date, 7);
      const r = say(W, ans === 'ja' ? 'ja' : `auf den ${+to.slice(8, 10)}.${+to.slice(5, 7)}`);
      expect(r.intent, r.text).not.toBe('mismatch');
      expect(['move', 'swap']).toContain(r.intent);
    }
  });
  test('Tagesentscheidung: „aber ich will heute irgendwas machen“ ist keine unpassende Antwort', () => {
    const W = fresh();
    say(W, 'Soll ich heute noch was machen, Fußball fällt aus');
    const r = say(W, 'aber ich will heute irgendwas machen');
    expect(r.intent).not.toBe('mismatch');
  });
  test('Grammatik: „keine solche Einheit an, die“, „nichts an, das“', () => {
    const src = fs.readFileSync('shared/coach/dialog.ts', 'utf8');
    expect(src).not.toMatch(/keine solche Einheit' : 'nichts'\} an, das/);
  });
  test('Dialog-Prüfer: alle Abläufe × Formulierungen bestehen', () => {
    const res = runDialogChecks();
    const bad = res.filter(r => !r.ok);
    // eslint-disable-next-line no-console
    console.log(`Dialog-Prüfer: ${res.length - bad.length}/${res.length} bestanden`);
    expect(res.length).toBeGreaterThan(250);
    if (bad.length) console.log(bad.map(b => `${b.flow} | ${b.text} | ${b.why}`).join('\n'));
    expect(bad.map(b => `${b.flow} | ${b.text} | ${b.why}`)).toEqual([]);
  }, 600000);
});
