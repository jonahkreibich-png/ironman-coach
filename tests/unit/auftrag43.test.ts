/* Auftrag 43: „Zuletzt“ und Extra-Einheiten überall (Punkt 2). Weitere Punkte (Steigerung, Trainingswissen) stehen in eigenen Blöcken. */
import { describe, test, expect } from 'vitest';
import * as C from '../../shared/core';
import { lastDoneItem, doneItems } from '../../shared/coach/review';
import { weeklyReview } from '../../shared/coach/engine';
import { textRepeats } from '../../shared/repeatcheck';

const MON = '2027-01-04';
const add = (d: string, n: number) => C.addDays(d, n);
const base = (days: any[]) => [{ weekNumber: 1, startDate: MON, days }];
function ctx(state: any, days: any[], today = add(MON, 2)) {
  return { today, now: Date.parse(today + 'T20:00:00Z'), state: { sessions: {}, customWorkouts: {}, activities: {}, trend: [], illnessPeriods: [], adjustments: {}, settings: {}, nutrition: {}, ...state }, baseWeeks: base(days), planMeta: {}, profile: { thresholds: {}, sports: ['run', 'bike'], skills: {} }, goals: [] } as any;
}
const ms = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00+01:00`);

describe('Zuletzt: jede Art nach Datum und Uhrzeit, „+1“', () => {
  const days = [{ date: MON, sessions: [{ id: 's1', sport: 'run', title: 'Lockerer Lauf', plannedMinutes: 40 }] }, { date: add(MON, 1), sessions: [{ id: 's2', sport: 'bike', title: 'Rad locker', plannedMinutes: 60 }] }];
  test('Plan-Einheit morgens, Extra-Einheit abends am selben Tag → Extra zuerst, „+1“', () => {
    const c = ctx({ sessions: { s2: { completed: true, activityId: 'a2' } }, activities: { a2: { id: 'a2', sport: 'bike', date: add(MON, 1), startMs: ms(add(MON, 1), '07:00'), min: 60, sessionId: 's2' } },
      customWorkouts: { [add(MON, 1)]: [{ id: 'c1', sport: 'run', title: 'Abendlauf', completed: true, time: '18:30', metrics: { min: 30 } }] } }, days);
    const l = lastDoneItem(c, c.today)!;
    expect(l.key).toBe('c1'); expect(l.more).toBe(1); expect(l.timeKnown).toBe(true);
  });
  test('Aufzeichnung ohne Eintrag (neuer als die Plan-Einheit) zählt als „Zuletzt“', () => {
    const c = ctx({ sessions: { s1: { completed: true } }, activities: { x: { id: 'x', sport: 'swim', date: add(MON, 1), startMs: ms(add(MON, 1), '06:30'), min: 45, name: 'Schwimmen' } } }, days);
    const l = lastDoneItem(c, c.today)!;
    expect(l.key).toBe('x'); expect(l.title).toBe('Schwimmen'); expect(l.more).toBe(0);
  });
  test('gleicher Tag, Reihenfolge nach Uhrzeit (nicht nach Eintragsreihenfolge)', () => {
    const c = ctx({ sessions: { s2: { completed: true, time: '19:00' } }, customWorkouts: { [add(MON, 1)]: [{ id: 'c1', sport: 'run', title: 'Frühlauf', completed: true, time: '06:00' }] } }, days);
    expect(doneItems(c, MON, c.today).map(d => d.key)).toEqual(['c1', 's2']);
    expect(lastDoneItem(c, c.today)!.key).toBe('s2');
  });
  test('nichts erledigt → nichts', () => { expect(lastDoneItem(ctx({}, days), add(MON, 2))).toBeNull(); });
});

describe('Extra-Einheiten zählen überall', () => {
  const days = [{ date: MON, sessions: [{ id: 's1', sport: 'run', title: 'Lauf', plannedMinutes: 40 }] }];
  const state = { sessions: { s1: { completed: true, metrics: { min: 40 } } }, customWorkouts: { [add(MON, 2)]: [{ id: 'c1', sport: 'bike', title: 'Extra Rad', completed: true, metrics: { min: 50 } }] },
    activities: { a9: { id: 'a9', sport: 'run', date: add(MON, 3), startMs: ms(add(MON, 3), '18:00'), min: 35, km: 7, avgHr: 150, paceSecKm: 300 } } };
  test('Woche: Zahl der Extra-Einheiten (eigene Einträge und Aufzeichnungen)', () => {
    const S = C.weekSummary({ ...ctx(state, days).state }, base(days), add(MON, 6));
    expect(S.nExtra).toBe(2); expect(S.extra).toBeGreaterThan(0);
  });
  test('Coach-Wochenrückblick nennt sie und hat keine Wiederholung', () => {
    const c = ctx(state, days, add(MON, 6));
    const m = weeklyReview(c, add(MON, 6), [], null);
    expect(m.text).toMatch(/1 von 1 Einheiten und 2 extra/);
    expect(textRepeats(m.text)).toEqual([]);
  });
  test('Bestwerte (Mitteilung „Neuer Bestwert“) auch aus Aufzeichnungen ohne Eintrag', () => {
    const e = C.perfEntries(ctx(state, days).state, base(days));
    expect(e.some((x: any) => x.id === 'a9' && x.eff > 0)).toBe(true);
  });
});
