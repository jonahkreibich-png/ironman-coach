/* Auftrag 52, Fehlerart P5 „Distanz mit älterer Rechnung gespeichert“ – Start-Test vor 3.43.0: Nutzer 1 hatte 6 kommende Läufe mit
   Halbmarathon-Tempo, deren gespeicherte Distanz noch aus Zone 3 kam (8,9 km); die Bausteine ergeben mit dem neuen Wettkampftempo 9,1 km.
   Prüfer für die ganze Art: jede Lauf- und Radeinheit, deren gespeicherte Distanz nicht mehr zu den Bausteinen passt, wird von der
   Auffrischung (Server-Analyse, jeder Lauf) neu gerechnet – im Basisplan und in automatischen Anpassungen; Vergangenes und Eigenes bleibt. */
import { describe, test, expect } from 'vitest';
import * as W from '../../shared/workouts';
import { refreshFuture, refreshAdjustments, staleNumbers } from '../../shared/refresh';
import { consistencyIssues } from '../../shared/plancheck';
import { paceCtx } from '../../shared/plangen';

const today = '2026-12-13';
const profile: any = { sports: ['run', 'bike'], thresholds: { thresholdPaceRunSec: 300, lthrRun: 170, ftp: 230, lthrBike: 160 } };
const ctx = () => paceCtx(profile, false, null, today);
/* Einheit wie früher gespeichert: Distanz aus einer älteren Rechnung (hier: um delta km daneben), Text dazu passend alt */
function stale(spec: any, id: string, delta: number) {
  const b = W.build(spec);
  const oldKm = Math.round((b.plannedKm + delta) * 10) / 10;
  return { ...b, id, plannedKm: oldKm, description: b.description.replace(/ca\. [\d,]+ km/, `ca. ${String(oldKm).replace('.', ',')} km`) };
}
const week = (days: any[]) => [{ weekNumber: 1, startDate: '2026-12-07', endDate: '2027-03-01', days }];
const hm = () => ({ ...W.runEasy(ctx(), 61), kind: 'racepace', title: 'Lauf-Intervalle', steps: [
  { part: 'warm', min: 15, zone: 1, note: 'mit 3 Steigerungen' }, { part: 'main', reps: 3, min: 10, zone: 3, restMin: 3, note: 'Halbmarathon-Tempo' }, { part: 'cool', min: 10, zone: 1 }] } as any);

