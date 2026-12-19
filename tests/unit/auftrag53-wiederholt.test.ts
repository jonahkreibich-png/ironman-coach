/* Auftrag 53, Punkt 2: wiederholt Ausgelassenes erkennen (shared/skiprepeat.ts). Nachgestellt wie Nutzer 1 (Stand 14.12.):
   Fußball seit 2.11. jeder Termin ausgelassen, Kraft Di oft ausgelassen, lange Ausfahrt Sa 5-mal hintereinander. */
import { describe, test, expect } from 'vitest';
import fs from 'node:fs';
import * as C from '../../shared/core';
import { skipAsks, applySkipAsk } from '../../shared/skiprepeat';
import { teamOffReason } from '../../shared/teamseason';
import { textIssues } from '../../shared/texttidy';

const TODAY = '2026-12-15'; // Dienstag
const SLOTS = [{ dow: 2, sport: 'swim', role: 'swim' }, { dow: 2, sport: 'strength', role: 'full', min: [30, 30] }, { dow: 3, sport: 'bike', role: 'key', min: [60, 90] },
  { dow: 4, sport: 'run', role: 'easy', min: [40, 50] }, { dow: 5, sport: 'bike', role: 'easy', min: [30, 40], am: true }, { dow: 6, sport: 'swim', role: 'swim' },
  { dow: 6, sport: 'bike', role: 'long' }, { dow: 6, sport: 'run', role: 'brick', min: [10, 15], every: 3 }, { dow: 0, sport: 'run', role: 'long' }];
const TITLE: Record<string, (d: string) => any> = {
  '1': d => ({ id: `fb-${d}`, sport: 'football', title: 'Fußball-Training', plannedMinutes: 90, fixed: true }),
  '2a': d => ({ id: `sw-${d}`, sport: 'swim', title: 'Schwimmen Technik 40 min', plannedMinutes: 40 }),
  '2b': d => ({ id: `kr-${d}`, sport: 'strength', title: 'Kraft Ganzkörper 30 min', plannedMinutes: 30 }),
  '3': d => ({ id: `ri-${d}`, sport: 'bike', title: 'Rad-Intervalle 2×10 min Sweet Spot', plannedMinutes: 70, zone: 'Sweet Spot' }),
  '4': d => ({ id: `lr-${d}`, sport: 'run', title: 'Lockerer Lauf 45 min', plannedMinutes: 45 }),
  '5a': d => ({ id: `sp-${d}`, sport: 'football', title: 'Fußball: Spiel', plannedMinutes: 90, fixed: true }),
  '5b': d => ({ id: `rf-${d}`, sport: 'bike', title: 'Lockeres Rad am Morgen 30 min (Rolle)', plannedMinutes: 30 }),
  '6a': d => ({ id: `ss-${d}`, sport: 'swim', title: 'Schwimmen 45 min', plannedMinutes: 45 }),
  '6b': d => ({ id: `la-${d}`, sport: 'bike', title: 'Lange Ausfahrt 75 min (Gravelbike)', plannedMinutes: 75 }),
  '0': d => ({ id: `ll-${d}`, sport: 'run', title: 'Langer Lauf 70 min', plannedMinutes: 70 })
};
function plan(): any[] {
  const weeks: any[] = []; let mon = '2026-10-19';
  for (let w = 0; w < 14; w++, mon = C.addDays(mon, 7)) {
    const days = Array.from({ length: 7 }, (_, i) => { const date = C.addDays(mon, i); const dow = (i + 1) % 7;
      return { date, sessions: Object.keys(TITLE).filter(k => k.startsWith(String(dow))).map(k => TITLE[k](date)) }; });
    weeks.push({ days });
  }
  return weeks;
}
// Stand wie Nutzer 1: Fußball ab 2.11. alles ausgelassen; Kraft Di: 3.11., 10.11., 17.11. aus, 24.11. gemacht, 1.12., 8.12. aus; lange Ausfahrt Sa ab 14.11. aus
function state(): any {
  const s: any = {};
  for (const w of plan()) for (const d of w.days) for (const x of d.sessions) {
    if (d.date >= TODAY) continue;
    let st: any = { completed: true };
    if (x.sport === 'football' && d.date >= '2026-11-02') st = { skipped: true };
    if (x.id.startsWith('kr-') && ['2026-11-03', '2026-11-10', '2026-11-17', '2026-12-01', '2026-12-08'].includes(d.date)) st = { skipped: true };
    if (x.id.startsWith('la-') && d.date >= '2026-11-14') st = { skipped: true };
    if (x.id.startsWith('rf-') && ['2026-11-06', '2026-11-20', '2026-12-04'].includes(d.date)) st = { skipped: true };
    s[x.id] = st;
  }
  return { sessions: s, adjustments: {}, illnessPeriods: [] };
}
const profile = (o: any = {}) => ({ sports: ['swim', 'bike', 'run', 'strength', 'football'], freq: { strength: [1, 1], bike: [3, 3] }, weekPattern: { slots: SLOTS.map(x => ({ ...x })) },
  teamSport: { name: 'Fußball', trainingDays: [1], gameDays: [5], trainingMinutes: 90, gameMinutes: 90, season: [], breaks: [] }, ...o });