describe('P5: Distanz mit älterer Rechnung gespeichert', () => {
  test('Fall Nutzer 1: Halbmarathon-Tempo mit alter Distanz wird neu gerechnet, danach ohne Befund', () => {
    const s = stale(hm(), 'u1', -0.2);
    expect(staleNumbers(s)).toBe(true);
    expect(consistencyIssues(s).join(' ')).toMatch(/Distanz .* km, Bausteine ergeben/);
    const r = refreshFuture(week([{ date: '2027-02-18', sessions: [s] }]), profile, today, { sessions: {}, adjustments: {} });
    const n = r.weeks[0].days[0].sessions[0];
    expect(r.changed).toBe(1);
    expect(consistencyIssues(n)).toEqual([]);
    expect(n.plannedKm).toBe(W.totals(n.spec).km);
    expect(n.plannedMinutes).toBe(s.plannedMinutes);
    expect(r.example).toBeNull(); // leise: keine Coach-Meldung, nur Zahlen
  });

  test('ganze Art: viele Lauf- und Radeinheiten, jede veraltete Distanz wird behoben, passende bleiben unverändert', () => {
    const specs: any[] = [hm(), W.runEasy(ctx(), 45), W.runEasy(ctx(), 90), W.bikeEasy(ctx(), 60), W.bikeEasy(ctx(), 150),
      { ...hm(), steps: hm().steps.map((x: any) => x.part === 'main' ? { ...x, note: 'Marathon-Tempo' } : x) },
      { ...hm(), steps: hm().steps.map((x: any) => x.part === 'main' ? { ...x, reps: 5, min: 4, zone: 4, note: '10-km-Tempo' } : x) }];
    const days: any[] = [];
    specs.forEach((sp, i) => {
      days.push({ date: `2027-01-${String(10 + i).padStart(2, '0')}`, sessions: [stale(sp, 'a' + i, i % 2 ? 0.4 : -0.3)] });
      days.push({ date: `2027-02-${String(10 + i).padStart(2, '0')}`, sessions: [{ ...W.build(sp), id: 'b' + i }] });
    });
    const before = days.flatMap(d => d.sessions);
    expect(before.filter(s => consistencyIssues(s).length).length).toBe(specs.length);
    const r = refreshFuture(week(days), profile, today, { sessions: {}, adjustments: {} });
    const after = r.weeks[0].days.flatMap((d: any) => d.sessions);
    expect(after.filter((s: any) => consistencyIssues(s).length)).toEqual([]);
    expect(r.changed).toBe(specs.length);
    after.filter((s: any) => s.id.startsWith('b')).forEach((s: any) => expect(s).toEqual(before.find(x => x.id === s.id)));
  });

  test('vergangene, erledigte und eigene Einheiten bleiben, wie sie sind', () => {
    const past = stale(hm(), 'p', -0.2), done = stale(hm(), 'd', -0.2), own = stale(hm(), 'o', -0.2);
    const st = { sessions: { d: { completed: true } }, adjustments: { x: { id: 'x', sessionId: 'o', type: 'modify', from_user: true, set: { note: 'eigen' } } } };
    const r = refreshFuture(week([{ date: '2026-12-10', sessions: [past] }, { date: '2027-01-05', sessions: [done, own] }]), profile, today, st);
    expect(r.changed).toBe(0);
  });

  test('Fall Nutzer 1: im Wochenraster fest eingeplant (pinned) – nur Zahlen neu, Tag, Bauplan und Dauer bleiben', () => {
    const s = { ...stale(hm(), 'u1', -0.2), pinned: 'Wochenraster' };
    const locked = { ...stale(W.runEasy(ctx(), 50), 'u3', 0.3), fixed: true };
    const fine = { ...W.build(hm()), id: 'u2', pinned: 'Wochenraster' };
    const r = refreshFuture(week([{ date: '2027-02-18', sessions: [s, fine] }, { date: '2027-02-20', sessions: [locked] }]), profile, today, { sessions: {}, adjustments: {} });
    const [n, f] = r.weeks[0].days[0].sessions; const l = r.weeks[0].days[1].sessions[0];
    expect(r.changed).toBe(2);
    expect(consistencyIssues(n)).toEqual([]); expect(consistencyIssues(l)).toEqual([]);
    expect(n.pinned).toBe('Wochenraster'); expect(l.fixed).toBe(true);
    expect(n.spec.steps).toEqual(s.spec.steps); expect(n.plannedMinutes).toBe(s.plannedMinutes);
    expect(f).toEqual(fine);
  });

  test('automatische Anpassung mit alter Distanz wird neu gerechnet, eigene nicht', () => {
    const s = stale(hm(), 'u1', -0.2);
    const set = { sport: 'run', title: s.title, plannedMinutes: s.plannedMinutes, plannedKm: s.plannedKm, description: s.description, spec: s.spec };
    const adj = { a1: { id: 'a1', sessionId: 'u1', type: 'modify', set }, a2: { id: 'a2', sessionId: 'u2', type: 'modify', from_user: true, set } };
    const weeks = week([{ date: '2027-02-18', sessions: [{ ...s }, { ...s, id: 'u2' }] }]);
    const out = refreshAdjustments(weeks, adj, profile, today);
    expect(out.map(a => a.id)).toEqual(['a1']);
    expect(consistencyIssues({ ...s, ...out[0].set })).toEqual([]);
    // idempotent: zweiter Lauf ändert nichts mehr
    expect(refreshAdjustments(weeks, { a1: out[0] }, profile, today)).toEqual([]);
  });
});