describe('Auftrag 53: wiederholt Ausgelassenes', () => {
  test('Nutzer 1 nachgestellt: Fußball (Winterpause), Kraft Di und lange Ausfahrt Sa werden gefragt, Rad Fr nicht', () => {
    const q = skipAsks(state(), plan(), profile(), TODAY);
    expect(q.map(x => x.sig)).toEqual(['team:0:Fußball', 'slot:6:bike', 'slot:2:strength']);
    const team = q[0];
    expect(team.title).toBe('Fußball: Winterpause?');
    expect(team.text).toContain('Seit Mo 2.11.');
    expect(team.options.map(o => o.key)).toEqual(['break', 'other', 'keep']);
    expect(team.options[0].label).toBe('Winterpause bis 31.1.');
    const kraft = q.find(x => x.sig === 'slot:2:strength')!;
    expect(kraft.title).toBe('Kraft am Dienstag?');
    expect(kraft.text).toContain('3-mal hintereinander');
    expect(kraft.text).toContain('Verschieben, kürzer oder streichen?');
    expect(q.find(x => x.sig === 'slot:6:bike')!.text).toMatch(/\. Streichen\?$/);
    expect(kraft.options.map(o => o.key)).toEqual(['move', 'short', 'drop', 'keep']);
    const rad = q.find(x => x.sig === 'slot:6:bike')!;
    expect(rad.name).toBe('Lange Ausfahrt');
    expect(rad.options.map(o => o.key)).not.toContain('short');   // Dauer der langen Ausfahrt kommt nicht aus dem Wochenaufbau
    // Texte: Titel kurz, keine Zahl doppelt, keine internen Wörter
    for (const x of q) { expect(x.title.length).toBeLessThanOrEqual(40); expect(textIssues(x.text, { title: x.title, card: true })).toEqual([]); }
  });

  test('Teamsport: Winterpause mit einem Antippen (Saison-Pause aus teamseason), danach keine Frage mehr', () => {
    const r = applySkipAsk(state(), plan(), profile(), TODAY, 'team:0:Fußball', 'break')!;
    expect(r.replan).toBe(true);
    expect(r.profile.teamSport.breaks).toEqual([{ from: '12-15', to: '01-31', label: 'Winterpause' }]);
    expect(teamOffReason(r.profile.teamSport, '2026-12-21', null)).toBe('break');
    expect(teamOffReason(r.profile.teamSport, '2027-02-01', null)).toBe(null);
    expect(skipAsks(state(), plan(), r.profile, TODAY).map(x => x.sig)).not.toContain('team:0:Fußball');
  });

  test('fester Wochenaufbau: verschieben, kürzer, streichen ändern den Platz; „Bleibt so“ ändert nichts und fragt nicht wieder', () => {
    const mv = applySkipAsk(state(), plan(), profile(), TODAY, 'slot:2:strength', 'move')!;
    const moved = mv.profile.weekPattern.slots.find((s: any) => s.sport === 'strength');
    expect(moved.dow).not.toBe(2);
    expect(mv.lines[0]).toMatch(/^Kraft: Di → \w\w, ab nächster Woche$/);
    const sh = applySkipAsk(state(), plan(), profile(), TODAY, 'slot:2:strength', 'short')!;
    expect(sh.profile.weekPattern.slots.find((s: any) => s.sport === 'strength').min).toEqual([20, 20]);
    const dr = applySkipAsk(state(), plan(), profile(), TODAY, 'slot:2:strength', 'drop')!;
    expect(dr.profile.weekPattern.slots.some((s: any) => s.sport === 'strength')).toBe(false);
    expect(dr.profile.freq.strength).toEqual([0, 0]);
    const keep = applySkipAsk(state(), plan(), profile(), TODAY, 'slot:2:strength', 'keep')!;
    expect(keep.replan).toBe(false); expect(keep.profile.weekPattern).toEqual(profile().weekPattern);
    expect(skipAsks(state(), plan(), keep.profile, TODAY).map(x => x.sig)).not.toContain('slot:2:strength');
    // lange Ausfahrt nur aufs Wochenende: So ist durch den langen Lauf belegt → kein „verschieben“
    expect(skipAsks(state(), plan(), profile(), TODAY).find(x => x.sig === 'slot:6:bike')!.options.map(o => o.key)).toEqual(['drop', 'keep']);
  });

  test('ohne festen Wochenaufbau: Änderungen über applyAdjustments für die kommenden Wochen', () => {
    const p = profile({ weekPattern: null });
    for (const key of ['drop', 'short', 'move'] as const) {
      const r = applySkipAsk(state(), plan(), p, TODAY, 'slot:2:strength', key)!;
      expect(r.replan).toBe(false);
      expect(r.adjustments.length).toBeGreaterThanOrEqual(5);
      const adj = Object.fromEntries(r.adjustments.map(a => [a.id, { ...a, createdAt: 1 }]));
      const weeks = C.applyAdjustments(plan(), adj);
      const kr = C.planDays(weeks).filter((d: any) => d.date > TODAY).flatMap((d: any) => C.plannedSessions({ sessions: {} }, d).filter((s: any) => s.sport === 'strength').map((s: any) => ({ s, d: d.date })));
      if (key === 'drop') expect(kr).toEqual([]);
      if (key === 'short') expect(kr.every(x => x.s.plannedMinutes === 20)).toBe(true);
      if (key === 'move') expect(kr.every(x => new Date(x.d + 'T12:00:00Z').getUTCDay() !== 2)).toBe(true);
    }
  });

  test('wer nichts auslässt, wird nichts gefragt; zwei Auslassungen reichen nicht; krank zählt nicht', () => {
    const s = state(); for (const k of Object.keys(s.sessions)) s.sessions[k] = { completed: true };
    expect(skipAsks(s, plan(), profile(), TODAY)).toEqual([]);
    s.sessions['kr-2026-12-01'] = { skipped: true }; s.sessions['kr-2026-12-08'] = { skipped: true };
    expect(skipAsks(s, plan(), profile(), TODAY)).toEqual([]);
    s.sessions['kr-2026-11-24'] = { skipped: true };
    expect(skipAsks(s, plan(), profile(), TODAY).map(x => x.sig)).toEqual(['slot:2:strength']);
    s.illnessPeriods = [{ start: '2026-11-23', end: '2026-11-25' }];
    expect(skipAsks(s, plan(), profile(), TODAY)).toEqual([]);
  });

  // echte Daten (nur auf dem eigenen Rechner): Nutzer 1 aus der festen Sicherung vor 3.44.0 (Stand 18.12.). Fehlerart T23: nie „die neueste
  // Sicherung“ – echte Daten ändern sich (am 19.12. trug Nutzer 1 die Fußball-Winterpause ein, die Frage entfiel zu Recht).
  const REL = fs.existsSync('data-export') ? fs.readdirSync('data-export').filter(f => /^production-vor-3\.44\.0-.*-releasecheck\.sqlite$/.test(f)).sort()[0] : undefined;
  test.skipIf(!REL)('echte Daten Nutzer 1: Fußball, Kraft Di und Rad Sa werden erkannt', async () => {
    const { DatabaseSync } = await import('node:sqlite' as any);
    const db = new DatabaseSync('data-export/' + REL, { readOnly: true });
    const recs = db.prepare('SELECT kind, key, data FROM records WHERE user_id = 1 AND deleted = 0').all().map((r: any) => ({ kind: r.kind, key: r.key, data: JSON.parse(r.data) }));
    db.close();
    const dict = (k: string) => Object.fromEntries(recs.filter((r: any) => r.kind === k).map((r: any) => [r.key, r.data]));
    const pl = recs.find((r: any) => r.kind === 'plan').data; const prof = recs.find((r: any) => r.kind === 'profile').data;
    const st = { sessions: dict('session'), adjustments: dict('adjust'), illnessPeriods: recs.filter((r: any) => r.kind === 'illness').map((r: any) => r.data) };
    const q = skipAsks(st, pl.weeks, prof, '2026-12-15').map(x => x.sig);
    expect(q).toContain('team:0:Fußball');
    expect(q).toContain('slot:2:strength');
    expect(q).toContain('slot:6:bike');
  });
});
// Fehlerart U2 (docs/fehlerarten.md): Fragetext nennt genau die angebotenen Wege – für jede Einheit des Plans, mit und ohne festen Wochenaufbau
describe('Auftrag 53: Fragetext passt zu den Knöpfen (U2)', () => {
  test('jede Einheit 4-mal ausgelassen: Wörter im Text = Knöpfe', () => {
    const WORD: Record<string, string> = { move: 'verschieben', short: 'kürzer', drop: 'streichen' };
    const ids = Object.keys(TITLE).filter(k => !k.startsWith('1') && !k.startsWith('5a'));
    let n = 0; const bad: string[] = [];
    for (const k of ids) for (const fixedWeek of [true, false]) {
      const s: any = { sessions: {}, adjustments: {}, illnessPeriods: [] };
      for (const w of plan()) for (const d of w.days) for (const x of d.sessions) if (d.date < TODAY) s.sessions[x.id] = x.id === TITLE[k](d.date).id && d.date >= '2026-11-16' ? { skipped: true } : { completed: true };
      const p: any = profile(fixedWeek ? {} : { weekPattern: undefined });
      for (const a of skipAsks(s, plan(), p, TODAY).filter(a => a.sig.startsWith('slot:'))) {
        n++;
        const keys = a.options.map(o => o.key);
        for (const [key, word] of Object.entries(WORD)) if (keys.includes(key as any) !== new RegExp(word, 'i').test(a.text)) bad.push(`${k}/${fixedWeek}: „${a.text}“ ↔ ${keys.join(',')}`);
      }
    }
    expect(n).toBeGreaterThanOrEqual(10);
    expect(bad).toEqual([]);
  });
});
